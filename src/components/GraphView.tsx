import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  useViewport,
  ViewportPortal,
  type Edge,
  type NodeTypes,
} from '@xyflow/react';
import {
  ArrowDownFromLine,
  ArrowRightFromLine,
  ChevronRight,
  Columns3,
  Layers,
  Loader2,
  Maximize,
  RotateCcw,
  Rows3,
  X,
} from 'lucide-react';
import { toast } from '../lib/toast';
import { CHILD_CAP, useStore } from '../store';
import { layoutGraph } from '../lib/layout';
import type { Analysis } from '../lib/types';
import { CARD_W, JsonNodeCard, TARGET_Y, cardHeight, sourceAnchor, type CardNode } from './JsonNodeCard';
import { EmptyState } from './EmptyState';

const nodeTypes = { card: JsonNodeCard } as NodeTypes;
const WARN_CARDS = 1500;
const MIN_READABLE_ZOOM = 0.45;
const ANIMATE_MAX_CARDS = 450;
const ANIMATE_MS = 280;

type XY = { x: number; y: number };

interface Link {
  id: string;
  source: string;
  target: string;
  sourceHandle: string;
  /** Height of the source handle inside the parent card (RIGHT layout). */
  sourceY: number;
  kind: string;
}

interface VisibleCard {
  id: string;
  h: number;
  data: CardNode['data'];
}

/** Walk the tree, skipping collapsed branches, and decide which cards to draw. */
function buildVisible(a: Analysis, collapsed: Set<string>, pinned: Set<string>, dir: 'RIGHT' | 'DOWN') {
  // Cards the user jumped to stay drawn even past the per-container cap.
  const keep = new Set<string>();
  for (const id of pinned) {
    let cur: string | null = id;
    while (cur !== null && a.nodes[cur] && !keep.has(cur)) {
      keep.add(cur);
      cur = a.nodes[cur].parentId;
    }
  }
  const cards: VisibleCard[] = [];
  const links: Link[] = [];
  const stack = [a.rootId];
  while (stack.length) {
    const id = stack.pop()!;
    const n = a.nodes[id];
    const isCollapsed = collapsed.has(id);
    let kids: string[] = [];
    if (!isCollapsed) {
      kids = n.childIds.slice(0, CHILD_CAP);
      if (n.childIds.length > CHILD_CAP) {
        for (const c of n.childIds.slice(CHILD_CAP)) if (keep.has(c)) kids.push(c);
      }
    }
    const hidden = isCollapsed ? 0 : n.childIds.length - kids.length;
    cards.push({ id, h: cardHeight(n, hidden), data: { node: n, hidden, collapsed: isCollapsed, dir } });
    if (kids.length) {
      const rowOf = new Map<string, number>();
      n.rows.forEach((r, i) => r.childId !== undefined && rowOf.set(r.childId, i));
      // Links in row order (so the layout keeps children in the same order as the rows).
      for (const kid of kids) {
        const anchor = sourceAnchor(n, rowOf.get(kid) ?? -1);
        links.push({
          id: `${id}->${kid}`,
          source: id,
          target: kid,
          sourceHandle: dir === 'RIGHT' ? anchor.handle : 'down',
          sourceY: anchor.y,
          kind: a.nodes[kid].type,
        });
      }
      for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
    }
  }
  return { cards, links };
}

/** One level of the tree as a band along the layout direction (x for left-to-right, y for top-to-bottom). */
interface Band {
  depth: number;
  a: number;
  b: number;
  shown: number;
  total: number;
}

interface Levels {
  bands: Band[];
  /** Extent across the layout direction, shared by all bands. */
  c0: number;
  c1: number;
}

const BAND_GAP = 6;
const MAX_LEVEL_BUTTONS = 6;

