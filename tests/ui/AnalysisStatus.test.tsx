import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { AnalyzerStatus } from '../../src/analysis/backgroundAnalyzer';
import AnalysisStatus, { hasAnalysisStatus } from '../../src/ui/shell/AnalysisStatus';

const st = (p: Partial<AnalyzerStatus>): AnalyzerStatus => ({ state: 'done', done: 3, total: 3, skipped: 0, ...p });
const noop = () => {};

afterEach(cleanup);

describe('AnalysisStatus', () => {
  test('hidden when done with nothing skipped or idle; shown while working', () => {
    expect(hasAnalysisStatus(st({}), true)).toBe(false);
    expect(hasAnalysisStatus(st({ state: 'idle' }), true)).toBe(false);
    expect(hasAnalysisStatus(st({ state: 'running', done: 1 }), true)).toBe(true);
    expect(hasAnalysisStatus(st({ state: 'paused', done: 1 }), false)).toBe(false);
  });

  test('says how many games could not be analysed when done', () => {
    const s = st({ done: 1, skipped: 2 });
    expect(hasAnalysisStatus(s, true)).toBe(true);
    render(<AnalysisStatus status={s} pause={noop} resume={noop} />);
    expect(screen.getByText("2 games couldn't be analysed")).toBeInTheDocument();
  });

  test('shows progress and the storage error', () => {
    const { rerender } = render(<AnalysisStatus status={st({ state: 'running', done: 12, total: 48 })} pause={noop} resume={noop} />);
    expect(screen.getByRole('progressbar', { name: 'Background analysis' })).toHaveAttribute('aria-valuenow', '12');
    expect(screen.getByText(/12 \/ 48/)).toBeInTheDocument();
    rerender(<AnalysisStatus status={st({ state: 'error', error: "Couldn't save analyses — storage may be full." })}
      pause={noop} resume={noop} />);
    expect(screen.getByText(/storage may be full/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
