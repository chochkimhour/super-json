import { useEffect, useRef, type ReactNode } from 'react';
import {
  BookOpen,
  Compass,
  Keyboard,
  Map as MapIcon,
  PlayCircle,
  Rocket,
  Search,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { AiGlyph } from './AiMark';
import { useStore, type GuideTab } from '../store';
import { APP_VERSION, RELEASES } from '../lib/version';
import type { ValueType } from '../lib/types';

const TYPES: ValueType[] = ['object', 'array', 'string', 'number', 'boolean', 'null'];

const SECTIONS: { id: GuideTab; label: string; icon: ComponentType<{ size?: number; className?: string }> }[] = [
  { id: 'start', label: 'Quick start', icon: Rocket },
  { id: 'map', label: 'The map', icon: MapIcon },
  { id: 'search', label: 'Search & fields', icon: Search },
  { id: 'ai', label: 'Ask AI', icon: AiGlyph },
  { id: 'keys', label: 'Shortcuts', icon: Keyboard },
  { id: 'new', label: "What's new", icon: BookOpen },
];

export function GuideDialog() {
  const tab = useStore((s) => s.guide) ?? 'start';
  const { openGuide, closeGuide, setTour } = useStore.getState();
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeGuide();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeGuide]);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [tab]);

  return (
    <div
      className="overlay fixed inset-0 z-50 flex items-end justify-center bg-black/45 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && closeGuide()}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="guide-title" className="dialog guide">
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <span className="guide-badge" aria-hidden="true">
            <Compass size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="guide-title" className="text-[15px] font-semibold text-ink">
              How to use Super JSON
            </h2>
            <p className="text-xs text-muted">
              Version {APP_VERSION} · everything runs in your browser
            </p>
          </div>
          <button ref={closeRef} className="btn btn-ghost icon-btn" onClick={closeGuide} aria-label="Close guide">
            <X size={17} />
          </button>
        </div>

        <div className="guide-main">
          <nav className="guide-nav" aria-label="Guide sections">
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              return (
                <button
                  key={s.id}
                  className={`guide-link ${tab === s.id ? 'is-on' : ''}`}
                  onClick={() => openGuide(s.id)}
                  aria-current={tab === s.id ? 'page' : undefined}
                >
                  <Icon size={15} /> <span>{s.label}</span>
                </button>
              );
            })}
          </nav>
          <div ref={bodyRef} className="guide-body" key={tab}>
            {tab === 'start' && <QuickStart />}
            {tab === 'map' && <MapHelp />}
            {tab === 'search' && <SearchHelp />}
            {tab === 'ai' && <AiHelp />}
            {tab === 'keys' && <Shortcuts />}
            {tab === 'new' && <WhatsNew />}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3">
          <p className="hidden text-xs text-muted sm:block">
            Open this guide any time with <span className="kbd">?</span>
          </p>
          <div className="ml-auto flex gap-2">
            <button className="btn" onClick={closeGuide}>
              Close
            </button>
            <button className="btn btn-primary" onClick={() => setTour(true)}>
              <PlayCircle size={15} /> Take the tour
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function H({ children }: { children: ReactNode }) {
  return <h3 className="text-[13px] font-semibold text-ink">{children}</h3>;
}

function P({ children }: { children: ReactNode }) {
  return <p className="text-[13px] leading-relaxed text-muted">{children}</p>;
}