/** Group drawn cards by depth. Returns null when levels overlap (the compact tree layout for huge maps). */
function computeLevels(a: Analysis, pos: Map<string, XY & { h: number }>, dir: 'RIGHT' | 'DOWN', totals: Map<number, number>): Levels | null {
  const per = new Map<number, { lo: number; hi: number; n: number }>();
  let c0 = Infinity;
  let c1 = -Infinity;
  for (const [id, p] of pos) {
    const d = a.nodes[id]?.depth;
    if (d === undefined) continue;
    const lo = dir === 'RIGHT' ? p.x : p.y;
    const hi = dir === 'RIGHT' ? p.x + CARD_W : p.y + p.h;
    c0 = Math.min(c0, dir === 'RIGHT' ? p.y : p.x);
    c1 = Math.max(c1, dir === 'RIGHT' ? p.y + p.h : p.x + CARD_W);
    const e = per.get(d);
    if (e) {
      e.lo = Math.min(e.lo, lo);
      e.hi = Math.max(e.hi, hi);
      e.n++;
    } else per.set(d, { lo, hi, n: 1 });
  }
  const depths = [...per.keys()].sort((x, y) => x - y);
  if (!depths.length) return null;
  for (let i = 1; i < depths.length; i++) if (per.get(depths[i - 1])!.hi > per.get(depths[i])!.lo + 1) return null;
  const bands = depths.map((d, i) => {
    const e = per.get(d)!;
    const prev = i > 0 ? per.get(depths[i - 1])! : null;
    const next = i < depths.length - 1 ? per.get(depths[i + 1])! : null;
    return {
      depth: d,
      a: prev ? (prev.hi + e.lo) / 2 : e.lo - 40,
      b: next ? (e.hi + next.lo) / 2 : e.hi + 40,
      shown: e.n,
      total: totals.get(d) ?? e.n,
    };
  });
  return { bands, c0: c0 - 56, c1: c1 + 40 };
}

