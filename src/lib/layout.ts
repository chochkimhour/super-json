import ELK from 'elkjs/lib/elk-api.js';
import type { ElkNode } from 'elkjs/lib/elk-api';

type ElkInstance = InstanceType<typeof ELK>;

// The ELK engine runs in its own worker so arranging large graphs never freezes the page.
// Its source is dynamically imported as text and started from a blob URL, keeping the initial
// bundle lean while still working in the single-file build.
let elkPromise: Promise<ElkInstance> | null = null;

function getElk(): Promise<ElkInstance> {
  if (!elkPromise) {
    elkPromise = import('elkjs/lib/elk-worker.min.js?raw')
      .then(({ default: elkWorkerSource }) => {
        const workerUrl = URL.createObjectURL(new Blob([elkWorkerSource], { type: 'text/javascript' }));
        return new ELK({
          workerUrl: 'elk-worker',
          workerFactory: () => new Worker(workerUrl),
        });
      })
      .catch((err) => {
        elkPromise = null;
        throw err;
      });
  }
  return elkPromise;
}

export type Direction = 'RIGHT' | 'DOWN';

export interface LayoutBox {
  id: string;
  width: number;
  height: number;
}

export interface LayoutLink {
  id: string;
  source: string;
  target: string;
  /** Which connection point on the source card the line leaves from, and its height in the card. */
  sourcePort?: string;
  sourceY?: number;
}

/** Arrange cards as a tidy tree. Returns top-left positions by id. */
export async function layoutGraph(
  boxes: LayoutBox[],
  links: LayoutLink[],
  dir: Direction,
  targetY: number,
): Promise<Map<string, { x: number; y: number }>> {
  const big = boxes.length > 700;
  // Left-to-right: tell ELK exactly where each line leaves (its row) and arrives (the card title),
  // so it lines children up with their rows and keeps lines short and uncrossed.
  const usePorts = !big && dir === 'RIGHT';
  const ports = new Map<string, { id: string; x: number; y: number; width: number; height: number; layoutOptions: Record<string, string> }[]>();
  const addPort = (node: string, id: string, x: number, y: number, side: 'EAST' | 'WEST') => {
    const list = ports.get(node) ?? [];
    if (!list.some((p) => p.id === id)) list.push({ id, x, y, width: 0, height: 0, layoutOptions: { 'elk.port.side': side } });
    ports.set(node, list);
  };
  const width = new Map(boxes.map((b) => [b.id, b.width]));
  const elkEdges = links.map((l) => {
    if (!usePorts || l.sourcePort === undefined) return { id: l.id, sources: [l.source], targets: [l.target] };
    const out = `${l.source}|${l.sourcePort}`;
    const inn = `${l.target}|in`;
    addPort(l.source, out, width.get(l.source) ?? 0, l.sourceY ?? 0, 'EAST');
    addPort(l.target, inn, 0, targetY, 'WEST');
    return { id: l.id, sources: [out], targets: [inn] };
  });
  const children = boxes.map((b) =>
    usePorts && ports.has(b.id)
      ? { ...b, ports: ports.get(b.id), layoutOptions: { 'elk.portConstraints': 'FIXED_POS' } }
      : b,
  );
  const graph: ElkNode = {
    id: 'root',
    layoutOptions: big
      ? {
          // mrtree is much faster for very large trees.
          'elk.algorithm': 'mrtree',
          'elk.direction': dir,
          'elk.spacing.nodeNode': '28',
        }
      : {
          'elk.algorithm': 'layered',
          'elk.direction': dir,
          'elk.layered.spacing.nodeNodeBetweenLayers': '90',
          'elk.spacing.nodeNode': '26',
          'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
          'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
        },
    children,
    edges: elkEdges,
  };
  const elk = await getElk();
  const res = await elk.layout(graph);
  const out = new Map<string, { x: number; y: number }>();
  for (const c of res.children ?? []) out.set(c.id, { x: c.x ?? 0, y: c.y ?? 0 });
  return out;
}
