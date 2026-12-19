import { memo, useMemo } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useStore } from '../store';
import type { Direction } from '../lib/layout';
import type { Row, TNode } from '../lib/types';

export const CARD_W = 280;
const HEAD_H = 36;
const ROW_H = 22;
const PAD = 8;
export const MAX_ROWS = 10;

export type CardData = { node: TNode; hidden: number; collapsed: boolean; dir: Direction };
export type CardNode = Node<CardData, 'card'>;

const ROWS_PAD_TOP = 3;
/** Lines arrive at the middle of the card title. */
export const TARGET_Y = HEAD_H / 2;
const rowCenter = (i: number) => HEAD_H + ROWS_PAD_TOP + i * ROW_H + ROW_H / 2;

/**
 * Where the line to a child starts: at the child's own row when that row is always drawn,
 * otherwise at the "+N more" line. (The last visible slot can be swapped for a search hit,
 * so only rows before it count as always drawn.)
 */
export function sourceAnchor(n: TNode, rowIndex: number): { handle: string; y: number } {
  const always = n.rows.length <= MAX_ROWS || rowIndex < MAX_ROWS - 1;
  if (rowIndex >= 0 && always) return { handle: `r${rowIndex}`, y: rowCenter(rowIndex) };
  return { handle: 'more', y: rowCenter(MAX_ROWS) };
}

/** Must match what the card renders, or the layout will overlap cards. */
export function cardHeight(n: TNode, hidden: number): number {
  const shown = Math.min(n.rows.length, MAX_ROWS);
  const extra = (n.rows.length > MAX_ROWS ? 1 : 0) + (hidden > 0 ? 1 : 0);
  return HEAD_H + (shown + extra) * ROW_H + PAD;
}

/** First rows of the card, swapping in the active search hit if it would be cut off. */
function visibleRows(rows: Row[], active: string | null): Row[] {
  if (rows.length <= MAX_ROWS) return rows;
  const first = rows.slice(0, MAX_ROWS);
  if (active && active !== '*' && !first.some((r) => r.key === active)) {
    const hit = rows.find((r) => r.key === active);
    if (hit) first[MAX_ROWS - 1] = hit;
  }
  return first;
}

function displayValue(r: Row): string {
  if (r.type === 'string') return `"${r.preview}"`;
  return r.preview;
}

export const JsonNodeCard = memo(function JsonNodeCard({ id, data }: NodeProps<CardNode>) {
  const { node, hidden, collapsed, dir } = data;
  const selected = useStore((s) => s.selectedId === id);
  const hitSet = useStore((s) => s.hitIndex.get(id));
  const activeRow = useStore((s) => {
    const h = s.hits[s.activeHit];
    return h && h.nodeId === id ? (h.rowKey ?? '*') : null;
  });
  const toggle = useStore((s) => s.toggleCollapse);
  const reveal = useStore((s) => s.reveal);
  const setTab = useStore((s) => s.setTab);

  const rows = visibleRows(node.rows, activeRow);
  // One outgoing connection point per drawn container row, plus one at "+N more" if needed.
  const anchors = useMemo(() => {
    const seen = new Map<string, { handle: string; y: number }>();
    node.rows.forEach((r, i) => {
      if (r.childId === undefined) return;
      const a = sourceAnchor(node, i);
      seen.set(a.handle, a);
    });
    return [...seen.values()];
  }, [node]);
  const more = node.rows.length - rows.length;
  const count = node.rows.length;
  const hasKids = node.childIds.length > 0;
  const isRoot = node.parentId === null;
  const cls = [
    'jcard',
    `jcard-${node.type}`,
    selected && 'is-selected',
    hitSet?.has('*') && 'is-hit',
    activeRow === '*' && 'is-active',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={cls} style={{ width: CARD_W, height: cardHeight(node, hidden) }}>
      {dir === 'RIGHT' ? (
        <Handle type="target" position={Position.Left} className="jhandle" style={{ top: TARGET_Y }} isConnectable={false} />
      ) : (
        <Handle type="target" position={Position.Top} className="jhandle" isConnectable={false} />
      )}
      <div className="jcard-head">
        <span className={`jtype-dot t-${node.type}`} aria-hidden="true" />
        <span className="jcard-name" title={node.pathStr}>
          {isRoot ? 'root' : node.key}
        </span>
        <span className={`jbadge t-${node.type}`} title={`${node.type} with ${count} ${node.type === 'array' ? 'items' : 'fields'}`}>
          {node.type === 'array' ? `[${count}]` : `{${count}}`}
        </span>
        {hasKids && (
          <button
            type="button"
            className={`jtoggle nodrag ${collapsed ? 'is-collapsed' : ''}`}
            title={collapsed ? `Show ${node.childIds.length} nested` : 'Hide nested'}
            aria-label={collapsed ? `Expand ${node.childIds.length} nested` : 'Collapse nested'}
            onClick={(e) => {
              e.stopPropagation();
              toggle(id);
            }}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
            {collapsed && <span>{node.childIds.length}</span>}
          </button>
        )}
      </div>
      <div className="jcard-rows">
        {rows.map((r) => {
          const isHit = hitSet?.has(r.key);
          const isActive = activeRow === r.key;
          const cls = `jrow${isHit ? ' is-hit' : ''}${isActive ? ' is-active' : ''}${r.childId !== undefined ? ' is-link nodrag' : ''}`;
          const body = (
            <>
              <span className="jkey">{r.key}</span>
              <span className={`jval t-${r.type}`} title={r.childId !== undefined ? 'Go to this card' : r.preview}>
                {displayValue(r)}
              </span>
            </>
          );
          return r.childId !== undefined ? (
            <button
              type="button"
              key={r.key}
              className={cls}
              onClick={(e) => {
                e.stopPropagation();
                reveal(r.childId!);
                setTab('details');
              }}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              {body}
              <ChevronRight size={12} className="jgo" aria-hidden="true" />
            </button>
          ) : (
            <div key={r.key} className={cls}>
              {body}
            </div>
          );
        })}
        {more > 0 && <div className="jmore">+{more} more fields · open Details</div>}
        {hidden > 0 && <div className="jmore">+{hidden} items not drawn · use search</div>}
      </div>
      {dir === 'RIGHT' ? (
        anchors.map((a) => (
          <Handle key={a.handle} id={a.handle} type="source" position={Position.Right} className="jhandle" style={{ top: a.y }} isConnectable={false} />
        ))
      ) : (
        <Handle id="down" type="source" position={Position.Bottom} className="jhandle" isConnectable={false} />
      )}
    </div>
  );
});
