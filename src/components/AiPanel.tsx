import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import {
  AlertTriangle,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  CircleDashed,
  Hash,
  KeyRound,
  MapPin,
  MessageSquarePlus,
  Search,
  Settings2,
  ShieldCheck,
  Square,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useStore } from '../store';
import { aiReady, buildContext, friendlyAiError, isAbortError, isAuto, rawAiError, warmUp } from '../lib/ai';
import { askAgent, type AgentResult, type AgentStep, type ChatTurn } from '../lib/agent';
import { useKeyHealth } from '../lib/keys';
import { isPathQuery } from '../lib/search';
import { AiBadge, AiGlyph } from './AiMark';

const STARTERS: { title: string; sub: string; ask: string; icon: LucideIcon }[] = [
  { title: 'Explain this data', sub: 'What is it about?', ask: 'What is this data about? Explain it simply.', icon: BookOpen },
  { title: 'Key numbers', sub: 'Counts, totals and averages', ask: 'Give me the key numbers: counts, totals and averages that matter.', icon: Hash },
  { title: 'Missing fields', sub: 'What is sometimes empty', ask: 'Which fields are sometimes missing or empty, and how often?', icon: CircleDashed },
  { title: 'Anything odd?', sub: 'Unusual or inconsistent values', ask: 'Is anything unusual or inconsistent in this data?', icon: AlertTriangle },
];

const STEP_LABEL: Record<AgentStep, string> = {
  planning: 'Thinking…',
  searching: 'Searching your data…',
  answering: 'Writing…',
};

interface Message {
  id: number;
  role: 'user' | 'ai';
  text: string;
  status?: 'working' | 'done' | 'error' | 'stopped';
  step?: AgentStep;
  /** The answer so far while it streams in. */
  live?: string;
  result?: AgentResult;
  details?: string;
}

/** Kept outside the panel so the conversation survives switching tabs. */
const useChat = create<{ messages: Message[] }>(() => ({ messages: [] }));
let nextId = 1;
/** In-flight AbortControllers keyed by AI message id so Stop cancels the network request. */
const controllers = new Map<number, AbortController>();

function patch(id: number, p: Partial<Message>) {
  if (controllers.get(id)?.signal.aborted) return;
  useChat.setState((s) => ({ messages: s.messages.map((m) => (m.id === id ? { ...m, ...p } : m)) }));
}

/** Show the AI's chosen items on the map through the normal search. */
function showOnMap(q: string) {
  const { setSearch, gotoHit } = useStore.getState();
  if (isPathQuery(q)) setSearch({ query: q });
  else setSearch({ query: q, scope: 'both', type: 'any', fuzzy: false });
  gotoHit(0);
}

