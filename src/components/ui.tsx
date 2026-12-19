import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { useStore } from '../store';
import type { SearchHit, ValueType } from '../lib/types';

export function useCopy(): [(text: string) => void, boolean] {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const copy = useCallback((text: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(true);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(false), 1400);
      })
      .catch(() => setCopied(false));
  }, []);
  return [copy, copied];
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copy, copied] = useCopy();
  return (
    <button type="button" className="btn btn-sm" onClick={() => copy(text)}>
      {copied ? <Check size={13} /> : <Copy size={13} />}
      {copied ? 'Copied' : label}
    </button>
  );
}

export function TypeChip({ type, count }: { type: ValueType; count?: number }) {
  return (
    <span className={`t-${type} inline-flex items-center gap-1 font-mono text-[11px] font-semibold`}>
      {type}
      {count !== undefined && <span className="font-normal text-muted">×{count.toLocaleString()}</span>}
    </span>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted uppercase">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Search results list shared by the Search and AI tabs. */
export function HitList() {
  const hits = useStore((s) => s.hits);
  const total = useStore((s) => s.hitTotal);
  const active = useStore((s) => s.activeHit);
  const gotoHit = useStore((s) => s.gotoHit);
  if (!hits.length) return null;
  return (
    <div className="flex flex-col gap-1">
      {total > hits.length && (
        <p className="text-xs text-muted">
          Showing the first {hits.length.toLocaleString()} of {total.toLocaleString()}. Narrow the search to see the rest.
        </p>
      )}
      <ul className="flex flex-col">
        {hits.map((h, i) => (
          <HitRow key={`${h.path}#${i}`} hit={h} active={i === active} onClick={() => gotoHit(i)} />
        ))}
      </ul>
    </div>
  );
}

function HitRow({ hit, active, onClick }: { hit: SearchHit; active: boolean; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        ref={(el) => {
          if (active && el) el.scrollIntoView({ block: 'nearest' });
        }}
        className={`flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left hover:bg-sunken ${
          active ? 'bg-accent-soft' : ''
        }`}
      >
        <span className="truncate font-mono text-[11.5px] text-muted" title={hit.path}>
          {hit.path}
        </span>
        <span className="flex min-w-0 items-baseline gap-2 font-mono text-[12px]">
          <span className="shrink-0 font-semibold text-ink">{hit.key}</span>
          <span className={`t-${hit.type} truncate`}>{hit.type === 'string' ? `"${hit.value}"` : hit.value}</span>
        </span>
      </button>
    </li>
  );
}
