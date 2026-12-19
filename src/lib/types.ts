export type ValueType = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null';
export type Seg = string | number;

/** One key/value line inside a graph card. */
export interface Row {
  key: string;
  type: ValueType;
  /** Display text: the value for primitives, `{n}` / `[n]` for containers. */
  preview: string;
  /** For object/array values: id of the child card. */
  childId?: string;
}

/** An object or array in the data. Each one becomes a card in the graph. */
export interface TNode {
  /** JSON Pointer of this container ("" for the root). */
  id: string;
  parentId: string | null;
  key: string;
  path: Seg[];
  /** JSONPath-style display path, e.g. $.users[3].address */
  pathStr: string;
  type: 'object' | 'array';
  depth: number;
  rows: Row[];
  childIds: string[];
  /** Number of containers below this one. */
  descendants: number;
}

/** One searchable key/value. */
export interface Entry {
  nodeId: string;
  rowKey: string;
  path: string;
  key: string;
  type: ValueType;
  value: string;
  keyL: string;
  valueL: string;
}

/** A unique field pattern such as $.users[*].email, with statistics. */
export interface FieldInfo {
  pattern: string;
  key: string;
  depth: number;
  count: number;
  types: Partial<Record<ValueType, number>>;
  /** Share (0-1) of parent objects that have this key; null for array items. */
  presence: number | null;
  parentCount: number;
}

export interface Stats {
  objects: number;
  arrays: number;
  strings: number;
  numbers: number;
  booleans: number;
  nulls: number;
  maxDepth: number;
  bytes: number;
  uniqueKeys: number;
}

export interface Analysis {
  rootId: string;
  nodes: Record<string, TNode>;
  entries: Entry[];
  fields: FieldInfo[];
  fieldsTruncated: boolean;
  stats: Stats;
}

export interface ParseError {
  message: string;
  line?: number;
  column?: number;
}

export type AnalyzeResult =
  | { ok: true; data: unknown; analysis: Analysis }
  | { ok: false; error: ParseError };

export interface SearchHit {
  nodeId: string;
  /** Row inside the card, or null when the whole card matched. */
  rowKey: string | null;
  path: string;
  key: string;
  type: ValueType;
  value: string;
}
