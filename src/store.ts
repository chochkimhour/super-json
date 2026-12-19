import { create } from 'zustand';
import { flushSync } from 'react-dom';
import type { Analysis, AnalyzeResult, ParseError, SearchHit } from './lib/types';
import type { SearchState } from './lib/search';
import type { Direction } from './lib/layout';
import { AUTO_MODEL, RETIRED_DEFAULTS, type AiSettings } from './lib/ai';
import { newId } from './lib/keys';
import { SAMPLES } from './lib/samples';

/** Cards drawn per container before the rest are hidden (search still finds them). */
/** Below this width only one panel is docked beside the map at a time. */
export const MEDIUM_WIDTH = 1280;
export const CHILD_CAP = 100;
/** How many cards to draw on first load before collapsing deeper levels. */
const INITIAL_BUDGET = 250;
const EXPAND_BUDGET = 1500;

export type Tab = 'search' | 'structure' | 'details' | 'ai';
export type Theme = 'light' | 'dark';

export interface LayoutPrefs {
  editorOpen: boolean;
  sideOpen: boolean;
  editorWidth: number;
  sideWidth: number;
  tipsDismissed: boolean;
  /** Shaded level bands and the level header on the map. */
  levelBands: boolean;
  /** The welcome tour was offered (taken or skipped). */
  tourSeen: boolean;
  /** Last app version the user opened, to announce what's new after an update. */
  seenVersion: string;
}

const LS = {
  settings: 'json-atlas:settings',
  theme: 'json-atlas:theme',
  layout: 'json-atlas:layout',
};

function load<T extends object>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  } catch {
    /* storage unavailable: preferences last for this visit only */
  }
}

/** Saved AI settings, upgrading the older single-key format. */
function loadSettings(): AiSettings {
  const s = load<Partial<AiSettings> & { apiKey?: string }>(LS.settings, {});
  const keys = Array.isArray(s.apiKeys) ? s.apiKeys.filter((k) => k && typeof k.key === 'string') : [];
  if (!keys.length && typeof s.apiKey === 'string' && s.apiKey.trim()) keys.push({ id: newId(), label: '', key: s.apiKey.trim() });
  return {
    apiKeys: keys,
    // Older versions saved a default model that Google has since retired; switch those to auto.
    model: !s.model || RETIRED_DEFAULTS.includes(s.model) ? AUTO_MODEL : s.model,
    aiEnabled: s.aiEnabled ?? true,
    rotation: s.rotation === 'fallback' ? 'fallback' : 'spread',
  };
}

/** Breadth-first: open levels until the card budget is spent, collapse the rest. */
export function computeCollapsed(a: Analysis, budget: number, startId = a.rootId, base = new Set<string>()): Set<string> {
  const collapsed = new Set(base);
  let count = 1;
  const queue = [startId];
  for (let i = 0; i < queue.length; i++) {
    const n = a.nodes[queue[i]];
    if (!n.childIds.length) continue;
    const kids = n.childIds.slice(0, CHILD_CAP);
    if (i > 0 && count + kids.length > budget) {
      collapsed.add(n.id);
      continue;
    }
    collapsed.delete(n.id);
    count += kids.length;
    queue.push(...kids);
  }
  return collapsed;
}

function buildHitIndex(hits: SearchHit[]): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>();
  for (const h of hits) {
    let s = m.get(h.nodeId);
    if (!s) m.set(h.nodeId, (s = new Set()));
    s.add(h.rowKey ?? '*');
  }
  return m;
}

/** Keep only ids that still exist, so state survives edits to the JSON. */
function keepExisting(ids: Set<string>, a: Analysis, needsKids: boolean): Set<string> {
  const out = new Set<string>();
  for (const id of ids) {
    const n = a.nodes[id];
    if (n && (!needsKids || n.childIds.length)) out.add(id);
  }
  return out;
}

const defaultLayout: LayoutPrefs = {
  editorOpen: window.innerWidth >= 1200,
  sideOpen: true,
  editorWidth: 380,
  sideWidth: 360,
  tipsDismissed: false,
  levelBands: true,
  tourSeen: false,
  seenVersion: '',
};

export type GuideTab = 'start' | 'map' | 'search' | 'ai' | 'keys' | 'new';

interface State {
  text: string;
  /** True when the next parse result comes from a newly loaded document (not an edit). */
  freshLoad: boolean;
  status: 'parsing' | 'ready' | 'error' | 'empty';
  error: ParseError | null;
  data: unknown;
  analysis: Analysis | null;
  /** Bumped when the graph should fit itself to the screen (new document, new direction). */
  fitSeq: number;

  collapsed: Set<string>;
  pinned: Set<string>;
  selectedId: string | null;
  focus: { id: string; seq: number } | null;
  dir: Direction;

  search: SearchState;
  hits: SearchHit[];
  hitTotal: number;
  hitError: string | null;
  activeHit: number;
  hitIndex: Map<string, Set<string>>;
  wantJump: boolean;

