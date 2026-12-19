import { useMemo, useState } from 'react';
import { ChevronsDownUp, ChevronsUpDown, Crosshair, Loader2 } from 'lucide-react';
import { AiGlyph } from './AiMark';
import { useStore } from '../store';
import { getAt } from '../lib/analyze';
import { aiReady, buildContext, explainNode, friendlyAiError } from '../lib/ai';
import { CopyButton, Section } from './ui';

const MAX_RAW = 20000;

export function DetailsPanel() {
  const analysis = useStore((s) => s.analysis);
  const data = useStore((s) => s.data);
  const selectedId = useStore((s) => s.selectedId);
  const collapsed = useStore((s) => s.collapsed);
  const settings = useStore((s) => s.settings);
  const { reveal, expandBelow, toggleCollapse, setSettingsOpen } = useStore.getState();
  const [ai, setAi] = useState<{ id: string; text?: string; error?: string; loading?: boolean } | null>(null);

  const node = selectedId && analysis ? analysis.nodes[selectedId] : null;
  const value = useMemo(() => (node ? getAt(data, node.path) : undefined), [node, data]);
  const raw = useMemo(() => {
    if (value === undefined) return '';
    const s = JSON.stringify(value, null, 2);
    return s.length > MAX_RAW ? s.slice(0, MAX_RAW) + `\n… (${(s.length - MAX_RAW).toLocaleString()} more characters)` : s;
  }, [value]);

  if (!analysis || !node) {
    return (
      <p className="text-sm text-muted">
        Click a card in the graph to see its path, its contents and its JSON here.
      </p>
    );
  }

  const ready = aiReady(settings);
  const isCollapsed = collapsed.has(node.id);
  const pointer = node.id || '/';
  const aiForThis = ai?.id === node.id ? ai : null;

  const explain = async () => {
    const id = node.id;
    setAi({ id, loading: true });
    try {
      const text = await explainNode(settings, buildContext(analysis, data), node.pathStr, value);
      setAi({ id, text });
    } catch (e) {
      setAi({ id, error: friendlyAiError(e) });
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-base font-semibold text-ink">{node.parentId === null ? 'root' : node.key}</span>
          <span className={`t-${node.type} font-mono text-xs font-semibold`}>
            {node.type} {node.type === 'array' ? `[${node.rows.length}]` : `{${node.rows.length}}`}
          </span>
        </div>
        <p className="text-xs text-muted">
          {node.rows.length.toLocaleString()} {node.type === 'array' ? 'items' : 'fields'} · depth {node.depth} ·{' '}
          {node.descendants.toLocaleString()} nested containers
        </p>
      </div>

      <Section title="Path">
        <div className="flex flex-col gap-1.5 rounded-lg border border-line bg-sunken p-2">
          <code className="font-mono text-[12px] break-all text-ink">{node.pathStr}</code>
          <code className="font-mono text-[11px] break-all text-muted">JSON Pointer: {pointer}</code>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <CopyButton text={node.pathStr} label="Copy path" />
          <CopyButton text={pointer} label="Copy pointer" />
          <button className="btn btn-sm" onClick={() => reveal(node.id)}>
            <Crosshair size={13} /> Center
          </button>
          {node.childIds.length > 0 &&
            (isCollapsed ? (
              <button className="btn btn-sm" onClick={() => expandBelow(node.id)}>
                <ChevronsUpDown size={13} /> Expand below
              </button>
            ) : (
              <button className="btn btn-sm" onClick={() => toggleCollapse(node.id)}>
                <ChevronsDownUp size={13} /> Collapse
              </button>
            ))}
        </div>
      </Section>

      <Section title="AI explanation">
        {ready ? (
          <>
            <button className="btn btn-sm self-start" onClick={explain} disabled={aiForThis?.loading}>
              {aiForThis?.loading ? <Loader2 size={13} className="animate-spin" /> : <AiGlyph size={14} />}
              Explain this part
            </button>
            {aiForThis?.text && <p className="text-[13px] leading-relaxed whitespace-pre-wrap text-ink">{aiForThis.text}</p>}
            {aiForThis?.error && <p className="text-xs text-danger">{aiForThis.error}</p>}
          </>
        ) : (
          <p className="text-xs text-muted">
            Add a Gemini key in{' '}
            <button className="underline hover:text-ink" onClick={() => setSettingsOpen(true)}>
              Settings
            </button>{' '}
            to get a plain-language explanation of this part.
          </p>
        )}
      </Section>

      <Section title="JSON" action={<CopyButton text={JSON.stringify(value, null, 2)} label="Copy JSON" />}>
        <pre className="max-h-[420px] overflow-auto rounded-lg border border-line bg-sunken p-2.5 font-mono text-[11.5px] leading-relaxed text-ink">
          {raw}
        </pre>
      </Section>
    </div>
  );
}
