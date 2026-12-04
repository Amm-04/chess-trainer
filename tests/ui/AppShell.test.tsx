import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import AppShell from '../../src/ui/shell/AppShell';

afterEach(cleanup);

describe('AppShell', () => {
  test('renders the main nav with Play, Library, Account and Settings', () => {
    render(<AppShell page={{ name: 'play' }} navigate={() => {}}><p>content</p></AppShell>);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const labels = within(nav).getAllByRole('button').map(b => b.textContent?.trim());
    expect(labels).toEqual(['Play', 'Library', 'Account', 'Settings']);
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  test('clicking Account navigates to the account page', () => {
    const navigate = vi.fn();
    render(<AppShell page={{ name: 'play' }} navigate={navigate}><p>content</p></AppShell>);
    fireEvent.click(screen.getByRole('button', { name: 'Account' }));
    expect(navigate).toHaveBeenCalledWith({ name: 'account' });
  });

  test('marks the current page link with aria-current="page"', () => {
    render(<AppShell page={{ name: 'library' }} navigate={() => {}}><p>content</p></AppShell>);
    expect(screen.getByRole('button', { name: 'Library' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Play' })).not.toHaveAttribute('aria-current');
  });

  test('a review page highlights Library, its parent section', () => {
    render(<AppShell page={{ name: 'review', gameId: 'g1' }} navigate={() => {}}><p>content</p></AppShell>);
    expect(screen.getByRole('button', { name: 'Library' })).toHaveAttribute('aria-current', 'page');
  });

  test('renders the status slot', () => {
    render(<AppShell page={{ name: 'play' }} navigate={() => {}} status={<span>Analysing 3 games</span>}><p>c</p></AppShell>);
    expect(screen.getByText('Analysing 3 games')).toBeInTheDocument();
  });

  test('sets the document title per page', () => {
    const { rerender } = render(<AppShell page={{ name: 'play' }} navigate={() => {}}><p>c</p></AppShell>);
    expect(document.title).toBe('Play · Chess Trainer');
    rerender(<AppShell page={{ name: 'review', gameId: 'g1' }} navigate={() => {}}><p>c</p></AppShell>);
    expect(document.title).toBe('Review · Chess Trainer');
  });

  test('the shortcuts button opens the list', () => {
    const onShortcuts = vi.fn();
    render(<AppShell page={{ name: 'play' }} navigate={() => {}} onShortcuts={onShortcuts}><p>c</p></AppShell>);
    fireEvent.click(screen.getByRole('button', { name: /Keyboard shortcuts/ }));
    expect(onShortcuts).toHaveBeenCalled();
  });
});
