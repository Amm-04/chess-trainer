import { Chess, type Square } from 'chess.js';
import { useMemo, useState } from 'react';
import { Chessboard, type PieceRenderObject } from 'react-chessboard';
import { checkedKingSquare, legalTargets } from '../../chess/boardState';
import type { Arrow } from '../../explain/types';
import { useSettings } from '../../storage/SettingsContext';
import { BOARD_THEMES, pieceUrl } from '../theme/boardThemes';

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

const LAST_MOVE_COLOR = 'rgba(255, 213, 79, 0.4)';
const SELECTED_COLOR = 'rgba(80, 140, 255, 0.5)';
const CHECK_GLOW = 'radial-gradient(circle, rgba(229, 72, 77, 0.95) 0%, rgba(229, 72, 77, 0.6) 35%, rgba(229, 72, 77, 0) 75%)';
const DOT = 'radial-gradient(circle, rgba(20, 20, 20, 0.28) 22%, transparent 24%)';
const RING = 'radial-gradient(circle, transparent 60%, rgba(20, 20, 20, 0.28) 62%)';
const PIECE_CODES = ['w', 'b'].flatMap(c => ['P', 'N', 'B', 'R', 'Q', 'K'].map(p => c + p));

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
  lastMove?: { from: Square; to: Square };
}

/** True when moving from -> to is a legal pawn promotion in this position. */
export function isPromotion(fen: string, from: string, to: string): boolean {
  try {
    return new Chess(fen).moves({ verbose: true }).some(m => m.from === from && m.to === to && m.promotion);
  } catch {
    return false;
  }
}

export default function Board({ fen, orientation, arrows, highlights, onMove, draggable = true, lastMove }: BoardProps) {
  const [settings] = useSettings();
  const theme = BOARD_THEMES[settings.boardTheme];
  const [selection, setSelection] = useState<{ square: Square; fen: string } | null>(null);
  const [pendingMove, setPending] = useState<{ from: string; to: string; fen: string } | null>(null);
  // A pending promotion belongs to one position; drop it when the position changes.
  const pending = pendingMove?.fen === fen ? pendingMove : null;

  // A selection belongs to one position, like a pending promotion.
  const selected = selection?.fen === fen ? selection.square : null;
  const targets = useMemo(() => (selected ? legalTargets(fen, selected) : []), [fen, selected]);
  const checked = useMemo(() => checkedKingSquare(fen), [fen]);

  const pieces = useMemo(() => {
    const out: PieceRenderObject = {};
    for (const code of PIECE_CODES) {
      out[code] = props => (
        <img src={pieceUrl(settings.pieceSet, code)} alt="" draggable={false}
          style={{ width: '100%', height: '100%', ...props?.svgStyle }} />
      );
    }
    return out;
  }, [settings.pieceSet]);

  // Precedence, lowest to highest: last move, analysis highlights, selection/targets, check glow.
  const squareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    const add = (sq: string, style: React.CSSProperties) => { styles[sq] = { ...styles[sq], ...style }; };
    if (lastMove) {
      add(lastMove.from, { backgroundColor: LAST_MOVE_COLOR });
      add(lastMove.to, { backgroundColor: LAST_MOVE_COLOR });
    }
    for (const [sq, kind] of Object.entries(highlights ?? {})) add(sq, { backgroundColor: HIGHLIGHT_COLORS[kind] });
    if (selected) {
      add(selected, { backgroundColor: SELECTED_COLOR });
      if (settings.showLegalMoves) {
        for (const t of targets) add(t.square, { backgroundImage: t.capture ? RING : DOT });
      }
    }
    if (checked) add(checked, { backgroundImage: CHECK_GLOW });
    return styles;
  }, [lastMove, highlights, selected, targets, checked, settings.showLegalMoves]);

  const boardArrows = useMemo(
    () => (arrows ?? []).map(a => ({ startSquare: a.from, endSquare: a.to, color: ARROW_COLORS[a.kind] })),
    [arrows],
  );

  const choose = (promotion: string) => {
    const p = pending;
    setPending(null);
    if (p) onMove?.(p.from, p.to, promotion);
  };

  const attempt = (from: string, to: string): boolean => {
    if (!onMove) return false;
    if (isPromotion(fen, from, to)) {
      setPending({ from, to, fen });
      return false;
    }
    return onMove(from, to);
  };

  const onSquareClick = ({ piece, square }: { piece: { pieceType: string } | null; square: string }) => {
    if (!onMove || !draggable || pending) return;
    const sq = square as Square;
    if (selected && targets.some(t => t.square === sq)) {
      setSelection(null);
      attempt(selected, sq);
      return;
    }
    const mine = piece && piece.pieceType[0] === fen.split(' ')[1];
    if (mine && sq !== selected && legalTargets(fen, sq).length > 0) setSelection({ square: sq, fen });
    else setSelection(null);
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
          darkSquareStyle: { backgroundColor: theme.dark },
          lightSquareStyle: { backgroundColor: theme.light },
          pieces,
          onSquareClick,
          onPieceDrop: ({ sourceSquare, targetSquare }) => {
            setSelection(null);
            if (!targetSquare) return false;
            return attempt(sourceSquare, targetSquare);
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
