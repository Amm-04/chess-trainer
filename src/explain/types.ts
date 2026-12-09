import type { Square } from 'chess.js';

export type Motif = 'allowed-mate' | 'missed-mate' | 'hung-piece' | 'fork' | 'pin' | 'material-loss' | 'positional';
export interface Arrow { from: Square; to: Square; kind: 'played' | 'best' | 'reply' | 'hint' | 'threat' }
export interface Explanation { motif: Motif; cost: string; why: string; better: string; arrows: Arrow[] }
