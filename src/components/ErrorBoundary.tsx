/**
 * Last-resort error boundary.
 *
 * A crash in one view must not leave the user staring at a blank page with no
 * idea whether their saved work survived. The message says explicitly that
 * local data is still on disk, and offers a reload.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep the console message actionable for local debugging.
    console.error('[OPEN TRACE] render error', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ maxWidth: 620, margin: '12vh auto', padding: 24 }}>
          <div className="card">
            <div className="card-body">
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                <AlertTriangle size={18} color="var(--signal-700)" />
                <div>
                  <h1 style={{ fontSize: 19, marginBottom: 6 }}>Something went wrong</h1>
                  <p className="inline-note">
                    The view failed to render. Your locally saved projects are still in this browser's
                    storage — reloading will bring them back. If it keeps happening, export a JSON backup
                    and reload.
                  </p>
                  <pre
                    className="note-box mono"
                    style={{ marginTop: 12, maxHeight: 160, overflow: 'auto', fontSize: 10.5 }}
                  >
                    {this.state.error.message}
                  </pre>
                  <div className="toolbar" style={{ marginTop: 14 }}>
                    <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
                      Reload the app
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => this.setState({ error: null })}
                    >
                      Try again
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
