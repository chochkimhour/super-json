import Fuse from 'fuse.js';
import { JSONPath } from 'jsonpath-plus';
import { decodePointerSeg, typeOf } from './analyze';
import type { Analysis, Entry, SearchHit, ValueType } from './types';

export type SearchScope = 'both' | 'keys' | 'values';

export interface SearchState {
  query: string;
  scope: SearchScope;
  type: ValueType | 'any';
  fuzzy: boolean;
}

/** One search box for everything: queries like `$.a`, `$..x` or `$[0]` run as JSONPath, the rest as text. */
export function isPathQuery(q: string): boolean {
  return /^\$(\.|\[|$)/.test(q.trim());
}

export function runSearch(data: unknown, a: Analysis, s: SearchState): SearchOutcome {
  return isPathQuery(s.query) ? pathSearch(data, a, s.query) : textSearch(a, s);
}

export interface SearchOutcome {
  hits: SearchHit[];
  total: number;
  error: string | null;
}

export const MAX_HITS = 1000;
const MAX_FUZZY_ENTRIES = 150_000;

const toHit = (e: Entry): SearchHit => ({
  nodeId: e.nodeId,
  rowKey: e.rowKey,
  path: e.path,
  key: e.key,
  type: e.type,
  value: e.value,
});

const fuseCache = new WeakMap<Analysis, Map<SearchScope, Fuse<Entry>>>();

function getFuse(a: Analysis, scope: SearchScope): Fuse<Entry> {
  let byScope = fuseCache.get(a);
  if (!byScope) fuseCache.set(a, (byScope = new Map()));
  let fuse = byScope.get(scope);
  if (!fuse) {
    const keys = scope === 'keys' ? ['key'] : scope === 'values' ? ['value'] : ['key', 'value'];
    fuse = new Fuse(a.entries, { keys, threshold: 0.34, ignoreLocation: true, minMatchCharLength: 2 });
    byScope.set(scope, fuse);
  }
  return fuse;
}

export function textSearch(a: Analysis, s: SearchState): SearchOutcome {
  const q = s.query.trim().toLowerCase();
  if (!q) return { hits: [], total: 0, error: null };
  const typeOk = (e: Entry) => s.type === 'any' || e.type === s.type;

  if (s.fuzzy) {
    if (a.entries.length > MAX_FUZZY_ENTRIES) {
      return { hits: [], total: 0, error: 'This file is too large for fuzzy search. Turn off "Typo tolerant" to search it.' };
    }
    const found = getFuse(a, s.scope)
      .search(q, { limit: MAX_HITS * 2 })
      .map((r) => r.item)
      .filter(typeOk);
    return { hits: found.slice(0, MAX_HITS).map(toHit), total: found.length, error: null };
  }

  const hits: SearchHit[] = [];
  let total = 0;
  for (const e of a.entries) {
    if (!typeOk(e)) continue;
    const match =
      (s.scope !== 'values' && e.keyL.includes(q)) || (s.scope !== 'keys' && e.valueL.includes(q));
    if (!match) continue;
    total++;
    if (hits.length < MAX_HITS) hits.push(toHit(e));
  }
  return { hits, total, error: null };
}

interface JPResult {
  pointer: string;
  value: unknown;
  parentProperty: string | number | null;
}

/** Run a JSONPath query and map each match to a card (and row) in the graph. */
export function pathSearch(data: unknown, a: Analysis, expr: string): SearchOutcome {
  const path = expr.trim();
  if (!path) return { hits: [], total: 0, error: null };
  if (data === null || typeof data !== 'object') {
    return { hits: [], total: 0, error: 'Path search needs an object or array at the top level.' };
  }
  let results: JPResult[];
  try {
    results = JSONPath({ path, json: data as object, resultType: 'all', eval: 'safe', wrap: true }) as JPResult[];
  } catch (e) {
    return { hits: [], total: 0, error: `This path couldn't be read: ${e instanceof Error ? e.message : String(e)}` };
  }
  const hits: SearchHit[] = [];
  for (const r of results) {
    if (hits.length >= MAX_HITS) break;
    const t = typeOf(r.value);
    const key = r.parentProperty === null || r.parentProperty === undefined ? 'root' : String(r.parentProperty);
    const node = a.nodes[r.pointer];
    if (node) {
      hits.push({
        nodeId: node.id,
        rowKey: null,
        path: node.pathStr,
        key,
        type: t,
        value: node.type === 'array' ? `[${node.rows.length}]` : `{${node.rows.length}}`,
      });
      continue;
    }
    const cut = r.pointer.lastIndexOf('/');
    const parent = a.nodes[r.pointer.slice(0, cut)];
    if (!parent) continue;
    const rowKey = decodePointerSeg(r.pointer.slice(cut + 1));
    const row = parent.rows.find((x) => x.key === rowKey);
    hits.push({
      nodeId: parent.id,
      rowKey,
      path: parent.pathStr + pathSuffix(parent.type, rowKey),
      key: rowKey,
      type: t,
      value: row?.preview ?? String(r.value),
    });
  }
  return { hits, total: results.length, error: null };
}

function pathSuffix(parentType: 'object' | 'array', key: string): string {
  if (parentType === 'array') return `[${key}]`;
  return /^[A-Za-z_$][\w$]*$/.test(key) ? `.${key}` : `['${key.replace(/'/g, "\\'")}']`;
}
