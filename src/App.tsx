import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { FileJson, Loader2 } from 'lucide-react';
import { MEDIUM_WIDTH, useStore } from './store';
import type { WorkerRequest, WorkerResponse } from './workers/analyze.worker';
import AnalyzeWorker from './workers/analyze.worker?worker&inline';
import { TopBar } from './components/TopBar';
import { GraphView } from './components/GraphView';
import { SidePanel } from './components/SidePanel';
import { StatusBar } from './components/StatusBar';
import { Resizer } from './components/Resizer';
import { Toaster } from './components/Toaster';
import { Tour } from './components/Tour';
import { APP_VERSION } from './lib/version';
import { toast } from './lib/toast';
import { formatBytes } from './lib/analyze';

const EditorPanel = lazy(() => import('./components/EditorPanel').then((m) => ({ default: m.EditorPanel })));
const SettingsDialog = lazy(() => import('./components/SettingsDialog').then((m) => ({ default: m.SettingsDialog })));
const GuideDialog = lazy(() => import('./components/GuideDialog').then((m) => ({ default: m.GuideDialog })));

const MAX_FILE_BYTES = 100 * 1024 * 1024;

/**
 * Runs JSON parsing/analysis and search on a single Web Worker so large files never stall the UI.
 * Sequence ids ensure late replies from superseded edits or queries are ignored.
 */
function useDataWorker() {
  const text = useStore((s) => s.text);
  const analysis = useStore((s) => s.analysis);
  const search = useStore((s) => s.search);
  const worker = useRef<Worker | null>(null);
  const analyzeSeq = useRef(0);
  const searchSeq = useRef(0);

  useEffect(() => {
    const w = new AnalyzeWorker();
    w.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data;
      if (msg.type === 'analyze') {
        if (msg.id === analyzeSeq.current) useStore.getState().setResult(msg.result);
      } else if (msg.type === 'search') {
        if (msg.id === searchSeq.current) {
          useStore.getState().setHits(msg.outcome.hits, msg.outcome.total, msg.outcome.error);
        }
      }
    };
    w.onerror = () => {
      useStore.getState().setResult({
        ok: false,
        error: { message: 'The background parser stopped unexpectedly. Try a smaller file or reload the page.' },
      });
      toast({
        tone: 'error',
        title: 'Parser error',
        body: 'The background worker ran out of memory or stopped. Try a smaller JSON file.',
      });
    };
    worker.current = w;
    return () => w.terminate();
  }, []);

  useEffect(() => {
    const fresh = useStore.getState().freshLoad;
    // New documents are read right away; typing waits for a short pause.
    const delay = fresh ? 0 : text.length > 1_000_000 ? 700 : 300;
    const t = window.setTimeout(() => {
      analyzeSeq.current++;
      useStore.getState().setParsing();
      worker.current?.postMessage({ type: 'analyze', id: analyzeSeq.current, text } satisfies WorkerRequest);
    }, delay);
    return () => window.clearTimeout(t);
  }, [text]);

  useEffect(() => {
    const { setHits } = useStore.getState();
    if (!analysis || !search.query.trim()) {
      searchSeq.current++;
      setHits([], 0, null);
      return;
    }
    const t = window.setTimeout(() => {
      searchSeq.current++;
      worker.current?.postMessage({ type: 'search', id: searchSeq.current, search } satisfies WorkerRequest);
    }, 120);
    return () => window.clearTimeout(t);
  }, [analysis, search]);
}

function EditorFallback({ width, compact }: { width: number; compact: boolean }) {
  return (
    <aside
      className="pane flex min-h-0 shrink-0 flex-col items-center justify-center gap-2 bg-panel text-xs text-muted"
      style={compact ? { width: '100%', height: '100%' } : { width }}
      aria-busy="true"
    >
      <Loader2 size={16} className="animate-spin text-accent" />
      <span>Loading editor…</span>
    </aside>
  );
}

/** Open the Search tab and put the cursor in its box. */
function focusSearch() {
  const st = useStore.getState();
  st.setTab('search');
  st.showPanel('side', true);
  // The panel or drawer may only just be mounting: retry for a moment until the box exists.
  let tries = 0;
  const go = () => {
    const el = document.getElementById('search-input') as HTMLInputElement | null;
    if (el) {
      el.focus();
      el.select();
    } else if (tries++ < 10) window.setTimeout(go, 30);
  };
  requestAnimationFrame(go);
}

/** Below 1024px the editor and side panel become drawers that slide over the map. */
function useCompactLayout() {
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const medium = window.matchMedia(`(max-width: ${MEDIUM_WIDTH - 1}px)`);
    const apply = () => useStore.getState().setCompact(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    medium.addEventListener('change', apply);
    return () => {
      mq.removeEventListener('change', apply);
      medium.removeEventListener('change', apply);
    };
  }, []);
}

let welcomed = false;

