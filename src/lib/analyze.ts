import type {
  Analysis,
  AnalyzeResult,
  Entry,
  FieldInfo,
  ParseError,
  Seg,
  Stats,
  TNode,
  ValueType,
} from './types';

const IDENT = /^[A-Za-z_$][\w$]*$/;
const MAX_FIELDS = 5000;
const MAX_VALUE_CHARS = 500;

export function typeOf(v: unknown): ValueType {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  const t = typeof v;
  if (t === 'object') return 'object';
  if (t === 'string' || t === 'number' || t === 'boolean') return t;
  return 'null';
}

export function isContainer(t: ValueType): t is 'object' | 'array' {
  return t === 'object' || t === 'array';
}

/** One path step in JSONPath notation: .name, ['odd key'] or [3]. */
export function seg(k: Seg): string {
  if (typeof k === 'number') return `[${k}]`;
  if (IDENT.test(k)) return `.${k}`;
  return `['${k.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}']`;
}

export function pathToString(path: Seg[]): string {
  return '$' + path.map(seg).join('');
}

/** RFC 6901 JSON Pointer; matches what jsonpath-plus reports. */
export function pointerOf(path: Seg[]): string {
  return path.map((p) => '/' + String(p).replace(/~/g, '~0').replace(/\//g, '~1')).join('');
}

export function decodePointerSeg(s: string): string {
  return s.replace(/~1/g, '/').replace(/~0/g, '~');
}

export function getAt(data: unknown, path: Seg[]): unknown {
  let cur: unknown = data;
  for (const p of path) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[p as string];
  }
  return cur;
}

/** Turn a JSON.parse error into a message with line and column. */
export function locateError(text: string, e: unknown): ParseError {
  const raw = e instanceof Error ? e.message : String(e);
  let line: number | undefined;
  let column: number | undefined;
  let m = raw.match(/line (\d+) column (\d+)/i);
  if (m) {
    line = Number(m[1]);
    column = Number(m[2]);
  } else if ((m = raw.match(/position (\d+)/i))) {
    const pos = Number(m[1]);
    const before = text.slice(0, pos);
    line = before.split('\n').length;
    column = pos - before.lastIndexOf('\n');
  }
  const message = raw
    .replace(/^JSON\.parse:\s*/i, '')
    .replace(/\s*\(line \d+ column \d+\)/i, '')
    .replace(/\s*in JSON at position \d+/i, '');
  return { message, line, column };
}

export function parseAndAnalyze(text: string): AnalyzeResult {
  if (!text.trim()) {
    return { ok: false, error: { message: 'Paste JSON, upload a file, or load a sample to begin.' } };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: locateError(text, e) };
  }
  return { ok: true, data, analysis: analyze(data, new Blob([text]).size) };
}

interface FieldAcc {
  pattern: string;
  key: string;
  depth: number;
  count: number;
  types: Partial<Record<ValueType, number>>;
  parentPattern: string;
  parentIsArray: boolean;
  order: number;
}