function Steps({ items }: { items: { title: string; body: ReactNode }[] }) {
  return (
    <ol className="guide-steps">
      {items.map((it, i) => (
        <li key={i}>
          <span className="guide-num">{i + 1}</span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="text-[13px] font-semibold text-ink">{it.title}</p>
            <p className="text-[13px] leading-relaxed text-muted">{it.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Tip({ children }: { children: ReactNode }) {
  return <p className="guide-tip">{children}</p>;
}

function QuickStart() {
  return (
    <>
      <P>Super JSON turns JSON into a map you can read, search and explore. Four steps:</P>
      <Steps
        items={[
          {
            title: 'Load your JSON',
            body: (
              <>
                Press <b>Open</b>, drop a <code>.json</code> file anywhere on the page, or paste text into the editor on the left. No data yet?
                Try <b>Examples</b>.
              </>
            ),
          },
          {
            title: 'Read the map',
            body: 'Each card is one object or array. Its rows are the fields inside. A line goes from a row to the card it opens.',
          },
          {
            title: 'Find what you need',
            body: (
              <>
                Press <span className="kbd">/</span> and type a word, a value, or a path like <code>$.orders[*].total</code>. Matches light up on
                the map.
              </>
            ),
          },
          {
            title: 'Ask AI (optional)',
            body: 'Add a free Gemini key, then ask questions in your own words, like "How many orders are paid?"',
          },
        ]}
      />
      <Tip>Your data never leaves your browser, except the small parts the AI needs when you use it.</Tip>
    </>
  );
}

function MapHelp() {
  return (
    <>
      <H>Cards and lines</H>
      <P>
        Every object <code>{'{ }'}</code> and array <code>[ ]</code> becomes a card. Simple values (text, numbers, true/false) are rows inside
        their card. Lines start at the row they belong to and end at the child card.
      </P>
      <div className="flex flex-wrap gap-1.5">
        {TYPES.map((t) => (
          <span key={t} className="guide-type">
            <span className="mix-dot" style={{ background: `var(--t-${t})` }} />
            <span className={`t-${t} font-mono text-[11.5px] font-semibold`}>{t}</span>
          </span>
        ))}
      </div>
      <P>Each type always has the same color: on cards, lines, search results and the structure list.</P>

      <H>Levels</H>
      <P>
        Root is level 0, its children are level 1, and so on. Shaded bands and the header strip show each level. Use <b>Levels 1 2 3 … All</b>{' '}
        in the toolbar to open the map to that depth, or click a level name in the header strip.
      </P>

      <H>Moving around</H>
      <ul className="guide-list">
        <li>
          <b>Click</b> a card to see its path, contents and JSON in <b>Details</b>.
        </li>
        <li>
          <b>Double-click</b> a card (or its arrow) to fold or open it.
        </li>
        <li>
          <b>Drag</b> to move, <b>scroll</b> or pinch to zoom, <span className="kbd">F</span> to fit on screen,{' '}
          <span className="kbd">R</span> to reset dragged cards back into place.
        </li>
        <li>The arrow button switches between left-to-right and top-to-bottom.</li>
        <li>The path under the map shows where the selected card is. Click a step to jump there.</li>
      </ul>
      <Tip>Very big files: only part of the map is drawn at first, so it stays fast. Open more with Levels or by double-clicking cards.</Tip>
    </>
  );
}

function SearchHelp() {
  return (
    <>
      <H>Search</H>
      <P>
        Press <span className="kbd">/</span> or <span className="kbd">Ctrl</span> <span className="kbd">F</span>. Type any word to find it in keys
        and values. Use the filters to search only keys, only values, or one type. <b>Fuzzy</b> also finds close spellings.
      </P>
      <P>
        Press <span className="kbd">Enter</span> for the next match and <span className="kbd">Shift</span> <span className="kbd">Enter</span> for
        the previous one. The map jumps to each match.
      </P>

      <H>Path search (JSONPath)</H>
      <P>Start with $ to pick exact places in the data:</P>
      <ul className="guide-list font-mono text-[12px]">
        <li>
          <code>$.customers[*].email</code> <span className="font-sans text-muted">every customer's email</span>
        </li>
        <li>
          <code>$..price</code> <span className="font-sans text-muted">every "price", at any depth</span>
        </li>
        <li>
          <code>{"$.orders[?(@.total > 50)]"}</code> <span className="font-sans text-muted">orders over 50</span>
        </li>
        <li>
          <code>{"$.customers[?(!@.email)]"}</code> <span className="font-sans text-muted">customers with no email</span>
        </li>
      </ul>

      <H>Structure tab</H>
      <P>
        See the numbers at a glance, the mix of types, and a list of every field. A <b className="text-warn">%</b> means the field is missing in
        some items. Click a field to find every place it appears.
      </P>
    </>
  );
}

function AiHelp() {
  return (
    <>
      <P>AI is optional. Everything else works without it.</P>
      <Steps
        items={[
          {
            title: 'Get a free key',
            body: (
              <>
                Create a Gemini API key at{' '}
                <a className="text-primary underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                  Google AI Studio
                </a>
                . Keep it private, like a password.
              </>
            ),
          },
          {
            title: 'Add it',
            body: 'Press the AI button, paste the key, and press Save. You can add up to 10 keys or import them from a .txt file (one per line). When one key hits its limit, the next one is used.',
          },
          {
            title: 'Ask',
            body: 'Open the AI tab and ask anything: what the data is about, counts, totals, who or which, what is missing. Ask follow-up questions too.',
          },
        ]}
      />
      <H>How it answers</H>
      <P>
        The AI plans a search, the app runs it on your full data here in the browser and works out exact counts and totals, then the AI writes
        the answer. The answer appears word by word, and the time it took is shown under it. Press <b>Stop</b> to cancel a slow answer, and{' '}
        <b>Show on map</b> to see the items it used.
      </P>
      <H>The AI status light</H>
      <ul className="guide-list">
        <li className="flex items-center gap-2">
          <span className="ai-status" /> Grey: no key yet, or AI is turned off.
        </li>
        <li className="flex items-center gap-2">
          <span className="ai-on">
            <span className="ai-status" />
          </span>{' '}
          Teal, breathing slowly: ready.
        </li>
        <li className="flex items-center gap-2">
          <span className="ai-on ai-busy">
            <span className="ai-status" />
          </span>{' '}
          Pulsing fast: working on your question.
        </li>
      </ul>
      <Tip>
        Your whole file is never sent. Only the list of fields, a few example items, your question and short search results go to Google.
        With free keys, Google may use them to improve its products, so don't ask AI about private or secret data.
      </Tip>
    </>
  );
}

function Shortcuts() {
  const rows: [ReactNode, string][] = [
    [<><span className="kbd">/</span> or <span className="kbd">Ctrl</span> <span className="kbd">F</span></>, 'Search'],
    [<span className="kbd">Enter</span>, 'Next match'],
    [<><span className="kbd">Shift</span> <span className="kbd">Enter</span></>, 'Previous match'],
    [<span className="kbd">F</span>, 'Fit the map on screen'],
    [<span className="kbd">R</span>, 'Reset dragged card positions'],
    [<span className="kbd">Esc</span>, 'Clear selection / close'],
    [<span className="kbd">?</span>, 'Open this guide'],
    ['Double-click a card', 'Fold or open it'],
    [<span className="kbd">Enter</span>, 'Send a question (AI tab)'],
  ];
  return (
    <table className="guide-table">
      <tbody>
        {rows.map(([k, v], i) => (
          <tr key={i}>
            <td>{k}</td>
            <td>{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function WhatsNew() {
  return (
    <>
      {RELEASES.map((r) => (
        <section key={r.version} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="pill pill-ok font-mono">v{r.version}</span>
            <H>{r.title}</H>
            <span className="text-xs text-subtle">{r.date}</span>
          </div>
          <ul className="guide-list">
            {r.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