export function AiPanel() {
  const analysis = useStore((s) => s.analysis);
  const data = useStore((s) => s.data);
  const settings = useStore((s) => s.settings);
  const selectedId = useStore((s) => s.selectedId);
  const { setSettingsOpen, saveSettings } = useStore.getState();
  const messages = useChat((s) => s.messages);
  const health = useKeyHealth((s) => s.health);
  const [question, setQuestion] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const ready = settings.aiEnabled && aiReady(settings);
  // The schema/sample summary only changes with the document, so build it once per document.
  const context = useMemo(() => (analysis ? buildContext(analysis, data) : ''), [analysis, data]);
  const last = messages[messages.length - 1];
  const liveLen = last?.live?.length ?? 0;

  // Load the AI library and pick the model now, so the first question starts right away.
  useEffect(() => {
    if (ready) warmUp(settings);
  }, [ready, settings]);
  // Focus the question box on desktops only: on phones it would pop up the keyboard over the panel.
  useEffect(() => {
    if (!useStore.getState().compact && !window.matchMedia('(pointer: coarse)').matches) inputRef.current?.focus();
  }, []);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [messages.length]);
  // Follow a streaming answer while it grows.
  useEffect(() => {
    if (liveLen) endRef.current?.scrollIntoView({ block: 'end' });
  }, [liveLen]);
  // Grow the question box with its text (up to a limit).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [question]);

  if (!settings.aiEnabled) {
    return (
      <Notice
        title="AI is turned off"
        body="Everything else works without AI. Turn it back on to ask questions in plain words."
        action={
          <button className="btn btn-secondary" onClick={() => saveSettings({ ...settings, aiEnabled: true })}>
            <AiGlyph size={15} /> Turn AI on
          </button>
        }
      />
    );
  }
  if (!aiReady(settings)) {
    return (
      <Notice
        title="Add Gemini keys to use AI"
        body="Ask anything about your data in plain words: what it is, how many, totals, what's missing. Add up to 10 free keys, or import them from a .txt file. The map, search and structure work without a key."
        action={
          <button className="btn btn-secondary" onClick={() => setSettingsOpen(true)}>
            <KeyRound size={14} /> Add Gemini keys
          </button>
        }
      />
    );
  }
  if (!analysis) return <p className="text-sm text-muted">Load valid JSON first.</p>;

  const working = messages.find((m) => m.status === 'working');
  const knownModel = Object.values(health).find((h) => h.model)?.model;
  const modelLabel = isAuto(settings.model) ? (knownModel ?? 'auto') : settings.model;
  const selected = selectedId !== null ? analysis.nodes[selectedId] : undefined;

  const ask = async (q: string) => {
    const text = q.trim();
    if (!text || working) return;
    const history: ChatTurn[] = messages
      .filter((m) => m.role === 'user' || m.status === 'done')
      .map((m) => ({ role: m.role, text: m.role === 'ai' ? (m.result?.answer ?? m.text) : m.text }));
    const userMsg: Message = { id: nextId++, role: 'user', text };
    const aiMsg: Message = { id: nextId++, role: 'ai', text: '', status: 'working', step: 'planning' };
    const ac = new AbortController();
    controllers.set(aiMsg.id, ac);
    useChat.setState((s) => ({ messages: [...s.messages, userMsg, aiMsg].slice(-40) }));
    setQuestion('');
    try {
      const r = await askAgent(settings, text, {
        context,
        data,
        history,
        focusPath: selected ? selected.pathStr : undefined,
        onStep: (step) => patch(aiMsg.id, { step }),
        onAnswer: (live) => patch(aiMsg.id, { live, step: 'answering' }),
        signal: ac.signal,
      });
      if (ac.signal.aborted) return;
      patch(aiMsg.id, { status: 'done', result: r, text: r.answer, live: undefined });
      if (r.highlight && isPathQuery(r.highlight)) useStore.getState().setSearch({ query: r.highlight });
    } catch (e) {
      if (ac.signal.aborted || isAbortError(e)) return;
      patch(aiMsg.id, { status: 'error', text: friendlyAiError(e), details: rawAiError(e), live: undefined });
    } finally {
      controllers.delete(aiMsg.id);
    }
  };

  /** Abort the in-flight request and keep any partial streamed text. */
  const stop = () => {
    if (!working) return;
    patch(working.id, { status: 'stopped', live: undefined, text: working.live ?? '' });
    controllers.get(working.id)?.abort();
  };

  return (
    <div className="chat">
      {/* Who answers */}
      <div className="chat-head">
        <AiBadge size={28} />
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] leading-tight font-semibold text-ink">Ask AI</p>
          <p className="chat-sub" title={`Model: ${modelLabel}`}>
            <span className="chat-live" aria-hidden="true" />
            <span className="truncate">{modelLabel}</span>
            <span className="shrink-0">
              · {settings.apiKeys.length} key{settings.apiKeys.length === 1 ? '' : 's'}
            </span>
          </p>
        </div>
        {messages.length > 0 && (
          <button className="btn btn-ghost btn-sm" onClick={() => useChat.setState({ messages: [] })} disabled={!!working} title="Start a new conversation">
            <MessageSquarePlus size={14} /> New
          </button>
        )}
        <button className="btn btn-ghost btn-sm icon-btn" onClick={() => setSettingsOpen(true)} aria-label="AI settings" title="AI settings">
          <Settings2 size={15} />
        </button>
      </div>

      {/* Conversation */}
      {messages.length === 0 ? (
        <div className="chat-empty">
          <div className="chat-hero">
            <span className="chat-hero-mark">
              <AiBadge size={40} />
            </span>
            <h3 className="text-[16px] font-semibold tracking-tight text-ink">What do you want to know?</h3>
            <p className="max-w-[290px] text-[12.5px] leading-relaxed text-muted">
              Ask in your own words. Your whole file is searched here in the browser, so answers use exact numbers.
            </p>
          </div>
          <div className="starter-list">
            <p className="starter-head">Try asking</p>
            {selected && (
              <button className="starter" onClick={() => ask(`Explain the selected part (${selected.pathStr}) in simple words.`)}>
                <span className="starter-icon">
                  <MapPin size={14} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="starter-title">Explain the selected part</span>
                  <code className="starter-sub block truncate font-mono">{selected.pathStr}</code>
                </span>
                <ArrowUpRight size={14} className="starter-go" aria-hidden="true" />
              </button>
            )}
            {STARTERS.map((st) => {
              const Icon = st.icon;
              return (
                <button key={st.title} className="starter" onClick={() => ask(st.ask)}>
                  <span className="starter-icon">
                    <Icon size={14} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="starter-title">{st.title}</span>
                    <span className="starter-sub truncate">{st.sub}</span>
                  </span>
                  <ArrowUpRight size={14} className="starter-go" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-4">
          {messages.map((m) =>
            m.role === 'user' ? (
              <p key={m.id} className="ai-question">
                {m.text}
              </p>
            ) : (
              <AiMessage key={m.id} m={m} multiKey={settings.apiKeys.length > 1} />
            ),
          )}
        </div>
      )}
      <div ref={endRef} />

      {/* Ask */}
      <div className="chat-foot">
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
        >
          {selected && (
            <p className="composer-ctx">
              <MapPin size={11} className="shrink-0" /> Looking at <code className="truncate font-mono">{selected.pathStr}</code>
            </p>
          )}
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              id="ai-question"
              rows={1}
              placeholder={messages.length ? 'Ask a follow-up…' : 'Ask about your data…'}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  ask(question);
                }
              }}
              aria-label="Question for the AI"
            />
            {working ? (
              <button className="composer-send is-stop" type="button" onClick={stop} aria-label="Stop" title="Stop">
                <Square size={12} fill="currentColor" />
              </button>
            ) : (
              <button className="composer-send" type="submit" disabled={!question.trim()} aria-label="Send" title="Send (Enter)">
                <ArrowUp size={16} />
              </button>
            )}
          </div>
        </form>
        <PrivacyNote />
      </div>
    </div>
  );
}

