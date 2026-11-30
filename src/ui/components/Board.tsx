import { Chess, type Square } from 'chess.js';
import { useMemo, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import type { Arrow } from '../../explain/types';

export type Highlight = 'played' | 'best' | 'mistake';

export const ARROW_COLORS: Record<Arrow['kind'], string> = {
  played: '#e5484d',
  best: '#30a46c',
  reply: '#f76b15',
};

const HIGHLIGHT_COLORS: Record<Highlight, string> = {
  played: 'rgba(229, 72, 77, 0.45)',
  best: 'rgba(48, 164, 108, 0.45)',
  mistake: 'rgba(247, 107, 21, 0.5)',
};

const PROMOTIONS = [
  { piece: 'q', label: 'Queen', symbol: '♛' },
  { piece: 'r', label: 'Rook', symbol: '♜' },
  { piece: 'b', label: 'Bishop', symbol: '♝' },
  { piece: 'n', label: 'Knight', symbol: '♞' },
] as const;

export interface BoardProps {
  fen: string;
  orientation: 'white' | 'black';
  arrows?: Arrow[];
  highlights?: Partial<Record<Square, Highlight>>;
  onMove?: (from: string, to: string, promotion?: string) => boolean;
  draggable?: boolean;
}

/** True when moving from -> to is a legal pawn promotion in this position. */
export function isPromotion(fen: string, from: string, to: string): boolean {
  try {
    return new Chess(fen).moves({ verbose: true }).some(m => m.from === from && m.to === to && m.promotion);
  } catch {
    return false;
  }
}

export default function Board({ fen, orientation, arrows, highlights, onMove, draggable = true }: BoardProps) {
  const [pendingMove, setPending] = useState<{ from: string; to: string; fen: string } | null>(null);
  // A pending promotion belongs to one position; drop it when the position changes.
  const pending = pendingMove?.fen === fen ? pendingMove : null;

  const squareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    for (const [sq, kind] of Object.entries(highlights ?? {})) {
      styles[sq] = { backgroundColor: HIGHLIGHT_COLORS[kind] };
    }
    return styles;
  }, [highlights]);

  const boardArrows = useMemo(
    () => (arrows ?? []).map(a => ({ startSquare: a.from, endSquare: a.to, color: ARROW_COLORS[a.kind] })),
    [arrows],
  );

  const choose = (promotion: string) => {
    const p = pending;
    setPending(null);
    if (p) onMove?.(p.from, p.to, promotion);
  };

  return (
    <div className="board" data-testid="board">
      <Chessboard
        options={{
          position: fen,
          boardOrientation: orientation,
          allowDragging: draggable && !pending,
          arrows: boardArrows,
          squareStyles,
          allowDrawingArrows: false,
          animationDurationInMs: 150,
          darkSquareStyle: { backgroundColor: '#6f8f72' },
          lightSquareStyle: { backgroundColor: '#e8edd9' },
          onPieceDrop: ({ sourceSquare, targetSquare }) => {
            if (!onMove || !targetSquare) return false;
            if (isPromotion(fen, sourceSquare, targetSquare)) {
              setPending({ from: sourceSquare, to: targetSquare, fen });
              return false;
            }
            return onMove(sourceSquare, targetSquare);
          },
        }}
      />
      {pending && (
        <div className="promotion" role="dialog" aria-label="Choose promotion piece">
          <p>Promote to</p>
          <div className="promotion-choices">
            {PROMOTIONS.map(p => (
              <button key={p.piece} type="button" onClick={() => choose(p.piece)} aria-label={p.label}>
                <span aria-hidden="true">{p.symbol}</span>
                {p.label}
              </button>
            ))}
          </div>
          <button type="button" className="link" onClick={() => setPending(null)}>Cancel</button>
        </div>
      )}
    </div>
  );
}
