import { Upload } from 'lucide-react';
import { Logo } from './Logo';
import { useStore } from '../store';
import { SAMPLES } from '../lib/samples';

export function EmptyState() {
  const setText = useStore((s) => s.setText);
  const showPanel = useStore((s) => s.showPanel);
  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="empty-card">
        <Logo size={56} className="logo" />
        <div className="text-center">
          <h2 className="text-lg font-semibold text-balance text-ink">See your JSON as a map</h2>
          <p className="mt-1 text-sm text-muted">Drop a .json file anywhere, paste into the editor, or start with an example.</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <button className="btn btn-primary" onClick={() => document.getElementById('file-input')?.click()}>
            <Upload size={15} /> Open file
          </button>
          <button
            className="btn"
            onClick={() => {
              showPanel('editor', true);
              window.setTimeout(() => (document.querySelector('.cm-content') as HTMLElement | null)?.focus(), 50);
            }}
          >
            Paste JSON
          </button>
        </div>
        <div className="flex flex-col items-center gap-2">
          <span className="text-xs text-muted">Examples</span>
          <div className="flex flex-wrap justify-center gap-1.5">
            {SAMPLES.map((s) => (
              <button key={s.id} className="chip" onClick={() => setText(s.text, 'load')}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