  tab: Tab;
  layout: LayoutPrefs;
  settingsOpen: boolean;
  theme: Theme;
  settings: AiSettings;
  /** Narrow screen: the editor and side panel become slide-over drawers, one at a time. */
  compact: boolean;
  drawer: 'editor' | 'side' | null;

  setText: (text: string, source?: 'edit' | 'load') => void;
  setParsing: () => void;
  setResult: (r: AnalyzeResult) => void;
  toggleCollapse: (id: string) => void;
  expandAll: () => void;
  expandBelow: (id: string) => void;
  collapseToDepth: (depth: number) => void;
  /** Show every card from the root down to this level (root = 0), within the draw limit. Returns false if it had to stop early. */
  showToLevel: (depth: number) => boolean;
  /** The level picked with showToLevel, until the user expands or collapses something by hand. */
  levelView: number | null;
  /** Open section of the Guide dialog, or null when it is closed. */
  guide: GuideTab | null;
  openGuide: (tab?: GuideTab) => void;
  closeGuide: () => void;
  /** The step-by-step tour over the real interface. */
  tourOn: boolean;
  setTour: (on: boolean) => void;
  select: (id: string | null) => void;
  reveal: (id: string) => void;
  clearFocus: () => void;
  setDir: (d: Direction) => void;
  setSearch: (p: Partial<SearchState>) => void;
  setHits: (hits: SearchHit[], total: number, error: string | null) => void;
  gotoHit: (i: number) => void;
  setTab: (t: Tab) => void;
  setLayout: (p: Partial<LayoutPrefs>) => void;
  setCompact: (c: boolean) => void;
  /** Show or hide a panel; works in both wide and compact layouts. */
  showPanel: (p: 'editor' | 'side', open?: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  toggleTheme: () => void;
  saveSettings: (s: AiSettings) => void;
}

export const useStore = create<State>((set, get) => ({
  text: SAMPLES[0].text,
  freshLoad: true,
  status: 'parsing',
  error: null,
  data: null,
  analysis: null,
  fitSeq: 0,

  collapsed: new Set(),
  pinned: new Set(),
  selectedId: null,
  focus: null,
  dir: 'RIGHT',

  search: { query: '', scope: 'both', type: 'any', fuzzy: false },
  hits: [],
  hitTotal: 0,
  hitError: null,
  activeHit: -1,
  hitIndex: new Map(),
  wantJump: false,

  tab: 'structure',
  layout: load<LayoutPrefs>(LS.layout, defaultLayout),
  settingsOpen: false,
  theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  settings: loadSettings(),
  compact: false,
  drawer: null,
  levelView: null,
  guide: null,
  tourOn: false,
  openGuide: (tab = 'start') => set({ guide: tab, tourOn: false }),
  closeGuide: () => set({ guide: null }),
  setTour: (on) => {
    set({ tourOn: on, guide: null, ...(on ? { drawer: null } : {}) });
    if (!get().layout.tourSeen) get().setLayout({ tourSeen: true });
  },

  setText: (text, source = 'edit') => set({ text, freshLoad: source === 'load' || get().freshLoad }),
  setParsing: () => set({ status: get().analysis || get().status === 'error' ? get().status : 'parsing' }),

  setResult: (r) => {
    const st = get();
    if (!r.ok) {
      if (!st.text.trim()) {
        set({ status: 'empty', error: null, analysis: null, data: null, selectedId: null, freshLoad: true });
        return;
      }
      // Keep the last good graph on screen while the user fixes the error.
      set({ status: 'error', error: r.error });
      return;
    }
    const a = r.analysis;
    const fresh = st.freshLoad || !st.analysis;
    set({
      status: 'ready',
      error: null,
      data: r.data,
      analysis: a,
      freshLoad: false,
      // A new document starts with a readable number of cards; an edit keeps what the user opened.
      collapsed: fresh ? computeCollapsed(a, INITIAL_BUDGET) : keepExisting(st.collapsed, a, true),
      pinned: fresh ? new Set() : keepExisting(st.pinned, a, false),
      selectedId: st.selectedId !== null && a.nodes[st.selectedId] ? st.selectedId : null,
      focus: null,
      activeHit: -1,
      fitSeq: fresh ? st.fitSeq + 1 : st.fitSeq,
      ...(fresh ? { levelView: null } : {}),
    });
  },

  toggleCollapse: (id) => {
    set({ levelView: null });
    const collapsed = new Set(get().collapsed);
    if (collapsed.has(id)) collapsed.delete(id);
    else collapsed.add(id);
    set({ collapsed });
  },

  expandAll: () => {
    set({ levelView: null });
    const a = get().analysis;
    if (a) set({ collapsed: computeCollapsed(a, EXPAND_BUDGET) });
  },

  expandBelow: (id) => {
    set({ levelView: null });
    const { analysis: a, collapsed } = get();
    if (a) set({ collapsed: computeCollapsed(a, 600, id, collapsed) });
  },

  showToLevel: (depth) => {
    const a = get().analysis;
    if (!a) return true;
    const collapsed = new Set<string>();
    let count = 1;
    let complete = true;
    const queue = [a.rootId];
    for (let i = 0; i < queue.length; i++) {
      const n = a.nodes[queue[i]];
      if (!n.childIds.length) continue;
      if (n.depth >= depth) {
        collapsed.add(n.id);
        continue;
      }
      const kids = n.childIds.slice(0, CHILD_CAP);
      if (i > 0 && count + kids.length > EXPAND_BUDGET) {
        collapsed.add(n.id);
        complete = false;
        continue;
      }
      count += kids.length;
      queue.push(...kids);
    }
    set({ collapsed, pinned: new Set(), levelView: depth, fitSeq: get().fitSeq + 1 });
    return complete;
  },

  collapseToDepth: (depth) => {
    const a = get().analysis;
    if (!a) return;
    const collapsed = new Set<string>();
    for (const n of Object.values(a.nodes)) if (n.depth >= depth && n.childIds.length) collapsed.add(n.id);
    set({ collapsed, pinned: new Set() });
  },

  select: (id) => set({ selectedId: id }),

  reveal: (id) => {
    const { analysis: a, collapsed, pinned, focus } = get();
    if (!a || !a.nodes[id]) return;
    let nextCollapsed = collapsed;
    let p = a.nodes[id].parentId;
    while (p !== null) {
      if (nextCollapsed.has(p)) {
        if (nextCollapsed === collapsed) nextCollapsed = new Set(collapsed);
        nextCollapsed.delete(p);
      }
      p = a.nodes[p].parentId;
    }
    const nextPinned = pinned.has(id) ? pinned : new Set(pinned).add(id);
    set({
      collapsed: nextCollapsed,
      pinned: nextPinned,
      selectedId: id,
      focus: { id, seq: (focus?.seq ?? 0) + 1 },
    });
  },

  clearFocus: () => set({ focus: null }),
  setDir: (dir) => set({ dir, fitSeq: get().fitSeq + 1 }),

  setSearch: (p) => set({ search: { ...get().search, ...p }, wantJump: false }),

  setHits: (hits, total, error) => {
    const jump = get().wantJump;
    set({ hits, hitTotal: total, hitError: error, activeHit: -1, hitIndex: buildHitIndex(hits), wantJump: false });
    if (jump && hits.length) get().gotoHit(0);
  },

  gotoHit: (i) => {
    const { hits } = get();
    if (!hits.length) {
      // Enter pressed before results arrived: jump once they do.
      set({ wantJump: true });
      return;
    }
    const idx = ((i % hits.length) + hits.length) % hits.length;
    // On small screens the panel drawer covers the map: close it so the match is visible.
    set({ activeHit: idx, ...(get().compact ? { drawer: null } : {}) });
    get().reveal(hits[idx].nodeId);
  },

  setTab: (tab) => {
    // On wide screens, switching tabs reopens a hidden side panel. On narrow screens the
    // drawer would cover the map, so it opens only when the user asks for it.
    const { layout, compact } = get();
    if (!compact && !layout.sideOpen) get().setLayout({ sideOpen: true });
    set({ tab });
  },

  setLayout: (p) => {
    const layout = { ...get().layout, ...p };
    save(LS.layout, layout);
    set({ layout });
  },

  setCompact: (compact) => {
    set({ compact, drawer: null });
    const { layout } = get();
    if (!compact && window.innerWidth < MEDIUM_WIDTH && layout.editorOpen && layout.sideOpen) get().setLayout({ editorOpen: false });
  },

  showPanel: (p, open) => {
    const { compact, drawer, layout } = get();
    if (compact) {
      const isOpen = drawer === p;
      set({ drawer: (open ?? !isOpen) ? p : null });
      return;
    }
    const key = p === 'editor' ? 'editorOpen' : 'sideOpen';
    const next = open ?? !layout[key];
    // Between 1024 and 1279px two docked panels leave too little room for the map.
    const other = p === 'editor' ? 'sideOpen' : 'editorOpen';
    if (next && window.innerWidth < MEDIUM_WIDTH && layout[other]) get().setLayout({ [key]: true, [other]: false });
    else get().setLayout({ [key]: next });
  },

  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),

  toggleTheme: () => {
    const theme: Theme = get().theme === 'dark' ? 'light' : 'dark';
    const apply = () => {
      document.documentElement.classList.toggle('dark', theme === 'dark');
      save(LS.theme, theme);
      // flushSync so React (editor theme, icons) repaints inside the same transition snapshot
      flushSync(() => set({ theme }));
    };
    // Crossfade the whole page between themes where the browser supports it
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce && typeof document.startViewTransition === 'function') document.startViewTransition(apply);
    else apply();
  },

  saveSettings: (settings) => {
    save(LS.settings, settings);
    set({ settings });
  },
}));
