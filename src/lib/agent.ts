import { JSONPath } from 'jsonpath-plus';
import { trimSample, typeOf } from './analyze';
import { generate, keyName, type AiSettings } from './ai';

/**
 * A small "agent" for questions about the data:
 *  1. Plan: from the schema and a trimmed sample, Gemini either answers directly or asks for
 *     up to 3 JSONPath queries.
 *  2. Look: the queries run here, on the full document, and we compute exact counts, totals and
 *     common values, so numbers in the answer come from real data rather than the model's guess.
 *  3. Answer: Gemini writes a short answer from those results.
 * If every query fails, Gemini gets one chance to fix them.
 */

export interface ChatTurn {
  role: 'user' | 'ai';
  text: string;
}

export interface QueryRun {
  jsonpath: string;
  purpose: string;
  count: number;
  error?: string;
}

export interface AgentResult {
  answer: string;
  /** JSONPath (or plain text) that shows the relevant items on the map; '' if none. */
  highlight: string;
  queries: QueryRun[];
  model: string;
  keyLabel: string;
  /** How long the whole answer took, in milliseconds. */
  ms: number;
}

export type AgentStep = 'planning' | 'searching' | 'answering';

const MAX_QUERIES = 3;
const MAX_RESULT_CHARS = 9000;

interface Plan {
  answer?: string;
  queries?: { jsonpath?: string; purpose?: string }[];
  highlight?: string;
}

const PATH_RULES = `JSONPath rules (jsonpath-plus):
- Start with $. Use [*] for all items of an array and .. for any depth.
- Filters: [?(@.price > 10)], [?(@.status == 'paid')], [?(!@.email)] for a missing field, combine with && and ||.
- Never call functions or methods (.length, .includes, match, etc.): they are not allowed. Count and sum are computed for you.
- To count or total something, select the items or the field values; the app reports the count and numeric totals.`;

function parseJson<T>(raw: string): T {
  const clean = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  try {
    return JSON.parse(clean) as T;
  } catch {
    const m = clean.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]) as T;
    throw new Error(`The AI reply wasn't valid JSON: ${raw.slice(0, 200)}`);
  }
}

function historyText(history: ChatTurn[]): string {
  if (!history.length) return '';
  const recent = history.slice(-6).map((t) => `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.text.slice(0, 600)}`);
  return `\nCONVERSATION SO FAR\n${recent.join('\n')}\n`;
}

/** Run one JSONPath on the full document and describe what it found. */
export function runQuery(data: unknown, path: string): { values: unknown[]; error?: string } {
  if (data === null || typeof data !== 'object') return { values: [], error: 'The document is not an object or array.' };
  try {
    const values = JSONPath({ path, json: data as object, eval: 'safe', wrap: true }) as unknown[];
    return { values: Array.isArray(values) ? values : [] };
  } catch (e) {
    return { values: [], error: e instanceof Error ? e.message : String(e) };
  }
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Single-pass sum/min/max; safe for arbitrarily large arrays (unlike Math.min(...arr)). */
function numStats(nums: number[]): { sum: number; min: number; max: number } {
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < nums.length; i++) {
    const n = nums[i];
    sum += n;
    if (n < min) min = n;
    if (n > max) max = n;
  }
  return { sum, min, max };
}

/** Exact facts about a result set: count, types, number totals, most common text values, a trimmed sample. */
export function describe(values: unknown[]): string {
  const lines: string[] = [`count: ${values.length}`];
  const types = new Map<string, number>();
  for (const v of values) types.set(typeOf(v), (types.get(typeOf(v)) ?? 0) + 1);
  lines.push(`types: ${[...types].map(([t, c]) => `${t} ${c}`).join(', ')}`);

  const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (nums.length) {
    const { sum, min, max } = numStats(nums);
    lines.push(
      `numbers: sum ${round(sum)}, average ${round(sum / nums.length)}, min ${min}, max ${max}`,
    );
  }
  const strs = values.filter((v): v is string => typeof v === 'string');
  if (strs.length > 1) {
    const freq = new Map<string, number>();
    for (const s of strs) freq.set(s, (freq.get(s) ?? 0) + 1);
    const top = [...freq].sort((a, b) => b[1] - a[1]).slice(0, 12);
    lines.push(`distinct text values: ${freq.size}; most common: ${top.map(([s, c]) => `"${s.slice(0, 60)}" ×${c}`).join(', ')}`);
  }
  // For objects, also total any numeric fields one level down (e.g. order.total).
  const objs = values.filter((v): v is Record<string, unknown> => typeOf(v) === 'object');
  if (objs.length > 1) {
    const fieldSums = new Map<string, number[]>();
    for (const o of objs.slice(0, 50000))
      for (const [k, v] of Object.entries(o)) if (typeof v === 'number' && Number.isFinite(v) && !/^id$|_id$|Id$|ID$/.test(k)) (fieldSums.get(k) ?? fieldSums.set(k, []).get(k)!).push(v);
    for (const [k, arr] of [...fieldSums].slice(0, 6)) {
      const { sum, min, max } = numStats(arr);
      lines.push(`field "${k}" (${arr.length} items): sum ${round(sum)}, average ${round(sum / arr.length)}, min ${min}, max ${max}`);
    }
  }
  const sample = JSON.stringify(values.slice(0, 15).map((v) => trimSample(v)));
  lines.push(`first ${Math.min(15, values.length)} results (trimmed): ${sample.slice(0, 3500)}`);
  return lines.join('\n');
}

