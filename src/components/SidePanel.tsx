import { useLayoutEffect, useRef, type ComponentType } from 'react';
import { Info, ListTree, Search, X } from 'lucide-react';
import { AiGlyph } from './AiMark';
import { useStore, type Tab } from '../store';
import { useAiActivity } from '../lib/ai';
import { AiPanel } from './AiPanel';
import { DetailsPanel } from './DetailsPanel';
import { SearchPanel } from './SearchPanel';
import { StructurePanel } from './StructurePanel';

// Each tab has its own color so it is easy to tell where you are.
const TABS: { id: Tab; label: string; icon: ComponentType<{ size?: number; className?: string }>; color: string }[] = [
  { id: 'structure', label: 'Structure', icon: ListTree, color: 'violet' },
  { id: 'search', label: 'Search', icon: Search, color: 'blue' },
  { id: 'details', label: 'Details', icon: Info, color: 'rose' },
  { id: 'ai', label: 'AI', icon: AiGlyph, color: 'teal' },
];

export function SidePanel() {
  const tab = useStore((s) => s.tab);
  const width = useStore((s) => (s.compact ? undefined : s.layout.sideWidth));
  const setTab = useStore((s) => s.setTab);
  const showPanel = useStore((s) => s.showPanel);
  const compact = useStore((s) => s.compact);
  const hitTotal = useStore((s) => s.hitTotal);
  const hasSelection = useStore((s) => s.selectedId !== null);

  const aiBusy = useAiActivity((s) => s.busy > 0);
  const track = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);

  // Slide the white pill under the active tab. Tab widths change with the panel width
  // (narrow panels hide inactive labels), so follow resizes too.
  useLayoutEffect(() => {
    const el = track.current;
    const p = pill.current;
    if (!el || !p) return;
    const place = (animate: boolean) => {
      const on = el.querySelector<HTMLElement>('.tab.is-on');
      if (!on) return;
      p.classList.toggle('no-anim', !animate);
      p.style.setProperty('--x', `${on.offsetLeft}px`);
      p.style.setProperty('--w', `${on.offsetWidth}px`);
    };
    place(p.style.getPropertyValue('--w') !== '');
    const ro = new ResizeObserver(() => place(false));
    ro.observe(el);
    el.querySelectorAll('.tab').forEach((t) => ro.observe(t));
    return () => ro.disconnect();
  }, [tab, hitTotal, hasSelection]);

  return (
    <aside className="side-panel pane pane-right flex shrink-0 flex-col" style={{ width }}>
      <div className="panel-head tabs-row">
        <div className="seg-tabs" ref={track} role="tablist" aria-label="Panels" data-tour="tabs">
          <span className="seg-pill" ref={pill} aria-hidden="true" />
          {TABS.map((t) => {
            const Icon = t.icon;
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={on}
                aria-label={t.label}
                title={t.label}
                onClick={() => setTab(t.id)}
                className={`tab c-${t.color} ${on ? 'is-on' : ''} ${t.id === 'ai' && aiBusy ? 'is-busy' : ''}`}
              >
                <Icon size={14} />
                <span className="tab-label">{t.label}</span>
                {t.id === 'search' && hitTotal > 0 && <span className="count">{hitTotal > 999 ? '999+' : hitTotal}</span>}
                {t.id === 'details' && hasSelection && !on && <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--rose)' }} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        {compact && (
          <button
            className="shrink-0 rounded-md p-1.5 text-muted hover:bg-sunken hover:text-ink"
            aria-label="Close side panel"
            onClick={() => showPanel('side', false)}
          >
            <X size={15} />
          </button>
        )}
      </div>
      <div className="panel-body" role="tabpanel" key={tab}>
        {tab === 'structure' && <StructurePanel />}
        {tab === 'search' && <SearchPanel />}
        {tab === 'details' && <DetailsPanel />}
        {tab === 'ai' && <AiPanel />}
      </div>
    </aside>
  );
}
