import { useMemo, useRef } from 'react';
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { json } from '@codemirror/lang-json';
import { EditorView } from '@codemirror/view';
import { AlertCircle, Braces, Check, Copy, Eraser, Minimize2, X } from 'lucide-react';
import { useStore } from '../store';
import { useCopy } from './ui';
import { toast } from '../lib/toast';
import { formatBytes } from '../lib/analyze';

export function EditorPanel() {
  const text = useStore((s) => s.text);
  const status = useStore((s) => s.status);
  const error = useStore((s) => s.error);
  const analysis = useStore((s) => s.analysis);
  const theme = useStore((s) => s.theme);
  const width = useStore((s) => (s.compact ? undefined : s.layout.editorWidth));
  const setText = useStore((s) => s.setText);
  const showPanel = useStore((s) => s.showPanel);
  const compact = useStore((s) => s.compact);
  const [copy, copied] = useCopy();
  const ref = useRef<ReactCodeMirrorRef>(null);
  const extensions = useMemo(() => [json(), EditorView.contentAttributes.of({ 'aria-label': 'JSON input' })], []);

  const reformat = (indent: number | undefined) => {
    try {
      const next = JSON.stringify(JSON.parse(text), null, indent);
      setText(next);
      toast({
        tone: 'success',
        title: indent ? 'Formatted' : 'Minified',
        body: `${formatBytes(new Blob([text]).size)} → ${formatBytes(new Blob([next]).size)}`,
      });
    } catch {
      /* invalid JSON: the error box already explains it */
    }
  };

  const goToError = () => {
    const view = ref.current?.view;
    if (!view || !error?.line) return;
    const line = view.state.doc.line(Math.min(error.line, view.state.doc.lines));
    const pos = Math.min(line.from + Math.max(0, (error.column ?? 1) - 1), line.to);
    view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
    view.focus();
  };

  const invalid = status === 'error';
  const size = useMemo(() => formatBytes(new Blob([text]).size), [text]);

  return (
    <aside className="pane pane-left flex shrink-0 flex-col" style={{ width }}>
      <div className="panel-head">
        <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold whitespace-nowrap text-ink">
          <span className="ed-icon" aria-hidden="true">
            <Braces size={12} />
          </span>
          JSON
          {text && <span className="tabular truncate text-[11px] font-normal text-subtle">{size}</span>}
        </span>
        <div className="flex-1" />
        <div className="flex shrink-0 items-center gap-0.5">
          <button className="btn btn-sm" onClick={() => reformat(2)} disabled={invalid} title="Format with indentation">
            <Braces size={13} /> Format
          </button>
          <button
            className="btn btn-ghost btn-sm icon-btn"
            onClick={() => reformat(undefined)}
            disabled={invalid}
            aria-label="Minify"
            title="Minify (remove whitespace)"
          >
            <Minimize2 size={14} />
          </button>
          <button
            className="btn btn-ghost btn-sm icon-btn"
            onClick={() => copy(text)}
            disabled={!text}
            aria-label="Copy all JSON"
            title={copied ? 'Copied' : 'Copy all'}
          >
            {copied ? <Check size={14} className="text-ok" /> : <Copy size={14} />}
          </button>
          <button
            className="btn btn-ghost btn-sm icon-btn"
            onClick={() => {
              const before = text;
              if (!before.trim()) return;
              setText('', 'load');
              toast({ tone: 'info', title: 'Editor cleared', action: { label: 'Undo', run: () => setText(before, 'load') } });
            }}
            disabled={!text}
            aria-label="Clear editor"
            title="Clear"
          >
            <Eraser size={14} />
          </button>
          {compact && (
            <button className="btn btn-ghost btn-sm icon-btn" onClick={() => showPanel('editor', false)} aria-label="Close editor" title="Close">
              <X size={14} />
            </button>
          )}
        </div>
      </div>
      <div className="min-h-0 flex-1">
        <CodeMirror
          ref={ref}
          value={text}
          onChange={(v) => setText(v)}
          theme={theme}
          height="100%"
          extensions={extensions}
          basicSetup={{ foldGutter: true, highlightActiveLine: true, autocompletion: false }}
          style={{ height: '100%' }}
          placeholder="Paste JSON here"
        />
      </div>
      {invalid && error && (
        <div className="editor-error" role="alert">
          <p className="flex items-start gap-1.5">
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
            <span>
              {error.line ? <b>Line {error.line}, column {error.column}: </b> : null}
              {error.message}
            </span>
          </p>
          <div className="flex items-center gap-2">
            {error.line && (
              <button className="btn btn-sm" onClick={goToError}>
                Go to error
              </button>
            )}
            {analysis && <span className="text-muted">The map shows the last valid version.</span>}
          </div>
        </div>
      )}
    </aside>
  );
}
