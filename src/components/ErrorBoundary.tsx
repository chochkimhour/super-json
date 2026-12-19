import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { SAMPLES } from '../lib/samples';
import { useStore } from '../store';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/** Catches unexpected render errors so users get a clean recovery path instead of a blank screen. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Super JSON render error:', error, info.componentStack);
  }

  private retry = () => {
    this.setState({ error: null });
  };

  private resetDocument = () => {
    useStore.getState().setText(SAMPLES[0].text, 'load');
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="flex h-full w-full items-center justify-center bg-bg p-6 text-ink">
        <div className="w-full max-w-md rounded-2xl border border-line bg-panel p-6 shadow-lg">
          <div className="mb-3 flex items-center gap-2.5 text-danger">
            <AlertTriangle size={20} aria-hidden="true" />
            <h1 className="text-base font-semibold text-ink">Something went wrong</h1>
          </div>
          <p className="mb-4 text-sm leading-relaxed text-muted">
            Super JSON hit an unexpected display error. Your API keys and theme preferences are safe.
          </p>
          <pre className="mb-5 max-h-28 overflow-auto rounded-lg border border-line bg-sunken p-2.5 font-mono text-xs text-muted">
            {error.message || 'Unknown error'}
          </pre>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={this.retry}>
              <RotateCcw size={14} /> Try again
            </button>
            <button type="button" className="btn btn-ghost" onClick={this.resetDocument}>
              Load sample data
            </button>
          </div>
        </div>
      </div>
    );
  }
}
