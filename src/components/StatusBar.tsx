import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { useStore } from '../store';
import { formatBytes } from '../lib/analyze';
import { APP_VERSION } from '../lib/version';

export function StatusBar() {
  const status = useStore((s) => s.status);
  const error = useStore((s) => s.error);
  const analysis = useStore((s) => s.analysis);
  const s = analysis?.stats;

  return (
    <footer className="statusbar">
      <div className="flex min-w-0 items-center gap-3">
        {status === 'ready' && (
          <span className="sb-pill sb-ok">
            <CheckCircle2 size={12} /> Valid JSON
          </span>
        )}
        {status === 'error' && (
          <span className="sb-pill sb-bad min-w-0">
            <AlertCircle size={12} className="shrink-0" />
            <span className="truncate">
              {error?.line ? `Error on line ${error.line}` : 'Invalid JSON'}
              {analysis ? ' · showing last valid version' : ''}
            </span>
          </span>
        )}
        {status === 'parsing' && (
          <span className="sb-pill">
            <Loader2 size={12} className="animate-spin" /> Reading…
          </span>
        )}
        {s && (
          <span className="tabular hidden truncate md:inline">
            {formatBytes(s.bytes)} · {(s.objects + s.arrays).toLocaleString()} containers ·{' '}
            {(s.strings + s.numbers + s.booleans + s.nulls).toLocaleString()} values · depth {s.maxDepth}
          </span>
        )}
      </div>
      <button className="sb-version" onClick={() => useStore.getState().openGuide('new')} title="What's new in this version">
        v{APP_VERSION}
      </button>
    </footer>
  );
}