/** What is sent to Google, in plain words. Folded to one line so it doesn't crowd small screens. */
function PrivacyNote() {
  return (
    <details className="privacy">
      <summary>
        <ShieldCheck size={13} className="shrink-0 text-secondary" />
        <span className="min-w-0 flex-1 truncate">Your file stays in this browser</span>
        <span className="privacy-more">What's sent?</span>
        <ChevronDown size={13} className="privacy-chev shrink-0" />
      </summary>
      <ul>
        <li>
          <b>Sent to Google:</b> the list of fields and types, a few example items, your question, and short results of the searches the
          AI asks for.
        </li>
        <li>
          <b>Not sent:</b> your whole file. The searches run here, in your browser.
        </li>
        <li>
          <b>Free keys:</b> Google may use what you send to improve its products. Don't ask AI about private or secret data.
        </li>
      </ul>
    </details>
  );
}

function AiMessage({ m, multiKey }: { m: Message; multiKey: boolean }) {
  const hitTotal = useStore((s) => s.hitTotal);
  const query = useStore((s) => s.search.query);
  const r = m.result;
  return (
    <div className="ai-msg">
      <AiBadge size={24} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {m.status === 'working' && !m.live && <Thinking label={STEP_LABEL[m.step ?? 'planning']} />}
        {m.status === 'working' && m.live && (
          <div className="is-streaming">
            <RichText text={m.live} />
          </div>
        )}
        {m.status === 'stopped' && (
          <>
            {m.text && <RichText text={m.text} />}
            <p className="text-[12px] text-subtle italic">Stopped.</p>
          </>
        )}
        {m.status === 'error' && (
          <div className="ai-error" role="alert">
            <p>{m.text}</p>
            {m.details && (
              <details>
                <summary>Details from Google</summary>
                <code>{m.details}</code>
              </details>
            )}
          </div>
        )}
        {m.status === 'done' && r && (
          <>
            <RichText text={r.answer} />
            {r.queries.length > 0 && (
              <div className="flex flex-col gap-1">
                {r.queries.map((q) => (
                  <button key={q.jsonpath} className="ai-query" title={q.purpose || 'Show these on the map'} onClick={() => showOnMap(q.jsonpath)}>
                    <Search size={12} className="shrink-0" />
                    <code className="min-w-0 flex-1 truncate">{q.jsonpath}</code>
                    <span className={`pill tabular ${q.error ? 'pill-bad' : q.count ? 'pill-ok' : 'pill-muted'}`}>
                      {q.error ? 'error' : q.count.toLocaleString()}
                    </span>
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {r.highlight && (
                <button className="btn btn-sm" onClick={() => showOnMap(r.highlight)}>
                  <MapPin size={13} /> Show on map{query === r.highlight && hitTotal ? ` (${hitTotal.toLocaleString()})` : ''}
                </button>
              )}
              <span className="ai-meta" title={`${r.model}${multiKey ? ` · ${r.keyLabel}` : ''}`}>
                <Zap size={11} /> {(r.ms / 1000).toFixed(1)}s · {r.model}
                {multiKey ? ` · ${r.keyLabel}` : ''}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Thinking({ label }: { label: string }) {
  return (
    <p className="ai-thinking">
      <span className="dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {label}
    </p>
  );
}

/** Inline **bold** and `code`. */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    const t = m[0];
    out.push(
      t.startsWith('**') ? (
        <strong key={k++} className="font-semibold text-ink">
          {t.slice(2, -2)}
        </strong>
      ) : (
        <code key={k++} className="rounded bg-sunken px-1 font-mono text-[12px] text-primary">
          {t.slice(1, -1)}
        </code>
      ),
    );
    last = m.index! + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Paragraphs, "- " bullets and "1. " lists, with inline bold and code. No HTML is ever injected. */
function RichText({ text }: { text: string }) {
  const blocks: { kind: 'p' | 'ul' | 'ol'; items: string[] }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    const num = line.match(/^\d+[.)]\s+(.*)$/);
    const kind = bullet ? 'ul' : num ? 'ol' : 'p';
    const body = (bullet?.[1] ?? num?.[1] ?? line).replace(/^#+\s*/, '');
    const last = blocks[blocks.length - 1];
    if (kind !== 'p' && last?.kind === kind) last.items.push(body);
    else blocks.push({ kind, items: [body] });
  }
  return (
    <div className="rich">
      {blocks.map((b, i) => (
        <Fragment key={i}>
          {b.kind === 'p' && <p>{inline(b.items[0])}</p>}
          {b.kind === 'ul' && (
            <ul>
              {b.items.map((it, j) => (
                <li key={j}>{inline(it)}</li>
              ))}
            </ul>
          )}
          {b.kind === 'ol' && (
            <ol>
              {b.items.map((it, j) => (
                <li key={j}>{inline(it)}</li>
              ))}
            </ol>
          )}
        </Fragment>
      ))}
    </div>
  );
}

function Notice({ title, body, action }: { title: string; body: string; action: React.ReactNode }) {
  return (
    <div className="ai-notice">
      <AiBadge size={36} />
      <p className="text-sm font-semibold text-ink">{title}</p>
      <p className="text-[13px] leading-relaxed text-muted">{body}</p>
      {action}
    </div>
  );
}