export async function askAgent(
  s: AiSettings,
  question: string,
  opts: {
    context: string;
    data: unknown;
    history: ChatTurn[];
    focusPath?: string;
    onStep?: (step: AgentStep) => void;
    /** Receives the final answer as it streams in. */
    onAnswer?: (text: string) => void;
    /** Cancels in-flight Gemini calls when the user clicks Stop. */
    signal?: AbortSignal;
  },
): Promise<AgentResult> {
  const { context, data, history, focusPath, onStep, onAnswer, signal } = opts;
  const t0 = performance.now();
  const ms = () => Math.round(performance.now() - t0);
  const focus = focusPath ? `\nThe user currently has this part selected on the map: ${focusPath}\n` : '';

  const planPrompt = (extra = '') => `You help people understand a JSON document shown as a map in an app.
You only see its statistics, schema and a trimmed sample below, not the full data. The app can run JSONPath queries on the full data for you.

Decide how to answer the user's latest question:
- If it can be answered from the schema, statistics and sample alone (what the data is about, which fields exist, how it is structured, what a field means), give the answer directly and use no queries.
- If it needs real values (counts, totals, lists, finding items, comparisons, "which/who/how many"), do not guess: ask for up to ${MAX_QUERIES} JSONPath queries that fetch what you need.
- "highlight": a JSONPath that best shows the relevant items on the map, or "" if nothing specific.

${PATH_RULES}

Reply only with JSON: {"answer": string, "queries": [{"jsonpath": string, "purpose": string}], "highlight": string}
When you ask for queries, leave "answer" empty.
${extra}
${context}
${focus}${historyText(history)}
USER QUESTION
${question}`;

  onStep?.('planning');
  let gen = await generate(s, planPrompt(), true, undefined, signal);
  let plan = parseJson<Plan>(gen.text);
  let queries = (plan.queries ?? []).filter((q) => q.jsonpath?.trim()).slice(0, MAX_QUERIES);

  // Answered from the structure alone.
  if (!queries.length) {
    return {
      answer: (plan.answer ?? '').trim() || "I couldn't work that out from this data. Try asking about a specific field.",
      highlight: (plan.highlight ?? '').trim(),
      queries: [],
      model: gen.model,
      keyLabel: keyName(s, gen.key),
      ms: ms(),
    };
  }

  signal?.throwIfAborted();
  onStep?.('searching');
  let runs = queries.map((q) => ({ q, r: runQuery(data, q.jsonpath!.trim()) }));

  // One repair round if every query failed to run.
  if (runs.every((x) => x.r.error)) {
    signal?.throwIfAborted();
    const errors = runs.map((x) => `${x.q.jsonpath}: ${x.r.error}`).join('\n');
    onStep?.('planning');
    gen = await generate(s, planPrompt(`\nYOUR PREVIOUS QUERIES FAILED. Fix them:\n${errors}\n`), true, undefined, signal);
    plan = parseJson<Plan>(gen.text);
    queries = (plan.queries ?? []).filter((q) => q.jsonpath?.trim()).slice(0, MAX_QUERIES);
    if (!queries.length) {
      return {
        answer: (plan.answer ?? '').trim() || "I couldn't build a working search for that question.",
        highlight: (plan.highlight ?? '').trim(),
        queries: [],
        model: gen.model,
        keyLabel: keyName(s, gen.key),
        ms: ms(),
      };
    }
    signal?.throwIfAborted();
    onStep?.('searching');
    runs = queries.map((q) => ({ q, r: runQuery(data, q.jsonpath!.trim()) }));
  }

  let results = runs
    .map(
      (x, i) =>
        `QUERY ${i + 1}: ${x.q.jsonpath} (${x.q.purpose ?? ''})\n${x.r.error ? `error: ${x.r.error}` : describe(x.r.values)}`,
    )
    .join('\n\n');
  if (results.length > MAX_RESULT_CHARS) results = `${results.slice(0, MAX_RESULT_CHARS)}\n…(cut)`;

  signal?.throwIfAborted();
  onStep?.('answering');
  const answerPrompt = `You help people understand a JSON document. Answer the user's question using the query results below, which were computed on the FULL document.
- Use the given counts, sums, averages, min and max exactly; do not recalculate or estimate.
- Be short and plain: one or two sentences, then "- " bullet lines if a list helps. Use **bold** for key numbers or names.
- If results are empty or an error, say what was not found and suggest a better question.
- Do not mention JSONPath or queries unless the user asked about them.

SCHEMA AND STATS (short)
${context.slice(0, 2500)}
${focus}${historyText(history)}
QUERY RESULTS
${results}

USER QUESTION
${question}`;
  const final = await generate(s, answerPrompt, false, onAnswer, signal);

  return {
    answer: final.text.trim(),
    highlight: (plan.highlight ?? '').trim() || (queries[0].jsonpath ?? '').trim(),
    queries: runs.map((x) => ({
      jsonpath: x.q.jsonpath!.trim(),
      purpose: x.q.purpose ?? '',
      count: x.r.values.length,
      error: x.r.error,
    })),
    model: final.model,
    keyLabel: keyName(s, final.key),
    ms: ms(),
  };
}
