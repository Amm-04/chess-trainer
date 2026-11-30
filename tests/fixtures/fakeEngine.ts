import type { AnalyseOptions, Engine } from '../../src/engine/engine';
import type { EngineLine } from '../../src/analysis/types';

/** Engine that answers from a fixed fen -> lines map and records every call. */
export class FakeEngine implements Engine {
  calls: { fen: string; opts: AnalyseOptions }[] = [];
  constructor(private lines: Map<string, EngineLine[]>) {}

  async analyse(fen: string, opts: AnalyseOptions, _onUpdate?: (l: EngineLine[]) => void,
                signal?: AbortSignal): Promise<EngineLine[]> {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    this.calls.push({ fen, opts });
    const lines = this.lines.get(fen);
    if (!lines) throw new Error(`FakeEngine: unknown FEN ${fen}`);
    return lines;
  }
  async bestMove(fen: string, opts: AnalyseOptions, signal?: AbortSignal): Promise<string | null> {
    const lines = await this.analyse(fen, opts, undefined, signal);
    return lines[0]?.pv[0] ?? null;
  }
  setOption(): void {}
  newGame(): void {}
  dispose(): void {}
}
