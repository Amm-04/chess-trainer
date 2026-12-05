import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { lazy, Suspense } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import PageErrorBoundary from '../../src/ui/shell/PageErrorBoundary';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function Shell({ children, pageKey = 'a', onReload }: { children: React.ReactNode; pageKey?: string; onReload?: () => void }) {
  return (
    <div>
      <nav aria-label="Main">nav</nav>
      <PageErrorBoundary resetKey={pageKey} onReload={onReload}>{children}</PageErrorBoundary>
    </div>
  );
}

describe('PageErrorBoundary', () => {
  test('a lazy page whose chunk fails to load shows the error state inside the shell', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {}); // React reports the caught error
    const Broken = lazy(() => Promise.reject(new Error('Failed to fetch dynamically imported module')));
    const onReload = vi.fn();
    render(<Shell onReload={onReload}><Suspense fallback={<p>loading</p>}><Broken /></Suspense></Shell>);
    expect(await screen.findByText("Couldn't load this page")).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  test('navigating to another page clears the error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Broken = lazy(() => Promise.reject(new Error('chunk')));
    const { rerender } = render(<Shell pageKey="a"><Suspense fallback={null}><Broken /></Suspense></Shell>);
    await screen.findByText("Couldn't load this page");
    rerender(<Shell pageKey="b"><p>other page</p></Shell>);
    expect(screen.getByText('other page')).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load this page")).not.toBeInTheDocument();
  });

  test("vite:preloadError is handled: default prevented and the same state shown", () => {
    render(<Shell><p>page</p></Shell>);
    const e = new Event('vite:preloadError', { cancelable: true });
    act(() => { window.dispatchEvent(e); });
    expect(e.defaultPrevented).toBe(true);
    expect(screen.getByText("Couldn't load this page")).toBeInTheDocument();
    expect(screen.queryByText('page')).not.toBeInTheDocument();
  });
});
