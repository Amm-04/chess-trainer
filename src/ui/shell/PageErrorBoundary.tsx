import { Component, type ReactNode } from 'react';
import { EmptyState } from '../kit/EmptyState';

interface Props {
  children: ReactNode;
  /** The current page: navigating elsewhere clears the error. */
  resetKey: unknown;
  /** Defaults to reloading the app (a redeploy replaces the hashed chunks; a reload fetches the new ones). */
  onReload?: () => void;
}

/**
 * Catches a page that fails to render, typically a lazy chunk that no longer loads, and shows a
 * reload prompt in place of the page; the shell and navigation around it stay mounted.
 * Also handles Vite's `vite:preloadError` (a failed chunk preload) the same way.
 */
export default class PageErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  private onPreloadError = (e: Event) => {
    e.preventDefault(); // handled here; Vite would rethrow it otherwise
    this.setState({ failed: true });
  };

  componentDidMount() {
    window.addEventListener('vite:preloadError', this.onPreloadError);
  }

  componentWillUnmount() {
    window.removeEventListener('vite:preloadError', this.onPreloadError);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.failed && !Object.is(prev.resetKey, this.props.resetKey)) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const reload = this.props.onReload ?? (() => location.reload());
    return (
      <div role="alert" className="mx-auto w-full max-w-xl px-4 py-10">
        <EmptyState title="Couldn't load this page"
          body={<p>The app may have been updated since you opened it. Reloading usually fixes this.</p>}
          action={{ label: 'Reload', onClick: reload }} />
      </div>
    );
  }
}