/** First visit: offer the tour. After an update: point to what's new. Runs once per page load. */
function useWelcome() {
  useEffect(() => {
    if (welcomed) return;
    // The flag is set inside the timer so React's dev double-run of effects can't swallow it.
    const t = window.setTimeout(() => {
      if (welcomed) return;
      welcomed = true;
      const { layout, setLayout, setTour, openGuide } = useStore.getState();
      if (!layout.tourSeen) {
        toast(
          {
            tone: 'info',
            title: 'New here? Take a 1-minute tour',
            body: 'See how to read the map, search, and ask AI.',
            action: { label: 'Start tour', run: () => setTour(true) },
          },
          15000,
        );
        setLayout({ tourSeen: true, seenVersion: APP_VERSION });
      } else if (layout.seenVersion !== APP_VERSION) {
        toast(
          {
            tone: 'info',
            title: `Updated to v${APP_VERSION}`,
            body: 'See what changed in this version.',
            action: { label: "What's new", run: () => openGuide('new') },
          },
          10000,
        );
        setLayout({ seenVersion: APP_VERSION });
      }
    }, 900);
    return () => window.clearTimeout(t);
  }, []);
}

export function App() {
  useDataWorker();
  useCompactLayout();
  const layout = useStore((s) => s.layout);
  const setLayout = useStore((s) => s.setLayout);
  const settingsOpen = useStore((s) => s.settingsOpen);
  const guideOpen = useStore((s) => s.guide !== null);
  useWelcome();
  const compact = useStore((s) => s.compact);
  const drawer = useStore((s) => s.drawer);
  const showPanel = useStore((s) => s.showPanel);
  const [dragging, setDragging] = useState(false);
  const openFile = useCallback((f: File) => {
    if (f.size > MAX_FILE_BYTES) {
      toast({ tone: 'error', title: 'File is too large', body: `${f.name} is over 100 MB. Split it into smaller files and open one at a time.` });
      return;
    }
    f.text()
      .then((t) => {
        useStore.getState().setText(t, 'load');
        toast({ tone: 'success', title: `Opened ${f.name}`, body: formatBytes(f.size) });
      })
      .catch(() => toast({ tone: 'error', title: `Couldn't read ${f.name}`, body: 'Check that it is a text file and try again.' }));
  }, []);

  // Ctrl/Cmd+F or "/" jumps to the app's search instead of the browser's.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing =
        e.target instanceof Element && e.target.closest('input, textarea, select, .cm-editor, [contenteditable="true"]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        focusSearch();
      } else if (e.key === '?' && !typing) {
        e.preventDefault();
        const st = useStore.getState();
        if (!st.settingsOpen && !st.tourOn) st.openGuide();
      } else if (e.key === '/' && !typing) {
        e.preventDefault();
        focusSearch();
      } else if (e.key === 'Escape' && useStore.getState().drawer && !useStore.getState().settingsOpen) {
        useStore.setState({ drawer: null });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div
      className="flex h-full flex-col bg-bg text-ink"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files') && !settingsOpen) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (settingsOpen) return;
        const f = e.dataTransfer.files[0];
        if (f) openFile(f);
      }}
    >
      <TopBar onFile={openFile} onSearch={focusSearch} />
      <div className="app-body relative flex min-h-0 flex-1 overflow-hidden">
        {!compact && layout.editorOpen && (
          <>
            <Suspense fallback={<EditorFallback width={layout.editorWidth} compact={false} />}>
              <EditorPanel />
            </Suspense>
            <Resizer
              label="Resize editor"
              width={layout.editorWidth}
              min={260}
              max={760}
              sign={1}
              defaultWidth={380}
              onChange={(editorWidth) => setLayout({ editorWidth })}
            />
          </>
        )}
        <main className="pane pane-map relative min-w-0 flex-1">
          <GraphView />
        </main>
        {!compact && layout.sideOpen && (
          <>
            <Resizer
              label="Resize side panel"
              width={layout.sideWidth}
              min={300}
              max={620}
              sign={-1}
              defaultWidth={360}
              onChange={(sideWidth) => setLayout({ sideWidth })}
            />
            <SidePanel />
          </>
        )}
        {compact && drawer && <div className="backdrop" onClick={() => showPanel(drawer, false)} aria-hidden="true" />}
        {compact && drawer === 'editor' && (
          <div className="drawer drawer-left" role="dialog" aria-label="JSON editor">
            <Suspense fallback={<EditorFallback width={layout.editorWidth} compact />}>
              <EditorPanel />
            </Suspense>
          </div>
        )}
        {compact && drawer === 'side' && (
          <div className="drawer drawer-right" role="dialog" aria-label="Side panel">
            <SidePanel />
          </div>
        )}
      </div>
      <StatusBar />
      <Toaster />
      <Suspense fallback={null}>
        {settingsOpen && <SettingsDialog />}
        {guideOpen && <GuideDialog />}
      </Suspense>
      <Tour />
      {dragging && (
        <div className="pointer-events-none fixed inset-3 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-accent-soft/85">
          <p className="flex items-center gap-2 text-lg font-semibold text-accent">
            <FileJson size={22} /> Drop to open this JSON file
          </p>
        </div>
      )}
    </div>
  );
}
