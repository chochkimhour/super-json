import { useEffect, useRef, useState } from 'react';
import { ChevronDown, CircleHelp, Ellipsis, FileJson, Moon, PlayCircle, PanelLeft, PanelRight, Search, Sun, Upload } from 'lucide-react';
import { AiGlyph } from './AiMark';
import { Logo } from './Logo';
import { useStore } from '../store';
import { SAMPLES } from '../lib/samples';
import { aiReady, useAiActivity } from '../lib/ai';
import { toast } from '../lib/toast';

export function TopBar({ onFile, onSearch }: { onFile: (f: File) => void; onSearch: () => void }) {
  const theme = useStore((s) => s.theme);
  const settings = useStore((s) => s.settings);
  const editorOn = useStore((s) => (s.compact ? s.drawer === 'editor' : s.layout.editorOpen));
  const sideOn = useStore((s) => (s.compact ? s.drawer === 'side' : s.layout.sideOpen));
  const { toggleTheme, showPanel, setSettingsOpen } = useStore.getState();
  const fileRef = useRef<HTMLInputElement>(null);
  const ai = aiReady(settings);
  const busy = useAiActivity((s) => s.busy > 0);

  return (
    <header className="topbar">
      <div className="tb-left flex items-center gap-1.5 lg:flex-1 lg:basis-0">
        <button
          className={`btn btn-ghost icon-btn ${editorOn ? 'is-on' : ''}`}
          onClick={() => showPanel('editor')}
          data-tour="editor"
          aria-label={editorOn ? 'Hide JSON editor' : 'Show JSON editor'}
          aria-pressed={editorOn}
          title="JSON editor"
        >
          <PanelLeft size={17} />
        </button>
        <div className="flex items-center gap-2 pr-1 pl-1">
          <Logo />
          <span className="wordmark hidden sm:inline-flex">
            <span className="wm-super">Super</span>
            <span className="wm-json">JSON</span>
          </span>
        </div>
      </div>


      <div className="flex min-w-0 flex-1 justify-end lg:flex-none lg:justify-center">
        <button className="tb-search" data-tour="search" onClick={onSearch} title="Search keys, values or a $.path (/ or Ctrl+F)" aria-label="Search">
          <Search size={15} className="shrink-0" />
          <span className="tb-search-label">Search keys, values or $.path</span>
          <span className="kbd">/</span>
        </button>
      </div>

      <div className="tb-right flex items-center justify-end gap-1 lg:flex-1 lg:basis-0">
        <div className="max-sm:hidden">
          <SamplesMenu />
        </div>
        <input
          ref={fileRef}
          id="file-input"
          type="file"
          accept=".json,application/json,.txt"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = '';
          }}
        />
        <button
          className="btn btn-primary"
          data-tour="open"
          onClick={() => fileRef.current?.click()}
          title="Open a .json file, or drop one anywhere"
          aria-label="Open a JSON file"
        >
          <Upload size={15} /> <span className="hidden lg:inline">Open</span>
        </button>
        <button
          className={`btn btn-ai ${ai ? 'ai-on' : ''} ${ai && busy ? 'ai-busy' : ''}`}
          data-tour="ai"
          onClick={() => setSettingsOpen(true)}
          title={
            ai
              ? busy
                ? 'AI is working…'
                : `AI is ready · ${settings.apiKeys.length} key${settings.apiKeys.length === 1 ? '' : 's'}`
              : 'Set up AI (optional)'
          }
          aria-label="AI settings"
        >
          <AiGlyph size={16} /> <span className="hidden sm:inline">AI</span>
          <span className="ai-status" aria-hidden="true" />
        </button>
        <span className="tb-sep" aria-hidden="true" />
        <MoreMenu />
        <button
          className="btn btn-ghost icon-btn max-sm:hidden"
          data-tour="help"
          onClick={() => useStore.getState().openGuide()}
          aria-label="How to use Super JSON"
          title="Guide and tour (?)"
        >
          <CircleHelp size={17} />
        </button>
        <button
          className="btn btn-ghost icon-btn max-sm:hidden"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title="Theme"
        >
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        <button
          className={`btn btn-ghost icon-btn ${sideOn ? 'is-on' : ''}`}
          onClick={() => showPanel('side')}
          aria-label={sideOn ? 'Hide side panel' : 'Show side panel'}
          aria-pressed={sideOn}
          title="Structure, search results, details and AI"
        >
          <PanelRight size={17} />
        </button>
      </div>
    </header>
  );
}

