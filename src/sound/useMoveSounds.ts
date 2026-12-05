import { useEffect, useRef } from 'react';
import { playSound, soundForSan } from './sounds';

/** Plays the cue of the move just shown whenever `ply` changes (not on first render, not for ply 0). */
export function useStepSound(sans: string[], ply: number): void {
  const prev = useRef(ply);
  useEffect(() => {
    if (prev.current === ply) return;
    prev.current = ply;
    const san = ply > 0 ? sans[ply - 1] : undefined;
    if (san) playSound(soundForSan(san));
  }, [sans, ply]);
}
