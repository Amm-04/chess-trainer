import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ProfileCard, type ProfileState } from '../../../src/ui/account/ProfileCard';

afterEach(cleanup);

const state: ProfileState = {
  loading: false, refreshing: false, refresh: vi.fn(),
  data: { profile: { site: 'chess.com', username: 'bob', url: 'https://example.test/bob', avatarUrl: 'https://example.test/a.png', ratings: [], fetchedAt: Date.now() } },
};

describe('ProfileCard', () => {
  test('the avatar sends no referrer, loads lazily and falls back to the initial', () => {
    const { container } = render(<ProfileCard site="chess.com" username="bob" state={state} />);
    const img = container.querySelector('img')!;
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(img).toHaveAttribute('loading', 'lazy');
    fireEvent.error(img);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('B')).toBeInTheDocument();
  });
});
