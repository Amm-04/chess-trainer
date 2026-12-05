import type { Explanation } from '../explain/types';

export type Color = 'w' | 'b';
/** White's POV; matedSide only on a checkmated position. */
export interface Eval { cp?: number; mate?: number; matedSide?: Color }
/** pv in UCI; eval from White's POV. */
export interface EngineLine { multipv: number; depth: number; eval: Eval; pv: string[] }
export type MoveLabel = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface AnalyzedMove {
  ply: number; color: Color; san: string; uci: string;
  fenBefore: string; fenAfter: string;
  evalBefore: Eval; evalAfter: Eval;
  bestLines: EngineLine[];   // from fenBefore, MultiPV order
  replyLine?: EngineLine;    // best line from fenAfter (absent if game over)
  label: MoveLabel; winLoss: number; missedWin: boolean;
  explanation?: Explanation;
}

export interface GameAnalysis {
  gameId: string; depth: number; version: number; complete: boolean;
  /** The side analysed as the user (absent in analyses saved before this field existed). */
  userColor?: Color | null;
  moves: AnalyzedMove[];
  accuracy: Record<Color, number>;
  counts: Record<Color, Record<MoveLabel, number>>;
}

export const ANALYSIS_VERSION = 3;
/** Depth of the background analyzer's analyses. */
export const BACKGROUND_DEPTH = 12;
