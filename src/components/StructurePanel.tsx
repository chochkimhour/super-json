import { useEffect, useMemo, useRef, useState } from 'react';
import { Braces, Brackets, HardDrive, Hash, KeyRound, Layers, type LucideIcon } from 'lucide-react';
import { useStore } from '../store';
import { formatBytes, schemaText, typeList } from '../lib/analyze';
import type { ValueType } from '../lib/types';
import { CopyButton, Section, TypeChip } from './ui';

const MAX_FIELD_ROWS = 800;

export function StructurePanel() {
  const analysis = useStore((s) => s.analysis);
  const setSearch = useStore((s) => s.setSearch);
  const setTab = useStore((s) => s.setTab);
  const [filter, setFilter] = useState('');
  const [optionalOnly, setOptionalOnly] = useState(false);

  const fields = useMemo(() => {
    if (!analysis) return [];
    const q = filter.trim().toLowerCase();
    return analysis.fields.filter(
      (f) =>
        (!q || f.pattern.toLowerCase().includes(q)) &&
        (!optionalOnly || (f.presence !== null && f.presence < 1) || Object.keys(f.types).length > 1),
    );
  }, [analysis, filter, optionalOnly]);

  if (!analysis) return <p className="text-sm text-muted">Load JSON to see its structure.</p>;
  const s = analysis.stats;
  const values = s.strings + s.numbers + s.booleans + s.nulls;
  const dist: [ValueType, number][] = [
    ['object', s.objects],
    ['array', s.arrays],
    ['string', s.strings],
    ['number', s.numbers],
    ['boolean', s.booleans],
    ['null', s.nulls],
  ];
  const distTotal = dist.reduce((n, [, c]) => n + c, 0) || 1;

  return (
    <div className="flex flex-col gap-5">
      <div className="stats" role="list" aria-label="Summary">
        <Stat i={0} label="Objects" value={s.objects} icon={Braces} color="var(--t-object)" />
        <Stat i={1} label="Arrays" value={s.arrays} icon={Brackets} color="var(--t-array)" />
        <Stat i={2} label="Values" value={values} icon={Hash} color="var(--t-string)" />
        <Stat i={3} label="Depth" value={s.maxDepth} icon={Layers} color="var(--amber)" hint="Deepest nesting level" />
        <Stat i={4} label="Keys" value={s.uniqueKeys} icon={KeyRound} color="var(--primary)" hint="Different key names" />
        <Stat i={5} label="Size" value={formatBytes(s.bytes)} icon={HardDrive} color="var(--secondary)" />
      </div>

      <Section title="Type mix">
        <div className="mix-bar" role="img" aria-label="Share of each JSON type">
          {dist
            .filter(([, c]) => c > 0)
            .map(([t, c], i) => (
              <span
                key={t}
                className="mix-seg"
                style={{ flexGrow: c, background: `var(--t-${t})`, animationDelay: `${120 + i * 50}ms` }}
                title={`${t}: ${c.toLocaleString()} (${Math.round((c / distTotal) * 100)}%)`}
              />
            ))}
        </div>
        <ul className="mix-legend">
          {dist
            .filter(([, c]) => c > 0)
            .map(([t, c]) => (
              <li key={t}>
                <span className="mix-dot" style={{ background: `var(--t-${t})` }} aria-hidden="true" />
                <span className={`t-${t} font-mono text-[11.5px] font-semibold`}>{t}</span>
                <span className="tabular ml-auto text-[11.5px] text-ink">{c.toLocaleString()}</span>
                <span className="tabular w-9 text-right text-[11px] text-subtle">{Math.round((c / distTotal) * 100)}%</span>
              </li>
            ))}
        </ul>
      </Section>

      <Section
        title={`Fields (${analysis.fields.length.toLocaleString()}${analysis.fieldsTruncated ? '+' : ''})`}
        action={<CopyButton text={schemaText(analysis.fields)} label="Copy schema" />}
      >
        <input
          className="field"
          placeholder="Filter fields, e.g. email"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="Filter fields"
        />
        <label className="flex items-center gap-2 text-xs" htmlFor="optional-only">
          <input id="optional-only" type="checkbox" checked={optionalOnly} onChange={(e) => setOptionalOnly(e.target.checked)} />
          Only fields that are sometimes missing or have mixed types
        </label>
        <p className="text-[11px] text-muted">Click a field to find every place it appears.</p>
        <ul className="-mx-2 flex flex-col">
          {fields.slice(0, MAX_FIELD_ROWS).map((f) => {
            const types = typeList(f.types);
            const optional = f.presence !== null && f.presence < 1;
            return (
              <li key={f.pattern}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-sunken"
                  style={{ paddingLeft: 8 + Math.max(0, f.depth - 1) * 12 }}
                  title={f.pattern}
                  onClick={() => {
                    setSearch({ query: f.pattern });
                    setTab('search');
                  }}
                >
                  <span className="min-w-0 truncate font-mono text-[12px] text-ink">{f.key}</span>
                  <span className="flex shrink-0 gap-1.5">
                    {types.map((t) => (
                      <TypeChip key={t} type={t} />
                    ))}
                  </span>
                  <span className="ml-auto flex shrink-0 items-center gap-2">
                    {optional && (
                      <span
                        className="tabular rounded bg-sunken px-1.5 text-[11px] font-medium text-warn"
                        title={`Present in ${f.count} of ${f.parentCount}`}
                      >
                        {Math.round((f.presence ?? 0) * 100)}%
                      </span>
                    )}
                    <span className="tabular text-[11px] text-muted">×{f.count.toLocaleString()}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {fields.length > MAX_FIELD_ROWS && (
          <p className="text-xs text-muted">
            {(fields.length - MAX_FIELD_ROWS).toLocaleString()} more fields. Use the filter to find them.
          </p>
        )}
        {fields.length === 0 && <p className="text-xs text-muted">No fields match.</p>}
      </Section>
    </div>
  );
}

/** Counts up to a new number over a short moment, so changes are easy to notice. */
function useCountUp(target: number): number {
  const [shown, setShown] = useState(() => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? target : 0));
  const from = useRef(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(target);
      from.current = target;
      return;
    }
    const start = from.current;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 650);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(start + (target - start) * eased));
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return shown;
}

function Stat({
  i,
  label,
  value,
  icon: Icon,
  color,
  hint,
}: {
  i: number;
  label: string;
  value: number | string;
  icon: LucideIcon;
  color: string;
  hint?: string;
}) {
  const n = useCountUp(typeof value === 'number' ? value : 0);
  return (
    <div className="stat" role="listitem" title={hint ?? label} style={{ '--sc': color, animationDelay: `${i * 35}ms` } as React.CSSProperties}>
      <span className="stat-icon" aria-hidden="true">
        <Icon size={13} strokeWidth={2.2} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="stat-value tabular">{typeof value === 'number' ? n.toLocaleString() : value}</span>
        <span className="stat-label">{label}</span>
      </span>
    </div>
  );
}
