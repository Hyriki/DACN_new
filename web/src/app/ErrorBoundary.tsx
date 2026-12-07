import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '../ui';

// The last net under the whole app: a screen that throws while drawing shows this page, with a way
// out, instead of a blank window. The error itself goes to the console.

interface State { error: Error | null }

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('The UI failed while drawing a screen:', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const home = () => {
      window.location.hash = '/';
      window.location.reload();
    };
    return (
      <div role="alert" className="grid h-full place-content-center gap-3 p-10 text-ink">
        <p className="m-0 font-semibold text-bad">Something went wrong while drawing this page.</p>
        <p className="m-0 max-w-[60ch] break-words font-mono text-meta text-ink-2">{error.message}</p>
        <div className="flex gap-2">
          <Button variant="accent" onClick={() => window.location.reload()}>Reload</Button>
          <Button onClick={home}>Go home</Button>
        </div>
      </div>
    );
  }
}
