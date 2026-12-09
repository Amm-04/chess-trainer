import { Chess, type Square } from 'chess.js';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type { Dests, Key } from 'chessground/types';
import 'chessground/assets/chessground.base.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Arrow } from '../../explain/types';
import type { PieceSetId } from '../../storage/settings';
import { useSettings } from '../../storage/SettingsContext';
import { BOARD_THEMES, pieceUrl } from '../theme/boardThemes';

/*
 * The board is chessground, lichess's own board: it gives lichess's animations, drag
 * (with legal-move dots while a piece is held), click-to-move, premoves and right-click
 * arrows and circles. This component keeps chess rules in chess.js and the parent's `fen`
 * as the source of truth; chessground only shows it and reports moves.
 */

export type Highlight = 'played' | 'best' | 'mistake' | 'hint';

export const ARROW_COLORS: Record<Arrow['kind'], string> = {
  played: '#e5484d',
  best: '#30a46c',
  reply: '#f76b15',
  hint: '#3e63dd',
  threat: '#f76b15',
};

const BRUSHES = {
  // Analysis arrows.
  played: { key: 'pl', color: ARROW_COLORS.played, opacity: 0.85, lineWidth: 10 },
  best: { key: 'be', color: ARROW_COLORS.best, opacity: 0.85, lineWidth: 10 },
  reply: { key: 'rp', color: ARROW_COLORS.reply, opacity: 0.85, lineWidth: 10 },
  hint: { key: 'hi', color: ARROW_COLORS.hint, opacity: 0.85, lineWidth: 10 },
  threat: { key: 'th', color: ARROW_COLORS.threat, opacity: 0.85, lineWidth: 10 },
  // Planning marks (right-drag): plain green, shift red, alt blue, shift+alt yellow, as on lichess.
  green: { key: 'g', color: '#15781B', opacity: 1, lineWidth: 10 },
  red: { key: 'r', color: '#882020', opacity: 1, lineWidth: 10 },
  blue: { key: 'b', color: '#003088', opacity: 1, lineWidth: 10 },
  yellow: { key: 'y', color: '#e68f00', opacity: 1, lineWidth: 10 },
};

const ANIMATION_MS = 200;

const PROMOTIONS = [
  { piece: 'q', label: 'Queen', code: 'Q' },
  { piece: 'r', label: 'Rook', code: 'R' },
  { piece: 'b', label: 'Bishop', code: 'B' },
  { piece: 'n', label: 'Knight', code: 'N' },
] as const;

const ROLES: Record<string, string> = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' };

export interface BoardProps {
  fen: string;
  orientation: 'white' | 'black';
  arrows?: Arrow[];
  highlights?: Partial<Record<Square, Highlight>>;
  onMove?: (from: string, to: string, promotion?: string) => boolean;
  draggable?: boolean;
  lastMove?: { from: Square; to: Square };
  /** Right-drag arrows and right-click circles for planning. Default true. */
  userMarks?: boolean;
  /**
   * The side the user plays. When given, the user may premove while it is the other side's
   * turn; the premove is played as soon as the turn comes back. Without it, whoever is to move moves.
   */
  playerColor?: 'white' | 'black';
}

/** True when moving from -> to is a legal pawn promotion in this position. */
export function isPromotion(fen: string, from: string, to: string): boolean {
  try {
    return new Chess(fen).moves({ verbose: true }).some(m => m.from === from && m.to === to && m.promotion);
  } catch {
    return false;
  }
}

/** Legal moves as chessground destinations. */
export function destsFor(fen: string): Dests {
  const dests: Dests = new Map();
  try {
    for (const m of new Chess(fen).moves({ verbose: true })) {
      const list = dests.get(m.from as Key);
      if (list) { if (!list.includes(m.to as Key)) list.push(m.to as Key); }
      else dests.set(m.from as Key, [m.to as Key]);
    }
  } catch {
    // an unreadable position has no moves
  }
  return dests;
}

function turnOf(fen: string): 'white' | 'black' {
  return fen.split(' ')[1] === 'b' ? 'black' : 'white';
}

function inCheck(fen: string): boolean {
  try { return new Chess(fen).inCheck(); } catch { return false; }
}

