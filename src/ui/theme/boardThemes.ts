import type { BoardThemeId, PieceSetId } from '../../storage/settings';

export const BOARD_THEMES: Record<BoardThemeId, { name: string; light: string; dark: string }> = {
  green: { name: 'Green', light: '#e8edd9', dark: '#6f8f72' },
  brown: { name: 'Classic brown', light: '#f0d9b5', dark: '#b58863' },
  blue: { name: 'Blue', light: '#dee3e6', dark: '#8ca2ad' },
  slate: { name: 'Slate', light: '#d7dce2', dark: '#6b7a8f' },
  purple: { name: 'Purple', light: '#e7dff0', dark: '#8877b2' },
};

export const PIECE_SETS: Record<PieceSetId, { name: string }> = {
  cburnett: { name: 'Cburnett' },
  merida: { name: 'Merida' },
  chessnut: { name: 'Chessnut' },
  spatial: { name: 'Spatial' },
};

/** URL of one piece image; `code` is colour + piece, e.g. 'wK'. */
export function pieceUrl(set: PieceSetId, code: string): string {
  return `${import.meta.env.BASE_URL}pieces/${set}/${code}.svg`;
}