const levelName = (d: number) => (d === 0 ? 'Root' : `Level ${d}`);

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function Graph() {
  const analysis = useStore((s) => s.analysis);
  const collapsed = useStore((s) => s.collapsed);
  const pinned = useStore((s) => s.pinned);
  const dir = useStore((s) => s.dir);
  const focus = useStore((s) => s.focus);
  const fitSeq = useStore((s) => s.fitSeq);
  const selectedId = useStore((s) => s.selectedId);
  const status = useStore((s) => s.status);
  const levelView = useStore((s) => s.levelView);
  const showBands = useStore((s) => s.layout.levelBands);
  const { select, setTab, clearFocus, expandAll, showToLevel, setDir, toggleCollapse, setLayout } = useStore.getState();
  const [hoverDepth, setHoverDepth] = useState<number | null>(null);

  const [nodes, setNodes, onNodesChange] = useNodesState<CardNode>([]);
  const [baseEdges, setBaseEdges] = useState<Edge[]>([]);
  const [busy, setBusy] = useState(false);
  const [moved, setMoved] = useState(false);
  const [layoutSeq, setLayoutSeq] = useState(0);
  const [cardCount, setCardCount] = useState(0);
  const positions = useRef(new Map<string, XY & { h: number }>());
  const pending = useRef(false);
  const fittedSeq = useRef(-1);
  const anim = useRef(0);
  const userMoves = useRef(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const rf = useReactFlow<CardNode>();

  // Fit the whole graph if cards stay readable; otherwise start at the root at a readable zoom.
  const initialView = useCallback(
    async (rootId: string) => {
      // If the user jumps somewhere before this runs, their jump wins.
      const moves = userMoves.current;
      await rf.fitView({ padding: 0.12, maxZoom: 1 });
      if (moves !== userMoves.current || rf.getZoom() >= MIN_READABLE_ZOOM) return;
      const p = positions.current.get(rootId);
      const el = wrapRef.current;
      if (!p || !el) return;
      const zoom = 0.8;
      const { width, height } = el.getBoundingClientRect();
      const dirNow = useStore.getState().dir;
      rf.setViewport(
        dirNow === 'RIGHT'
          ? { x: 40 - p.x * zoom, y: height / 2 - (p.y + p.h / 2) * zoom, zoom }
          : { x: width / 2 - (p.x + CARD_W / 2) * zoom, y: 70 - p.y * zoom, zoom },
      );
    },
    [rf],
  );

  useEffect(() => {
    if (!analysis) return;
    let cancelled = false;
    pending.current = true;
    const slow = window.setTimeout(() => setBusy(true), 150);
    const { cards, links } = buildVisible(analysis, collapsed, pinned, dir);

    layoutGraph(
      cards.map((c) => ({ id: c.id, width: CARD_W, height: c.h })),
      links.map((l) => ({ id: l.id, source: l.source, target: l.target, sourcePort: l.sourceHandle, sourceY: l.sourceY })),
      dir,
      TARGET_Y,
    )
      .then((target) => {
        if (cancelled) return;
        positions.current = new Map(cards.map((c) => [c.id, { ...(target.get(c.id) ?? { x: 0, y: 0 }), h: c.h }]));
        const fit = fittedSeq.current !== fitSeq;

        // Where each card is on screen right now; new cards grow out of their nearest visible ancestor.
        const shown = new Map(rf.getNodes().map((n) => [n.id, n.position]));
        const startOf = (id: string): XY | undefined => {
          let cur: string | null = id;
          while (cur !== null) {
            const p = shown.get(cur);
            if (p) return p;
            cur = analysis.nodes[cur]?.parentId ?? null;
          }
          return undefined;
        };
        const animate = !fit && shown.size > 0 && cards.length <= ANIMATE_MAX_CARDS && !reducedMotion();
        const make = (pos: (id: string) => XY): CardNode[] =>
          cards.map((c) => ({
            id: c.id,
            type: 'card',
            position: pos(c.id),
            data: c.data,
            width: CARD_W,
            height: c.h,
          }));
        const final = (id: string) => target.get(id) ?? { x: 0, y: 0 };

        cancelAnimationFrame(anim.current);
        if (animate) {
          const from = new Map(cards.map((c) => [c.id, startOf(c.id) ?? final(c.id)]));
          const t0 = performance.now();
          const step = (now: number) => {
            const k = easeOut(Math.min(1, (now - t0) / ANIMATE_MS));
            setNodes(
              make((id) => {
                const a = from.get(id)!;
                const b = final(id);
                return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
              }),
            );
            if (k < 1) anim.current = requestAnimationFrame(step);
          };
          anim.current = requestAnimationFrame(step);
        } else {
          setNodes(make(final));
        }

        setBaseEdges(
          links.map((l) => ({
            id: l.id,
            source: l.source,
            target: l.target,
            sourceHandle: l.sourceHandle,
            type: 'smoothstep',
            pathOptions: { borderRadius: 12, stepPosition: dir === 'RIGHT' ? 0.4 : 0.5 },
            className: `e-${l.kind}`,
          })),
        );
        setCardCount(cards.length);
        setMoved(false);
        pending.current = false;
        window.clearTimeout(slow);
        setBusy(false);
        if (fit) {
          fittedSeq.current = fitSeq;
          const moves = userMoves.current;
          requestAnimationFrame(() => {
            if (moves === userMoves.current) initialView(analysis.rootId);
          });
        }
        setLayoutSeq((n) => n + 1);
      })
      .catch((err) => {
        console.error('Layout failed', err);
        pending.current = false;
        window.clearTimeout(slow);
        setBusy(false);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(slow);
    };
  }, [analysis, collapsed, pinned, dir, fitSeq, rf, setNodes, initialView]);

  useEffect(() => () => cancelAnimationFrame(anim.current), []);

  /** Smoothly glide any manually dragged cards back to their clean ELK positions. */
  const resetPositions = useCallback(() => {
    const cur = rf.getNodes();
    if (!cur.length) return;
    const from = new Map<string, XY>();
    const to = new Map<string, XY>();
    let anyChanged = false;
    for (const n of cur) {
      const target = positions.current.get(n.id);
      if (!target) continue;
      from.set(n.id, n.position);
      to.set(n.id, { x: target.x, y: target.y });
      if (Math.abs(n.position.x - target.x) > 0.5 || Math.abs(n.position.y - target.y) > 0.5) {
        anyChanged = true;
      }
    }
    setMoved(false);
    if (!anyChanged) return;
    cancelAnimationFrame(anim.current);
    const animate = cur.length <= ANIMATE_MAX_CARDS && !reducedMotion();
    if (!animate) {
      setNodes((ns) => ns.map((n) => (to.has(n.id) ? { ...n, position: to.get(n.id)! } : n)));
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const k = easeOut(Math.min(1, (now - t0) / ANIMATE_MS));
      setNodes((ns) =>
        ns.map((n) => {
          const a = from.get(n.id);
          const b = to.get(n.id);
          if (!a || !b) return n;
          return { ...n, position: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k } };
        }),
      );
      if (k < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, [rf, setNodes]);

  // Center on a card after search or a click in a panel, once its position is known.
  useEffect(() => {
    if (!focus || pending.current) return;
    const p = positions.current.get(focus.id);
    if (!p) return;
    userMoves.current++;
    rf.setCenter(p.x + CARD_W / 2, p.y + p.h / 2, {
      zoom: Math.max(rf.getZoom(), 0.85),
      duration: reducedMotion() ? 0 : 450,
    });
    clearFocus();
  }, [focus, layoutSeq, rf, clearFocus]);

  // Graph shortcuts: F fits the view, R resets dragged card positions, Esc clears the selection.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (t instanceof Element && t.closest('input, textarea, select, .cm-editor, [contenteditable="true"], [role="dialog"]')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        rf.fitView({ padding: 0.12, maxZoom: 1, duration: 300 });
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        resetPositions();
      } else if (e.key === 'Escape') {
        select(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rf, select, resetPositions]);

  // Cards per level in the whole document, and the deepest level that has cards.
  const { totals, deepest } = useMemo(() => {
    const t = new Map<number, number>();
    let max = 0;
    if (analysis)
      for (const n of Object.values(analysis.nodes)) {
        t.set(n.depth, (t.get(n.depth) ?? 0) + 1);
        max = Math.max(max, n.depth);
      }
    return { totals: t, deepest: max };
  }, [analysis]);

  // Level bands follow the latest layout.
  const levels = useMemo(
    () => (analysis && showBands ? computeLevels(analysis, positions.current, dir, totals) : null),
    [layoutSeq, analysis, dir, totals, showBands],
  );

  const pickLevel = useCallback(
    (d: number) => {
      if (!showToLevel(d))
        toast({
          tone: 'warn',
          title: 'Showing as much as fits',
          body: 'This level has too many cards to draw at once (limit 1,500). Open branches one by one or use search.',
        });
    },
    [showToLevel],
  );

  // Highlight the branch from the root to the selected card.
  const edges = useMemo(() => {
    if (!selectedId || !analysis?.nodes[selectedId]) return baseEdges;
    const onPath = new Set<string>();
    let cur: string | null = selectedId;
    while (cur !== null) {
      onPath.add(cur);
      cur = analysis.nodes[cur]?.parentId ?? null;
    }
    return baseEdges.map((e) => (onPath.has(e.target) ? { ...e, className: `${e.className ?? ''} is-path`, zIndex: 1 } : e));
  }, [baseEdges, selectedId, analysis]);

  if (!analysis) {
    return status === 'parsing' ? (
      <div className="flex h-full items-center justify-center text-muted">
        <Loader2 className="animate-spin" size={18} />
      </div>
    ) : (
      <EmptyState />
    );
  }

  return (
    <div ref={wrapRef} data-tour="map" className={`h-full w-full ${levels ? (dir === 'RIGHT' ? 'ruler-top' : 'ruler-left') : ''}`}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeClick={(_, n) => {
          select(n.id);
          setTab('details');
        }}
        onNodeDoubleClick={(_, n) => {
          if ((n as CardNode).data.node.childIds.length) toggleCollapse(n.id);
        }}
        onNodeDragStop={(_, n) => {
          const p = positions.current.get(n.id);
          if (p && (Math.abs(n.position.x - p.x) > 1 || Math.abs(n.position.y - p.y) > 1)) {
            setMoved(true);
          }
        }}
        onPaneClick={() => select(null)}
        zoomOnDoubleClick={false}
        nodesConnectable={false}
        edgesFocusable={false}
        minZoom={0.05}
        maxZoom={2}
        onlyRenderVisibleElements={cardCount > 150}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="var(--grid)" />
        {levels && (
          <>
            <ViewportPortal>
              {levels.bands.map((b, i) => {
                const len = Math.max(0, b.b - b.a - BAND_GAP * 2);
                const style =
                  dir === 'RIGHT'
                    ? { left: b.a + BAND_GAP, width: len, top: levels.c0, height: levels.c1 - levels.c0 }
                    : { top: b.a + BAND_GAP, height: len, left: levels.c0, width: levels.c1 - levels.c0 };
                return (
                  <div
                    key={b.depth}
                    className={`lv-band ${i % 2 ? 'odd' : ''} ${hoverDepth === b.depth ? 'is-hover' : ''}`}
                    style={style}
                    aria-hidden="true"
                  />
                );
              })}
            </ViewportPortal>
            <LevelRuler levels={levels} dir={dir} hover={hoverDepth} onHover={setHoverDepth} onPick={pickLevel} />
          </>
        )}
        <Controls showInteractive={false} position="bottom-left" />
        <MiniMap
          pannable
          zoomable
          position="bottom-right"
          nodeColor={(n) => `var(--t-${(n as CardNode).data.node.type})`}
          nodeStrokeWidth={0}
          maskColor="var(--minimap-mask)"
          style={{ width: 160, height: 110 }}
        />
        <Panel position="top-left">
          <div className="toolbar">
            <div className="lv-pick" role="group" aria-label="Show levels" data-tour="levels">
              <span className="lv-pick-label" title="How many levels below the root to show">
                <Layers size={14} /> <span className="lbl">Levels</span>
              </span>
              {Array.from({ length: Math.min(deepest, MAX_LEVEL_BUTTONS) }, (_, i) => i + 1).map((d) => (
                <button
                  key={d}
                  className={`lv-btn ${levelView === d ? 'is-on' : ''}`}
                  onClick={() => pickLevel(d)}
                  title={d === 1 ? 'Show only the top level' : `Show ${d} levels below the root`}
                  aria-label={d === 1 ? 'Collapse to top level' : `Show ${d} levels`}
                  aria-pressed={levelView === d}
                >
                  {d}
                </button>
              ))}
              <button className="lv-btn lv-all" onClick={expandAll} title="Open nested levels (up to 1,500 cards)" aria-label="Expand all">
                All
              </button>
            </div>
            <span className="tsep" />
            <button
              className={`tbtn ${showBands ? 'is-on' : ''}`}
              onClick={() => setLayout({ levelBands: !showBands })}
              title={showBands ? 'Hide level bands' : 'Show level bands'}
              aria-label={showBands ? 'Hide level bands' : 'Show level bands'}
              aria-pressed={showBands}
            >
              {dir === 'RIGHT' ? <Columns3 size={15} /> : <Rows3 size={15} />}
            </button>
            <button
              className="tbtn"
              onClick={() => setDir(dir === 'RIGHT' ? 'DOWN' : 'RIGHT')}
              title={dir === 'RIGHT' ? 'Lay out top to bottom' : 'Lay out left to right'}
              aria-label={dir === 'RIGHT' ? 'Lay out top to bottom' : 'Lay out left to right'}
            >
              {dir === 'RIGHT' ? <ArrowDownFromLine size={15} /> : <ArrowRightFromLine size={15} />}
            </button>
            <button
              className="tbtn"
              onClick={() => rf.fitView({ padding: 0.12, maxZoom: 1, duration: 300 })}
              title="Fit to screen (F)"
              aria-label="Fit to screen"
            >
              <Maximize size={14} />
            </button>
            <button
              className={`tbtn ${moved ? 'is-on' : ''}`}
              onClick={resetPositions}
              title="Reset card positions (R)"
              aria-label="Reset card positions"
            >
              <RotateCcw size={14} />
            </button>
            {busy && (
              <span className="flex items-center gap-1 px-2 text-xs text-muted">
                <Loader2 className="animate-spin" size={13} /> <span className="lbl">Arranging…</span>
              </span>
            )}
          </div>
          {cardCount >= WARN_CARDS && (
            <p className="mt-2 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs text-warn shadow-sm">
              {cardCount.toLocaleString()} cards drawn. Collapse branches or use search to stay fast.
            </p>
          )}
          <Tips />
        </Panel>
        <Breadcrumb />
      </ReactFlow>
    </div>
  );
}

/** Header that names each level band; it moves with the map and stays pinned to the edge. */
function LevelRuler({
  levels,
  dir,
  hover,
  onHover,
  onPick,
}: {
  levels: Levels;
  dir: 'RIGHT' | 'DOWN';
  hover: number | null;
  onHover: (d: number | null) => void;
  onPick: (d: number) => void;
}) {
  const { x, y, zoom } = useViewport();
  const offset = dir === 'RIGHT' ? x : y;
  return (
    <div className={`lv-ruler ${dir === 'RIGHT' ? 'top' : 'left'}`} data-tour="ruler">
      {levels.bands.map((b) => {
        const start = offset + (b.a + BAND_GAP) * zoom;
        const size = Math.max(0, (b.b - b.a - BAND_GAP * 2) * zoom);
        const name = levelName(b.depth);
        const count = b.shown < b.total ? `${b.shown}/${b.total}` : `${b.shown}`;
        const text = size >= 120 ? name : size >= 44 ? (b.depth === 0 ? 'Root' : `L${b.depth}`) : '';
        return (
          <button
            key={b.depth}
            className={`lv-seg ${hover === b.depth ? 'is-hover' : ''}`}
            style={dir === 'RIGHT' ? { left: start, width: size } : { top: start, height: size }}
            onMouseEnter={() => onHover(b.depth)}
            onMouseLeave={() => onHover(null)}
            onClick={() => onPick(b.depth)}
            title={`${name}: ${b.shown.toLocaleString()} of ${b.total.toLocaleString()} cards drawn. Click to show everything down to this level.`}
          >
            {text}
            {text && size >= 90 && <span className="n">{count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Path of the selected card; each step jumps to that card. */
function Breadcrumb() {
  const analysis = useStore((s) => s.analysis);
  const selectedId = useStore((s) => s.selectedId);
  const reveal = useStore((s) => s.reveal);
  if (!analysis || selectedId === null || !analysis.nodes[selectedId]) return null;
  const chain = [];
  let cur: string | null = selectedId;
  while (cur !== null && analysis.nodes[cur]) {
    chain.unshift(analysis.nodes[cur]);
    cur = analysis.nodes[cur].parentId;
  }
  const shown = chain.length > 7 ? [chain[0], null, ...chain.slice(-5)] : chain;
  return (
    <Panel position="bottom-center">
      <nav aria-label="Selected path" className="crumbs">
        {shown.map((n, i) => (
          <span key={n ? n.id || 'root' : 'gap'} className="flex items-center">
            {i > 0 && <ChevronRight size={13} className="text-muted" aria-hidden="true" />}
            {n ? (
              <button
                className={`crumb ${n.id === selectedId ? 'is-current' : ''}`}
                onClick={() => reveal(n.id)}
                title={n.pathStr}
              >
                {n.parentId === null ? 'root' : analysis.nodes[n.parentId].type === 'array' ? `[${n.key}]` : n.key}
              </button>
            ) : (
              <span className="px-1 text-muted">…</span>
            )}
          </span>
        ))}
      </nav>
    </Panel>
  );
}

function Tips() {
  const dismissed = useStore((s) => s.layout.tipsDismissed);
  const setLayout = useStore((s) => s.setLayout);
  if (dismissed) return null;
  return (
    <div className="tips mt-2 w-fit">
      <div className="flex items-center gap-2">
        <span>
          <b>Click</b> a card for details · <b>Double-click</b> to fold · <span className="kbd">/</span> search ·{' '}
          <span className="kbd">F</span> fit
        </span>
        <button className="rounded p-0.5 hover:bg-sunken" aria-label="Hide tips" onClick={() => setLayout({ tipsDismissed: true })}>
          <X size={13} />
        </button>
      </div>
    </div>
  );
}

export function GraphView() {
  return (
    <ReactFlowProvider>
      <Graph />
    </ReactFlowProvider>
  );
}
