import type { Arrow } from '../../explain/types';

/** Analysis and coach arrow colours, shared by the board and the legends that explain them. */
export const ARROW_COLORS: Record<Arrow['kind'], string> = {
  played: '#e5484d',
  best: '#30a46c',
  reply: '#f76b15',
  hint: '#3e63dd',
  threat: '#f76b15',
};