/** Close a pop-up menu on an outside click or Esc. */
function useDismiss(open: boolean, setOpen: (v: boolean) => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', close);
    };
  }, [open, setOpen]);
  return ref;
}

/** Phones only: examples, guide, tour and theme in one menu so the top bar isn't crowded. */
function MoreMenu() {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, setOpen);
  const theme = useStore((s) => s.theme);
  const { setText, openGuide, setTour, toggleTheme } = useStore.getState();
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <div className="relative sm:hidden" ref={ref}>
      <button
        className={`btn btn-ghost icon-btn ${open ? 'is-on' : ''}`}
        data-tour="help"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More: examples, guide, theme"
        title="More"
        onClick={() => setOpen(!open)}
      >
        <Ellipsis size={18} />
      </button>
      {open && (
        <div className="menu menu-wide" role="menu">
          <p className="menu-title">Load an example</p>
          {SAMPLES.map((s, i) => (
            <button
              key={s.id}
              role="menuitem"
              className="menu-item flex items-center gap-2.5"
              onClick={pick(() => {
                setText(s.text, 'load');
                toast({ tone: 'success', title: 'Example loaded', body: s.label });
              })}
            >
              <span className={`menu-icon mi-${i % 3}`} aria-hidden="true">
                <FileJson size={14} />
              </span>
              {s.label}
            </button>
          ))}
          <div className="menu-sep" role="separator" />
          <button role="menuitem" className="menu-item flex items-center gap-2.5" onClick={pick(() => openGuide())}>
            <span className="menu-icon mi-1" aria-hidden="true">
              <CircleHelp size={14} />
            </span>
            How to use (guide)
          </button>
          <button role="menuitem" className="menu-item flex items-center gap-2.5" onClick={pick(() => setTour(true))}>
            <span className="menu-icon mi-0" aria-hidden="true">
              <PlayCircle size={14} />
            </span>
            Take the tour
          </button>
          <button role="menuitem" className="menu-item flex items-center gap-2.5" onClick={pick(toggleTheme)}>
            <span className="menu-icon mi-2" aria-hidden="true">
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            </span>
            {theme === 'dark' ? 'Light theme' : 'Dark theme'}
          </button>
        </div>
      )}
    </div>
  );
}

function SamplesMenu() {
  const [open, setOpen] = useState(false);
  const setText = useStore((s) => s.setText);
  const ref = useDismiss(open, setOpen);

  return (
    <div className="relative" ref={ref}>
      <button
        className="btn btn-ghost"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Load example data"
        onClick={() => setOpen(!open)}
        title="Load example data"
      >
        <FileJson size={15} /> <span className="hidden lg:inline">Examples</span>
        <ChevronDown size={13} className="hidden text-muted lg:block" />
      </button>
      {open && (
        <div className="menu" role="menu">
          <p className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-subtle uppercase">Load an example</p>
          {SAMPLES.map((s, i) => (
            <button
              key={s.id}
              role="menuitem"
              className="menu-item flex items-center gap-2.5"
              onClick={() => {
                setText(s.text, 'load');
                setOpen(false);
                toast({ tone: 'success', title: 'Example loaded', body: s.label });
              }}
            >
              <span className={`menu-icon mi-${i % 3}`} aria-hidden="true">
                <FileJson size={14} />
              </span>
              {s.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