export function analyze(input: unknown, bytes: number): Analysis {
  const nodes: Record<string, TNode> = {};
  const entries: Entry[] = [];
  const fieldMap = new Map<string, FieldAcc>();
  const objectCount = new Map<string, number>();
  const keys = new Set<string>();
  const stats: Stats = {
    objects: 0,
    arrays: 0,
    strings: 0,
    numbers: 0,
    booleans: 0,
    nulls: 0,
    maxDepth: 0,
    bytes,
    uniqueKeys: 0,
  };
  let order = 0;
  let fieldsTruncated = false;

  const rootType = typeOf(input);
  // A bare primitive (e.g. `42`) is shown as a one-row card.
  const root = isContainer(rootType) ? (input as object) : { value: input };

  const walk = (
    value: object,
    path: Seg[],
    key: string,
    parentId: string | null,
    depth: number,
    pattern: string,
  ): TNode => {
    const isArr = Array.isArray(value);
    const node: TNode = {
      id: pointerOf(path),
      parentId,
      key,
      path,
      pathStr: pathToString(path),
      type: isArr ? 'array' : 'object',
      depth,
      rows: [],
      childIds: [],
      descendants: 0,
    };
    nodes[node.id] = node;
    if (isArr) stats.arrays++;
    else {
      stats.objects++;
      objectCount.set(pattern, (objectCount.get(pattern) ?? 0) + 1);
    }
    if (depth > stats.maxDepth) stats.maxDepth = depth;

    const items: [Seg, unknown][] = isArr
      ? (value as unknown[]).map((v, i) => [i, v])
      : Object.entries(value);

    for (const [k, v] of items) {
      const t = typeOf(v);
      const childPath = [...path, k];
      const childPattern = typeof k === 'number' ? `${pattern}[*]` : pattern + seg(k);
      const rowKey = String(k);
      if (typeof k === 'string') keys.add(k);

      let f = fieldMap.get(childPattern);
      if (!f) {
        if (fieldMap.size < MAX_FIELDS) {
          f = {
            pattern: childPattern,
            key: typeof k === 'number' ? '[*]' : k,
            depth: depth + 1,
            count: 0,
            types: {},
            parentPattern: pattern,
            parentIsArray: isArr,
            order: order++,
          };
          fieldMap.set(childPattern, f);
        } else fieldsTruncated = true;
      }
      if (f) {
        f.count++;
        f.types[t] = (f.types[t] ?? 0) + 1;
      }

      let preview: string;
      let childId: string | undefined;
      if (isContainer(t)) {
        const child = walk(v as object, childPath, rowKey, node.id, depth + 1, childPattern);
        childId = child.id;
        node.childIds.push(child.id);
        node.descendants += 1 + child.descendants;
        preview = t === 'array' ? `[${child.rows.length}]` : `{${child.rows.length}}`;
      } else {
        if (t === 'string') stats.strings++;
        else if (t === 'number') stats.numbers++;
        else if (t === 'boolean') stats.booleans++;
        else stats.nulls++;
        if (depth + 1 > stats.maxDepth) stats.maxDepth = depth + 1;
        const s = t === 'string' ? (v as string) : String(v);
        preview = s.length > MAX_VALUE_CHARS ? s.slice(0, MAX_VALUE_CHARS) + '…' : s;
      }

      node.rows.push({ key: rowKey, type: t, preview, childId });
      const value = isContainer(t) ? '' : preview;
      entries.push({
        nodeId: node.id,
        rowKey,
        path: pathToString(childPath),
        key: rowKey,
        type: t,
        value,
        keyL: rowKey.toLowerCase(),
        valueL: value.toLowerCase(),
      });
    }
    return node;
  };

  const rootNode = walk(root, [], 'root', null, 0, '$');
  stats.uniqueKeys = keys.size;

  // Sort fields as a tree: children right after their parent, siblings by first appearance.
  const chainCache = new Map<string, number[]>();
  const chain = (pattern: string): number[] => {
    const hit = chainCache.get(pattern);
    if (hit) return hit;
    const f = fieldMap.get(pattern);
    const result = f ? [...chain(f.parentPattern), f.order] : [];
    chainCache.set(pattern, result);
    return result;
  };
  const cmp = (a: number[], b: number[]) => {
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
    return a.length - b.length;
  };
  const fields: FieldInfo[] = [...fieldMap.values()]
    .sort((a, b) => cmp(chain(a.pattern), chain(b.pattern)))
    .map((f) => {
      const parentCount = f.parentIsArray ? 0 : (objectCount.get(f.parentPattern) ?? f.count);
      return {
        pattern: f.pattern,
        key: f.key,
        depth: f.depth,
        count: f.count,
        types: f.types,
        presence: f.parentIsArray ? null : parentCount ? f.count / parentCount : 1,
        parentCount,
      };
    });

  return { rootId: rootNode.id, nodes, entries, fields, fieldsTruncated, stats };
}

export function typeList(types: Partial<Record<ValueType, number>>): ValueType[] {
  return (Object.keys(types) as ValueType[]).sort((a, b) => (types[b] ?? 0) - (types[a] ?? 0));
}

/** Compact, indented schema text. Used for "Copy schema" and as AI context. */
export function schemaText(fields: FieldInfo[], maxChars = Infinity): string {
  const lines: string[] = [];
  let size = 0;
  for (const f of fields) {
    const indent = '  '.repeat(Math.max(0, f.depth - 1));
    const types = typeList(f.types).join(' | ');
    let note = '';
    if (f.presence !== null && f.presence < 1) note = `  (optional, in ${f.count} of ${f.parentCount})`;
    const line = `${indent}${f.key}: ${types}${note}`;
    size += line.length + 1;
    if (size > maxChars) {
      lines.push(`${indent}… (${fields.length - lines.length} more fields)`);
      break;
    }
    lines.push(line);
  }
  return lines.join('\n');
}

/** A small copy of the data for AI prompts: few array items, short strings. */
export function trimSample(v: unknown, depth = 0): unknown {
  if (depth > 6) return '…';
  if (Array.isArray(v)) {
    const out: unknown[] = v.slice(0, 3).map((x) => trimSample(x, depth + 1));
    if (v.length > 3) out.push(`… ${v.length - 3} more items`);
    return out;
  }
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    const es = Object.entries(v);
    for (const [k, x] of es.slice(0, 30)) out[k] = trimSample(x, depth + 1);
    if (es.length > 30) out['…'] = `${es.length - 30} more keys`;
    return out;
  }
  if (typeof v === 'string' && v.length > 100) return v.slice(0, 100) + '…';
  return v;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
