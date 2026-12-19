import { schemaText, trimSample, formatBytes } from './analyze';
import { COOLDOWN_MS, healthOf, isUsable, keyOrder, useKeyHealth, type ApiKey } from './keys';
import type { Analysis } from './types';
import { toast } from './toast';
import { create } from 'zustand';

/** How many Gemini requests are running right now (drives the animated AI status light). */
export const useAiActivity = create<{ busy: number }>(() => ({ busy: 0 }));
const track = (d: number) => useAiActivity.setState((s) => ({ busy: Math.max(0, s.busy + d) }));

export interface AiSettings {
  apiKeys: ApiKey[];
  model: string;
  aiEnabled: boolean;
  /** 'spread': take turns between keys; 'fallback': use the first key, move on only when it fails. */
  rotation: 'spread' | 'fallback';
}

/** 'auto' asks Google which models each key can use and picks the newest Flash model. */
export const AUTO_MODEL = 'auto';
export const DEFAULT_MODEL = AUTO_MODEL;
/** Older defaults that Google has retired. Saved settings using them switch to auto. */
export const RETIRED_DEFAULTS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];

export const DEFAULT_SETTINGS: AiSettings = { apiKeys: [], model: AUTO_MODEL, aiEnabled: true, rotation: 'spread' };

export function aiReady(s: AiSettings): boolean {
  return s.aiEnabled && s.apiKeys.length > 0;
}

export function isAuto(model: string): boolean {
  const m = model.trim().toLowerCase();
  return !m || m === AUTO_MODEL;
}

type Kind = 'invalid' | 'limited' | 'model' | 'busy' | 'network' | 'other';

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function classify(e: unknown): Kind {
  const msg = errText(e);
  if (/api key not valid|API_KEY_INVALID|api key expired|\b401\b|unauthenticated/i.test(msg)) return 'invalid';
  if (/\b429\b|RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) return 'limited';
  if (/\b404\b|NOT_FOUND|not found|no longer available|is not supported|deprecated/i.test(msg)) return 'model';
  if (/\b403\b|permission_denied/i.test(msg)) return 'invalid';
  if (/\b50[0234]\b|UNAVAILABLE|overloaded|INTERNAL|DEADLINE_EXCEEDED|try again later/i.test(msg)) return 'busy';
  if (/failed to fetch|networkerror|load failed|network/i.test(msg)) return 'network';
  return 'other';
}

type GenAI = import('@google/genai').GoogleGenAI;
const clients = new Map<string, Promise<GenAI>>();

/** One client per key. The SDK is loaded only when AI is used, so the app stays light without it. */
function client(key: string): Promise<GenAI> {
  let c = clients.get(key);
  if (!c) {
    c = import('@google/genai').then(({ GoogleGenAI }) => new GoogleGenAI({ apiKey: key }));
    c.catch(() => clients.delete(key));
    clients.set(key, c);
  }
  return c;
}

/**
 * Get ready before the first question: load the SDK and look up the model for the first usable key,
 * so asking doesn't wait for either. Costs no quota.
 */
export function warmUp(s: AiSettings): void {
  const k = keyOrder(s.apiKeys, s.rotation).find((x) => isUsable(x.id));
  if (!k) return;
  client(k.key).catch(() => undefined);
  modelFor(s, k.key).catch(() => undefined);
}

/* ---------- Speed: keep "thinking" short ---------- */

/** Models that rejected our thinking setting; they get the model default from then on. */
const noThinking = new Set<string>();

/**
 * Newer Gemini models "think" before answering, which is slow. Our prompts are simple and the app
 * computes the numbers itself, so ask for the least thinking each model family allows.
 */
function fastThinking(model: string): Record<string, unknown> | undefined {
  if (noThinking.has(model)) return undefined;
  const m = model.match(/^gemini-(\d+)(?:\.(\d+))?/);
  const major = m ? Number(m[1]) : 0;
  const pro = /pro/.test(model);
  if (major >= 3) return { thinkingLevel: pro ? 'LOW' : 'MINIMAL' };
  if (/^gemini-2\.5-flash/.test(model)) return { thinkingBudget: 0 };
  return undefined;
}

const isThinkingError = (e: unknown) => /thinking/i.test(errText(e)) && /400|INVALID_ARGUMENT|not supported|invalid/i.test(errText(e));

/* ---------- Models ---------- */

const EXCLUDE = /(image|tts|audio|live|embed|vision|thinking|exp|computer|robotics|native|learnlm|aqa|veo|imagen|lyria|gemma)/i;

