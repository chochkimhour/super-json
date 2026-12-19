import { create } from 'zustand';

export const MAX_KEYS = 10;
/** How long a rate-limited key rests before it is tried again. */
export const COOLDOWN_MS = 60_000;

export interface ApiKey {
  id: string;
  label: string;
  key: string;
}

export type KeyState = 'unknown' | 'ok' | 'limited' | 'invalid' | 'checking';

export interface KeyHealth {
  state: KeyState;
  /** For 'limited': when the key can be used again. */
  until?: number;
  message?: string;
  lastUsed?: number;
  uses?: number;
  /** The model this key will use, found by Check. */
  model?: string;
}

// Google keys come in two shapes: classic "AIza..." keys and newer "AQ.Ab8..." keys that contain dots.
// A key may contain . - _ inside, but never starts or ends with a dot.
const KEY_RE = /[A-Za-z0-9][A-Za-z0-9._-]{18,}[A-Za-z0-9_-]/;
const KNOWN_PREFIX = /^(AIza|AQ\.)/;

export const newId = () => Math.random().toString(36).slice(2, 10);

export function maskKey(k: string): string {
  return k.length <= 10 ? '••••' : `${k.slice(0, 4)}••••${k.slice(-4)}`;
}

export function looksLikeKey(k: string): boolean {
  return new RegExp(`^${KEY_RE.source}$`).test(k.trim());
}

export interface ParsedKeys {
  keys: { label: string; key: string }[];
  skipped: number;
}

/**
 * Read keys from text: one per line. Blank lines and lines starting with # or // are ignored.
 * A line may carry a label: `Work = AIza...`, `Work: AQ.Ab8...`, `GEMINI_API_KEY="AIza..."`, or `AIza...  # work`.
 */
export function parseKeyText(text: string): ParsedKeys {
  const keys: { label: string; key: string }[] = [];
  let skipped = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;
    // Prefer tokens that start like a Google key; otherwise take the longest key-like token (so long labels aren't mistaken for keys).
    const found = [...line.matchAll(new RegExp(KEY_RE.source, 'g'))];
    const m = found.find((x) => KNOWN_PREFIX.test(x[0])) ?? found.sort((a, b) => b[0].length - a[0].length)[0];
    if (!m) {
      skipped++;
      continue;
    }
    const key = m[0];
    const before = line
      .slice(0, m.index)
      .replace(/^export\s+/i, '')
      .replace(/["'`]/g, '')
      .replace(/[:=\s]+$/, '')
      .trim();
    const after = line.slice((m.index ?? 0) + key.length).replace(/^["'`\s]*(#|\/\/)?\s*/, '').trim();
    const label = (before && !/^[A-Z0-9_]+$/.test(before) ? before : '') || after || '';
    keys.push({ label: /[A-Za-z0-9]/.test(label) ? label.slice(0, 40) : "", key });
  }
  return { keys, skipped };
}

/** Merge new keys into a list: no duplicates, at most MAX_KEYS. */
export function mergeKeys(current: ApiKey[], incoming: { label: string; key: string }[]) {
  const out = [...current];
  const seen = new Set(current.map((k) => k.key));
  let added = 0;
  let duplicates = 0;
  let overLimit = 0;
  for (const k of incoming) {
    if (seen.has(k.key)) {
      duplicates++;
      continue;
    }
    if (out.length >= MAX_KEYS) {
      overLimit++;
      continue;
    }
    seen.add(k.key);
    out.push({ id: newId(), label: k.label, key: k.key });
    added++;
  }
  return { keys: out, added, duplicates, overLimit };
}

/** Live status of each key for this visit (not saved). */
interface HealthStore {
  health: Record<string, KeyHealth>;
  set: (id: string, h: Partial<KeyHealth>) => void;
  reset: (id?: string) => void;
}

export const useKeyHealth = create<HealthStore>((set, get) => ({
  health: {},
  set: (id, h) => set({ health: { ...get().health, [id]: { ...(get().health[id] ?? { state: 'unknown' }), ...h } } }),
  reset: (id) => {
    if (id === undefined) return set({ health: {} });
    const health = { ...get().health };
    delete health[id];
    set({ health });
  },
}));

export function healthOf(id: string): KeyHealth {
  return useKeyHealth.getState().health[id] ?? { state: 'unknown' };
}

/** True when the key can be tried now. */
export function isUsable(id: string, now = Date.now()): boolean {
  const h = healthOf(id);
  if (h.state === 'invalid') return false;
  if (h.state === 'limited' && (h.until ?? 0) > now) return false;
  return true;
}

let cursor = 0;

/**
 * Order in which to try keys for one request.
 * 'spread' starts at the next key each time so free limits are shared out;
 * 'fallback' always starts with the first key and moves on only when it fails.
 */
export function keyOrder(keys: ApiKey[], mode: 'spread' | 'fallback'): ApiKey[] {
  if (!keys.length) return [];
  const start = mode === 'spread' ? cursor++ % keys.length : 0;
  return [...keys.slice(start), ...keys.slice(0, start)];
}
