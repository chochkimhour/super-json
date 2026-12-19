import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, FileUp, KeyRound, Loader2, Plus, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react';
import { useStore } from '../store';
import { AUTO_MODEL, checkKey, isAuto, listModels, pickModel, type AiSettings } from '../lib/ai';
import { toast } from '../lib/toast';
import { MAX_KEYS, looksLikeKey, maskKey, mergeKeys, parseKeyText, useKeyHealth, type ApiKey, type KeyHealth } from '../lib/keys';

export function SettingsDialog() {
  const saved = useStore((s) => s.settings);
  const { saveSettings, setSettingsOpen } = useStore.getState();
  const [draft, setDraft] = useState<AiSettings>(saved);
  const [newKey, setNewKey] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [addError, setAddError] = useState('');
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [dropping, setDropping] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const firstRef = useRef<HTMLInputElement>(null);
  const resetHealth = useKeyHealth((s) => s.reset);
  const [available, setAvailable] = useState<string[]>([]);
  const [finding, setFinding] = useState(false);
  const best = pickModel(available);

  /** Check every key, then load the model list from the first key that works (listing uses no quota). */
  const checkAll = async () => {
    setFinding(true);
    await Promise.all(draft.apiKeys.map((k) => checkKey(draft, k)));
    for (const k of draft.apiKeys) {
      try {
        setAvailable(await listModels(k.key));
        break;
      } catch {
        /* try the next key */
      }
    }
    setFinding(false);
  };

  useEffect(() => {
    firstRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSettingsOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setSettingsOpen]);

  const full = draft.apiKeys.length >= MAX_KEYS;
  const setKeys = (apiKeys: ApiKey[]) => setDraft((d) => ({ ...d, apiKeys }));

  const addKey = () => {
    const k = newKey.trim();
    if (!k) return setAddError('Paste a key first.');
    if (!looksLikeKey(k)) return setAddError('That doesn’t look like a Gemini key. Keys are one long string of letters and digits (they may also contain - _ and .), like AIza… or AQ.…');
    const r = mergeKeys(draft.apiKeys, [{ label: newLabel.trim(), key: k }]);
    if (r.duplicates) return setAddError('This key is already in the list.');
    if (r.overLimit) return setAddError(`You can keep up to ${MAX_KEYS} keys. Remove one first.`);
    setKeys(r.keys);
    setNewKey('');
    setNewLabel('');
    setAddError('');
    setNotice(null);
  };

  const importText = (text: string, name: string) => {
    const parsed = parseKeyText(text);
    if (!parsed.keys.length) {
      setNotice({ tone: 'warn', text: `No keys found in ${name}. Put one key per line.` });
      return;
    }
    const r = mergeKeys(draft.apiKeys, parsed.keys);
    setKeys(r.keys);
    const parts = [`Added ${r.added} key${r.added === 1 ? '' : 's'} from ${name}.`];
    if (r.duplicates) parts.push(`${r.duplicates} already in the list.`);
    if (r.overLimit) parts.push(`${r.overLimit} skipped: the limit is ${MAX_KEYS}.`);
    if (parsed.skipped) parts.push(`${parsed.skipped} line${parsed.skipped === 1 ? '' : 's'} had no key.`);
    setNotice({ tone: r.added ? 'ok' : 'warn', text: parts.join(' ') });
  };

  const readFile = (f: File) => {
    if (f.size > 64 * 1024) {
      setNotice({ tone: 'warn', text: `${f.name} is too large for a key list. Use a small .txt file with one key per line.` });
      return;
    }
    f.text()
      .then((t) => importText(t, f.name))
      .catch(() => setNotice({ tone: 'warn', text: `Couldn't read ${f.name}.` }));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newKey.trim()) {
      addKey();
      return;
    }
    saveSettings({ ...draft, model: draft.model.trim() || AUTO_MODEL });
    setSettingsOpen(false);
    const n = draft.apiKeys.length;
    toast(
      !draft.aiEnabled
        ? { tone: 'info', title: 'AI turned off', body: 'Everything else keeps working.' }
        : n
          ? { tone: 'ai', title: 'AI settings saved', body: `${n} key${n === 1 ? '' : 's'}${n > 1 ? ` · ${draft.rotation === 'spread' ? 'take turns' : 'main key first'}` : ''}` }
          : { tone: 'warn', title: 'Saved without keys', body: 'Add a Gemini key to use AI features.' },
    );
  };

  return (
    <div
      className="overlay fixed inset-0 z-50 flex items-end justify-center bg-black/45 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && setSettingsOpen(false)}
      onDragOver={(e) => e.stopPropagation()}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <form role="dialog" aria-modal="true" aria-labelledby="settings-title" onSubmit={submit} className="dialog">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 id="settings-title" className="text-base font-semibold text-ink">
              AI settings
            </h2>
            <p className="text-xs text-muted">Optional. Everything else in Super JSON works without AI.</p>
          </div>
          <button type="button" className="btn btn-ghost icon-btn" aria-label="Close" onClick={() => setSettingsOpen(false)}>
            <X size={16} />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5">
          <label className="flex items-center justify-between gap-3 rounded-xl border border-line p-3" htmlFor="ai-enabled">
            <span className="text-sm font-medium text-ink">
              Use AI features
              <span className="block text-xs font-normal text-muted">Turn off when working with private data.</span>
            </span>
            <input
              id="ai-enabled"
              type="checkbox"
              className="switch"
              checked={draft.aiEnabled}
              onChange={(e) => setDraft({ ...draft, aiEnabled: e.target.checked })}
            />
          </label>

          {/* ---------- Keys ---------- */}
          <section
            className={`flex flex-col gap-3 rounded-xl ${dropping ? 'outline-2 outline-offset-4 outline-secondary outline-dashed' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDropping(true);
            }}
            onDragLeave={() => setDropping(false)}
            onDrop={(e) => {
              setDropping(false);
              const f = e.dataTransfer.files[0];
              if (f) readFile(f);
            }}
            aria-labelledby="keys-title"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="keys-title" className="flex items-center gap-2 text-sm font-semibold text-ink">
                <KeyRound size={15} className="text-secondary" /> Gemini API keys
                <span className="tabular rounded-full bg-sunken px-2 text-xs font-medium text-muted">
                  {draft.apiKeys.length}/{MAX_KEYS}
                </span>
              </h3>
              <div className="flex gap-1.5">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".txt,text/plain,.env"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) readFile(f);
                    e.target.value = '';
                  }}
                />
                <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()} disabled={full}>
                  <FileUp size={13} /> Import .txt
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!draft.apiKeys.length}
                  onClick={checkAll}
                  title="Checks each key with Google. Uses no quota."
                >
                  {finding ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />} Check all
                </button>
              </div>
            </div>

            {notice && (
              <p className={`rounded-lg px-3 py-2 text-xs ${notice.tone === 'ok' ? 'bg-secondary-soft text-secondary' : 'bg-sunken text-warn'}`} role="status">
                {notice.text}
              </p>
            )}

            {draft.apiKeys.length > 0 ? (
              <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-xl border border-line">
                {draft.apiKeys.map((k, i) => (
                  <KeyRow
                    key={k.id}
                    index={i}
                    apiKey={k}
                    settings={draft}
                    onLabel={(label) => setKeys(draft.apiKeys.map((x) => (x.id === k.id ? { ...x, label } : x)))}
                    onRemove={() => {
                      setKeys(draft.apiKeys.filter((x) => x.id !== k.id));
                      resetHealth(k.id);
                    }}
                  />
                ))}
              </ul>
            ) : (
              <div className="flex flex-col items-center gap-1 rounded-xl border border-dashed border-line px-4 py-5 text-center">
                <p className="text-sm text-ink">No keys yet</p>
                <p className="text-xs text-muted">Add one below, or drop a .txt file here with one key per line.</p>
              </div>
            )}

            {!full && (
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-col gap-1.5 sm:flex-row">
                  <input
                    ref={firstRef}
                    id="new-key"
                    className="field flex-1 font-mono"
                    type="password"
                    placeholder="Paste a key (AIza… or AQ.…)"
                    autoComplete="off"
                    spellCheck={false}
                    value={newKey}
                    aria-label="New API key"
                    aria-invalid={!!addError}
                    aria-describedby="new-key-help"
                    onChange={(e) => {
                      setNewKey(e.target.value);
                      setAddError('');
                    }}
                  />
                  <input
                    id="new-label"
                    className="field sm:w-36"
                    placeholder="Label (optional)"
                    value={newLabel}
                    maxLength={40}
                    aria-label="Label for the new key"
                    onChange={(e) => setNewLabel(e.target.value)}
                  />
                  <button type="button" className="btn btn-secondary" onClick={addKey}>
                    <Plus size={14} /> Add
                  </button>
                </div>
                {addError && <p className="text-xs text-danger">{addError}</p>}
              </div>
            )}
            <p id="new-key-help" className="text-xs leading-relaxed text-muted">
              Free keys come from{' '}
              <a className="text-primary underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                aistudio.google.com/apikey
              </a>
              . For a .txt file, put one key per line; a label is optional, like <code className="font-mono text-ink">Work = AIza…</code>.
              Lines starting with <code className="font-mono text-ink">#</code> are ignored. Keys are saved only in this browser and sent
              only to Google.
            </p>
          </section>

          {/* ---------- Rotation ---------- */}
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-ink">When you have several keys</h3>
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Key rotation">
              <RotationOption
                checked={draft.rotation === 'spread'}
                onChange={() => setDraft({ ...draft, rotation: 'spread' })}
                title="Take turns"
                body="Each request uses the next key, so the free limit is shared across all keys."
              />
              <RotationOption
                checked={draft.rotation === 'fallback'}
                onChange={() => setDraft({ ...draft, rotation: 'fallback' })}
                title="Main key first"
                body="Always start with key 1. Move to the next key only when it hits a limit."
              />
            </div>
            <p className="text-xs text-muted">Either way, a key that hits its limit rests for a minute and a rejected key is skipped.</p>
          </section>

          {/* ---------- Model ---------- */}
          <section className="flex flex-col gap-1.5">
            <label htmlFor="model" className="text-sm font-semibold text-ink">
              Model
            </label>
            <div className="flex gap-1.5">
              <input
                id="model"
                className="field flex-1 font-mono"
                list="model-options"
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                placeholder={AUTO_MODEL}
                spellCheck={false}
              />
              {!isAuto(draft.model) && (
                <button type="button" className="btn" onClick={() => setDraft({ ...draft, model: AUTO_MODEL })}>
                  Use auto
                </button>
              )}
            </div>
            <datalist id="model-options">
              <option value={AUTO_MODEL} />
              {available.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
            <p className="text-xs leading-relaxed text-muted">
              {isAuto(draft.model) ? (
                <>
                  <b className="font-semibold text-ink">auto</b> (recommended) picks the newest Flash model your keys can use
                  {best ? (
                    <>
                      , right now <code className="font-mono text-secondary">{best}</code>
                    </>
                  ) : (
                    <>. Press Check all to see which one</>
                  )}
                  . Google retires old models, so auto keeps working.
                </>
              ) : (
                <>
                  If this model is retired or not offered to your keys, the app switches to the best available one.
                  {available.length > 0 && !available.includes(draft.model.trim()) && (
                    <span className="text-warn"> Your keys don't list this model.</span>
                  )}
                </>
              )}
            </p>
          </section>

          <p className="rounded-xl bg-sunken px-3 py-2.5 text-xs leading-relaxed text-muted">
            The AI receives your data's schema and a small trimmed sample, not the full file. On the free tier, Google may use what you
            send to improve its products.
          </p>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-line px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            className="btn btn-ghost text-danger"
            disabled={!draft.apiKeys.length}
            onClick={() => {
              if (!confirmClear) return setConfirmClear(true);
              setKeys([]);
              resetHealth();
              setConfirmClear(false);
            }}
            onBlur={() => setConfirmClear(false)}
          >
            <Trash2 size={14} /> {confirmClear ? 'Click again to remove all' : 'Remove all keys'}
          </button>
          <div className="flex gap-2">
            <button type="button" className="btn flex-1 sm:flex-none" onClick={() => setSettingsOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary flex-1 sm:flex-none">
              Save
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

function KeyRow({
  index,
  apiKey,
  settings,
  onLabel,
  onRemove,
}: {
  index: number;
  apiKey: ApiKey;
  settings: AiSettings;
  onLabel: (l: string) => void;
  onRemove: () => void;
}) {
  const [show, setShow] = useState(false);
  const health = useKeyHealth((s) => s.health[apiKey.id]);
  return (
    <li className="flex flex-col gap-2 bg-panel px-3 py-2.5 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-sunken text-xs font-semibold text-muted">
          {index + 1}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <input
            className="w-full min-w-0 rounded border-0 bg-transparent p-0 text-[13px] font-medium text-ink outline-none placeholder:text-muted focus-visible:outline-2"
            value={apiKey.label}
            placeholder={`Key ${index + 1}`}
            maxLength={40}
            aria-label={`Label for key ${index + 1}`}
            onChange={(e) => onLabel(e.target.value)}
          />
          <code className="truncate font-mono text-[11.5px] text-muted">{show ? apiKey.key : maskKey(apiKey.key)}</code>
        </div>
      </div>
      <div className="flex items-center gap-1 pl-8 sm:pl-0">
        <HealthPill h={health} />
        <button
          type="button"
          className="btn btn-ghost btn-sm icon-btn"
          aria-label={show ? 'Hide key' : 'Show key'}
          onClick={() => setShow(!show)}
        >
          {show ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm icon-btn"
          aria-label={`Check key ${index + 1}`}
          title="Check with Google (uses no quota)"
          onClick={() => checkKey(settings, apiKey)}
        >
          <RefreshCw size={13} />
        </button>
        <button type="button" className="btn btn-ghost btn-sm icon-btn text-danger" aria-label={`Remove key ${index + 1}`} onClick={onRemove}>
          <Trash2 size={13} />
        </button>
      </div>
    </li>
  );
}

function HealthPill({ h }: { h?: KeyHealth }) {
  const [, tick] = useState(0);
  const resting = h?.state === 'limited' && (h.until ?? 0) > Date.now();
  useEffect(() => {
    if (!resting) return;
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [resting]);

  if (!h || h.state === 'unknown') {
    return h?.message ? <span className="pill pill-muted" title={h.message}>Not checked</span> : <span className="pill pill-muted">Not checked</span>;
  }
  if (h.state === 'checking')
    return (
      <span className="pill pill-muted">
        <Loader2 size={11} className="animate-spin" /> Checking
      </span>
    );
  if (h.state === 'ok')
    return (
      <span className="pill pill-ok" title={h.message ?? (h.uses ? `Used ${h.uses} times this visit` : undefined)}>
        <CheckCircle2 size={11} /> Works{h.uses ? ` · ${h.uses}` : ''}
      </span>
    );
  if (h.state === 'limited' && resting)
    return (
      <span className="pill pill-warn tabular" title={h.message}>
        Resting {Math.ceil(((h.until ?? 0) - Date.now()) / 1000)}s
      </span>
    );
  if (h.state === 'limited') return <span className="pill pill-muted">Ready again</span>;
  return (
    <span className="pill pill-bad" title={h.message}>
      Rejected
    </span>
  );
}

function RotationOption({ checked, onChange, title, body }: { checked: boolean; onChange: () => void; title: string; body: string }) {
  return (
    <label className={`option ${checked ? 'is-on' : ''}`}>
      <input type="radio" name="rotation" className="sr-only" checked={checked} onChange={onChange} />
      <span className="text-[13px] font-semibold text-ink">{title}</span>
      <span className="text-xs leading-relaxed text-muted">{body}</span>
    </label>
  );
}