/** Rank text models: newest version first, stable before preview, full Flash before Lite, Pro last (slow on free tier). */
export function pickModel(names: string[]): string | null {
  const candidates = names.filter((n) => n.startsWith('gemini-') && !EXCLUDE.test(n));
  if (!candidates.length) return null;
  const score = (n: string) => {
    const v = parseFloat(n.match(/^gemini-(\d+(?:\.\d+)?)/)?.[1] ?? '0');
    const flash = /flash/.test(n);
    const lite = /lite/.test(n);
    const pro = /pro/.test(n);
    const preview = /preview/.test(n);
    const dated = /\d{2}-\d{2,4}$/.test(n);
    return (flash ? 1e6 : pro ? 5e5 : 0) + v * 1e3 - (preview ? 300 : 0) - (lite ? 100 : 0) - (dated ? 10 : 0) - n.length / 100;
  };
  return [...candidates].sort((a, b) => score(b) - score(a))[0];
}

const modelCache = new Map<string, Promise<string[]>>();

/** Text models this key can use. Free: listing models costs no quota. */
export function listModels(key: string): Promise<string[]> {
  let p = modelCache.get(key);
  if (!p) {
    p = (async () => {
      const ai = await client(key);
      const pager = await ai.models.list({ config: { pageSize: 200 } });
      const names: string[] = [];
      for await (const m of pager) {
        if (m.name && (!m.supportedActions || m.supportedActions.includes('generateContent'))) names.push(m.name.replace(/^models\//, ''));
      }
      return names;
    })();
    p.catch(() => modelCache.delete(key));
    modelCache.set(key, p);
  }
  return p;
}

/** Remembers a working replacement once a chosen model turns out to be retired. */
const replacement = new Map<string, string>();

async function autoModel(key: string): Promise<string> {
  const m = pickModel(await listModels(key));
  if (!m) throw new Error('No Gemini text model is available to this key.');
  return m;
}

/** The model a request will use with this key. */
export async function modelFor(s: AiSettings, key: string): Promise<string> {
  if (isAuto(s.model)) return autoModel(key);
  return replacement.get(s.model.trim()) ?? s.model.trim();
}

/* ---------- Keys ---------- */

export class AllKeysUnavailable extends Error {
  /** Google's own message from the last failed key, if any. */
  readonly detail: string;

  constructor(message: string, detail = '') {
    super(message);
    this.detail = detail;
  }
}

export function isAbortError(e: unknown): boolean {
  if (e instanceof DOMException && e.name === 'AbortError') return true;
  if (e instanceof Error && (e.name === 'AbortError' || /\baborted\b/i.test(e.message))) return true;
  return false;
}

/**
 * Run one request, trying keys in turn. A rate-limited key rests for a minute, a rejected key
 * is skipped until it is checked again, and when Gemini is busy the next key is tried.
 */
async function withKeys<T>(s: AiSettings, run: (key: string) => Promise<T>, signal?: AbortSignal): Promise<{ value: T; key: ApiKey }> {
  signal?.throwIfAborted();
  const health = useKeyHealth.getState();
  const order = keyOrder(s.apiKeys, s.rotation).filter((k) => isUsable(k.id));
  if (!order.length) throw new AllKeysUnavailable(unavailableMessage(s.apiKeys));
  let lastBusy: unknown = null;
  let lastKeyError: unknown = null;
  for (const k of order) {
    signal?.throwIfAborted();
    const next = order[order.indexOf(k) + 1];
    try {
      const value = await run(k.key);
      const h = healthOf(k.id);
      health.set(k.id, { state: 'ok', message: undefined, until: undefined, lastUsed: Date.now(), uses: (h.uses ?? 0) + 1 });
      return { value, key: k };
    } catch (e) {
      if (signal?.aborted || isAbortError(e)) throw e;
      const kind = classify(e);
      if (kind === 'invalid' || kind === 'limited') lastKeyError = e;
      if (kind === 'invalid') {
        health.set(k.id, { state: 'invalid', message: 'Google rejected this key.' });
        if (next) toast({ tone: 'warn', title: `${keyName(s, k)} was rejected`, body: `Trying ${keyName(s, next)} instead.` });
        continue;
      }
      if (kind === 'limited') {
        health.set(k.id, { state: 'limited', until: Date.now() + COOLDOWN_MS, message: 'Free limit reached. Resting for a minute.' });
        if (next) toast({ tone: 'ai', title: `${keyName(s, k)} hit its free limit`, body: `Switched to ${keyName(s, next)}. It rests for a minute.` });
        continue;
      }
      if (kind === 'busy') {
        lastBusy = e;
        if (next) continue;
        // Last key: wait a moment and try it once more (abortable).
        await new Promise<void>((resolve, reject) => {
          const t = setTimeout(resolve, 1500);
          signal?.addEventListener('abort', () => {
            clearTimeout(t);
            reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
          }, { once: true });
        });
        return { value: await run(k.key), key: k };
      }
      throw e;
    }
  }
  if (lastBusy) throw lastBusy;
  throw new AllKeysUnavailable(unavailableMessage(s.apiKeys), lastKeyError ? errText(lastKeyError).slice(0, 600) : '');
}

function unavailableMessage(keys: ApiKey[]): string {
  const now = Date.now();
  const hs = keys.map((k) => healthOf(k.id));
  const invalid = hs.filter((h) => h.state === 'invalid').length;
  const resting = hs.filter((h) => h.state === 'limited' && (h.until ?? 0) > now);
  if (invalid === keys.length)
    return `${keys.length === 1 ? 'Your API key was' : `All ${keys.length} API keys were`} rejected by Google. Open AI settings and press Check all, or add a new key.`;
  const wait = resting.length ? Math.ceil((Math.min(...resting.map((h) => h.until ?? now)) - now) / 1000) : 60;
  return `Every usable key has hit its free limit. Try again in about ${wait} seconds, or add more keys in AI settings.`;
}

export interface GenResult {
  text: string;
  key: ApiKey;
  model: string;
}

/**
 * Ask Gemini. With `onText`, the answer streams in and `onText` gets the text so far after each piece,
 * so people can start reading before the model has finished.
 */
export async function generate(
  s: AiSettings,
  prompt: string,
  asJson: boolean,
  onText?: (text: string) => void,
  signal?: AbortSignal,
): Promise<GenResult> {
  track(1);
  try {
    return await generateNow(s, prompt, asJson, onText, signal);
  } finally {
    track(-1);
  }
}

async function generateNow(
  s: AiSettings,
  prompt: string,
  asJson: boolean,
  onText?: (text: string) => void,
  signal?: AbortSignal,
): Promise<GenResult> {
  const { value, key } = await withKeys(s, async (apiKey) => {
    const ai = await client(apiKey);
    const once = async (model: string) => {
      signal?.throwIfAborted();
      // Leave temperature at the model default: newer Gemini models work best that way.
      const config: Record<string, unknown> = {};
      if (asJson) config.responseMimeType = 'application/json';
      if (signal) config.abortSignal = signal;
      const thinking = fastThinking(model);
      if (thinking) config.thinkingConfig = thinking;
      if (onText) {
        const stream = await ai.models.generateContentStream({ model, contents: prompt, config });
        let text = '';
        for await (const chunk of stream) {
          signal?.throwIfAborted();
          text += chunk.text ?? '';
          onText(text);
        }
        return { text, model };
      }
      const res = await ai.models.generateContent({ model, contents: prompt, config });
      return { text: res.text ?? '', model };
    };
    const call = async (model: string) => {
      try {
        return await once(model);
      } catch (e) {
        // This model doesn't accept our thinking setting: use its default from now on.
        if (!fastThinking(model) || !isThinkingError(e)) throw e;
        noThinking.add(model);
        return await once(model);
      }
    };
    const model = await modelFor(s, apiKey);
    try {
      return await call(model);
    } catch (e) {
      // The chosen model was retired or isn't offered to this key: switch to the best available one.
      if (classify(e) !== 'model') throw e;
      const alt = await autoModel(apiKey).catch(() => null);
      if (!alt || alt === model) throw e;
      if (!isAuto(s.model)) {
        replacement.set(s.model.trim(), alt);
        toast({ tone: 'ai', title: `${model} isn't available`, body: `Using ${alt} instead. You can change the model in AI settings.` });
      }
      return await call(alt);
    }
  }, signal);
  return { text: value.text, key, model: value.model };
}

/** Check one key without using any quota: list the models it can use. */
export async function checkKey(s: AiSettings, k: ApiKey): Promise<void> {
  const health = useKeyHealth.getState();
  health.set(k.id, { state: 'checking', message: undefined });
  modelCache.delete(k.key);
  try {
    const names = await listModels(k.key);
    const best = pickModel(names);
    if (!best) {
      health.set(k.id, { state: 'unknown', message: 'This key works, but no Gemini text model is available to it.' });
      return;
    }
    const chosen = s.model.trim();
    const message =
      isAuto(chosen) || names.includes(chosen)
        ? `Works. Will use ${isAuto(chosen) ? best : chosen}.`
        : `Works, but ${chosen} isn't available to this key. The app will use ${best} instead.`;
    health.set(k.id, { state: 'ok', message, until: undefined, model: isAuto(chosen) || !names.includes(chosen) ? best : chosen });
  } catch (e) {
    const kind = classify(e);
    if (kind === 'invalid') health.set(k.id, { state: 'invalid', message: 'Google rejected this key.' });
    else if (kind === 'limited') health.set(k.id, { state: 'limited', until: Date.now() + COOLDOWN_MS, message: 'Free limit reached. Resting for a minute.' });
    else if (kind === 'network') health.set(k.id, { state: 'unknown', message: "Couldn't reach Google. Check your connection." });
    else health.set(k.id, { state: 'unknown', message: errText(e).slice(0, 200) });
  }
}

/** Turn SDK and network errors into a sentence that says what to do. */
export function friendlyAiError(e: unknown): string {
  if (e instanceof AllKeysUnavailable) return e.message;
  switch (classify(e)) {
    case 'model':
      return 'No working Gemini model was found for your keys. In AI settings, set Model to "auto" and press Check all.';
    case 'busy':
      return 'Gemini is busy right now. Wait a few seconds and try again.';
    case 'network':
      return "Couldn't reach Gemini. Check your internet connection. Pages hosted inside claude.ai block outside AI services, so use the local app for Gemini.";
    case 'limited':
      return 'This key has hit its free limit. Wait a minute or add more keys in AI settings.';
    case 'invalid':
      return 'Google rejected the API key. Check it in AI settings.';
    default:
      return 'Gemini returned an error. See the details below.';
  }
}

/** The raw error text, for the "Details" line under an error. */
export function rawAiError(e: unknown): string {
  if (e instanceof AllKeysUnavailable) return e.detail;
  return errText(e).slice(0, 600);
}

/** What the AI sees: statistics, the schema, and a small trimmed sample. Never the whole file. */
export function buildContext(a: Analysis, data: unknown): string {
  const s = a.stats;
  const stats = `Size ${formatBytes(s.bytes)}; ${s.objects} objects, ${s.arrays} arrays, ${
    s.strings + s.numbers + s.booleans + s.nulls
  } values; max depth ${s.maxDepth}.`;
  const sample = JSON.stringify(trimSample(data), null, 1).slice(0, 6000);
  return `STATS\n${stats}\n\nSCHEMA (indented by nesting; [*] = array items)\n${schemaText(a.fields, 7000)}\n\nSAMPLE (trimmed)\n${sample}`;
}

export interface AskResult {
  jsonpath: string;
  textSearch: string;
  explanation: string;
  keyLabel: string;
  model: string;
}

export function keyName(s: AiSettings, k: ApiKey): string {
  return k.label || `Key ${s.apiKeys.findIndex((x) => x.id === k.id) + 1}`;
}

export async function askToQuery(s: AiSettings, question: string, context: string): Promise<AskResult> {
  const prompt = `You convert questions about a JSON document into a JSONPath query for the jsonpath-plus library.

Rules:
- Start paths with $. Use [*] for all array items and .. for recursive search.
- Filters look like [?(@.price > 10)], [?(@.status == 'paid')], [?(!@.email)] for a missing field, and combine with && and ||.
- Do NOT call functions or methods (no .includes, .length, match, etc.).
- If the question asks for text that appears somewhere (a word or name), leave jsonpath empty and put that text in textSearch.
- explanation: one short plain sentence telling the user what the query finds.

Reply only with JSON: {"jsonpath": string, "textSearch": string, "explanation": string}

${context}

QUESTION
${question}`;
  const { text: raw, key, model } = await generate(s, prompt, true);
  let parsed: Partial<AskResult>;
  try {
    parsed = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    throw new Error(`The AI reply wasn't valid JSON: ${raw.slice(0, 200)}`);
  }
  return {
    jsonpath: (parsed.jsonpath ?? '').trim(),
    textSearch: (parsed.textSearch ?? '').trim(),
    explanation: (parsed.explanation ?? '').trim(),
    keyLabel: keyName(s, key),
    model,
  };
}

export async function summarize(s: AiSettings, context: string): Promise<{ text: string; model: string; keyLabel: string }> {
  const prompt = `Explain the structure of this JSON document to someone seeing it for the first time.
Write plain text, no markdown headings or bold. Start with one sentence saying what the data appears to be.
Then 4-7 short lines starting with "- " covering the main parts, how they relate, optional or inconsistent fields, and anything unusual.

${context}`;
  const r = await generate(s, prompt, false);
  return { text: r.text.trim(), model: r.model, keyLabel: keyName(s, r.key) };
}

export async function explainNode(s: AiSettings, context: string, path: string, value: unknown): Promise<string> {
  const sample = JSON.stringify(trimSample(value), null, 1).slice(0, 4000);
  const prompt = `In the JSON document described below, explain the part at path ${path}.
Write plain text, no markdown headings or bold: 2-5 short sentences on what it represents, what its fields mean, and how it relates to the rest.

${context}

PART AT ${path}
${sample}`;
  return (await generate(s, prompt, false)).text.trim();
}