/** The 8x8 squares as one crisp vector image, so the board stays sharp at any size and zoom. */
export function boardImage(light: string, dark: string): string {
  let rects = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) if ((x + y) % 2) rects += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges">`
    + `<rect width="8" height="8" fill="${light}"/><g fill="${dark}">${rects}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function pieceCss(set: PieceSetId): string {
  let css = '';
  for (const c of ['w', 'b']) {
    for (const p of Object.keys(ROLES)) {
      css += `.board[data-pieces="${set}"] piece.${ROLES[p]}.${c === 'w' ? 'white' : 'black'}`
        + `{background-image:url("${pieceUrl(set, c + p)}")}`;
    }
  }
  return css;
}

export default function Board({
  fen, orientation, arrows, highlights, onMove, draggable = true, lastMove, userMarks = true, playerColor,
}: BoardProps) {
  const [settings] = useSettings();
  const theme = BOARD_THEMES[settings.boardTheme];
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const [pendingMove, setPending] = useState<{ from: string; to: string; fen: string } | null>(null);
  // A pending promotion belongs to one position; drop it when the position changes.
  const pending = pendingMove?.fen === fen ? pendingMove : null;

  // Chessground's move callback is set once; it reads the latest props through this ref.
  const latest = useRef({ fen, onMove });
  latest.current = { fen, onMove };

  const interactive = !!onMove && draggable && !pending;
  const turn = turnOf(fen);
  const dests = useMemo(() => destsFor(fen), [fen]);

  const config = (): Config => ({
    fen,
    orientation,
    turnColor: turn,
    check: inCheck(fen) ? turn : false,
    lastMove: lastMove ? [lastMove.from, lastMove.to] : undefined,
    coordinates: true,
    viewOnly: !interactive && !userMarks,
    animation: { enabled: true, duration: ANIMATION_MS },
    highlight: {
      lastMove: true,
      check: true,
      custom: new Map(Object.entries(highlights ?? {}).map(([sq, kind]) => [sq as Key, `hl-${kind}`])),
    },
    movable: {
      free: false,
      color: interactive ? (playerColor ?? turn) : undefined,
      dests: interactive ? dests : new Map(),
      showDests: settings.showLegalMoves,
    },
    premovable: { enabled: interactive && !!playerColor, showDests: settings.showLegalMoves, castle: true },
    draggable: { enabled: interactive, showGhost: true },
    selectable: { enabled: interactive },
    drawable: {
      enabled: userMarks,
      visible: true,
      eraseOnClick: true,
      autoShapes: (arrows ?? []).map((a): DrawShape => ({ orig: a.from as Key, dest: a.to as Key, brush: a.kind })),
    },
  });

  // Create once; later renders push their changes through api.set.
  useEffect(() => {
    if (!el.current) return;
    const cg = Chessground(el.current, {
      ...config(),
      disableContextMenu: true,
      blockTouchScroll: true,
      autoCastle: true,
      drawable: { ...config().drawable, brushes: BRUSHES },
      movable: {
        ...config().movable,
        events: {
          after: (orig, dest, meta) => {
            const { fen: at } = latest.current;
            if (isPromotion(at, orig, dest)) {
              if (meta.premove) { submit(orig, dest, 'q'); return; } // premoves auto-queen, as on lichess
              setPending({ from: orig, to: dest, fen: at });
              return;
            }
            submit(orig, dest);
          },
        },
      },
    });
    api.current = cg;
    return () => { cg.destroy(); api.current = null; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lastFen = useRef(fen);
  useEffect(() => {
    const cg = api.current;
    if (!cg) return;
    const moved = lastFen.current !== fen;
    lastFen.current = fen;
    if (moved) cg.setShapes([]); // planning marks belong to one position
    cg.set(config());
    // The turn came back to the user: play the stored premove, if any (it calls movable.events.after).
    if (moved && interactive && playerColor && playerColor === turn) cg.playPremove();
  });

  /** Hands a finished move to the parent; puts the pieces back if it is refused. */
  function submit(from: string, to: string, promotion?: string) {
    const { fen: at, onMove: cb } = latest.current;
    const ok = cb ? cb(from, to, promotion) : false;
    if (!ok) api.current?.set({ fen: at, lastMove: undefined });
  }

  const choose = (promotion: string) => {
    const p = pending;
    setPending(null);
    if (p) submit(p.from, p.to, promotion);
  };

  const cancelPromotion = () => {
    setPending(null);
    api.current?.set({ fen });
  };

  const promoColor = turn === 'white' ? 'w' : 'b';

  return (
    <div className="board" data-testid="board" data-pieces={settings.pieceSet}
      style={{ ['--board-image' as string]: boardImage(theme.light, theme.dark), ['--sq-light' as string]: theme.light, ['--sq-dark' as string]: theme.dark }}>
      <style>{pieceCss(settings.pieceSet)}</style>
      <div ref={el} className="cg-wrap board-cg" />
      {pending && (
        <div className="promotion" role="dialog" aria-label="Choose promotion piece">
          <p>Promote to</p>
          <div className="promotion-choices">
            {PROMOTIONS.map(p => (
              <button key={p.piece} type="button" onClick={() => choose(p.piece)} aria-label={p.label}>
                <img src={pieceUrl(settings.pieceSet, promoColor + p.code)} alt="" draggable={false} />
                {p.label}
              </button>
            ))}
          </div>
          <button type="button" className="link" onClick={cancelPromotion}>Cancel</button>
        </div>
      )}
    </div>
  );
}
