import { describe, expect, test } from 'vitest';
import { aiThinkBudget } from '../../src/play/aiTime';

describe('aiThinkBudget', () => {
  test('normal budget', () => {
    const b = aiThinkBudget({ remainingMs: 300000, incrementMs: 3000, legalMoves: 30, level: 10 });
    expect(b.movetimeMs).toBe(12400);
    expect(b.minThinkMs).toBeCloseTo(9920);
  });
  test('low remaining is capped at 20%', () => {
    expect(aiThinkBudget({ remainingMs: 2000, incrementMs: 3000, legalMoves: 30, level: 1 }).movetimeMs).toBe(400);
  });
  test('single legal move', () => {
    expect(aiThinkBudget({ remainingMs: 300000, incrementMs: 0, legalMoves: 1, level: 5 }).movetimeMs).toBe(100);
  });
  test('lower levels have a smaller min think', () => {
    const b = aiThinkBudget({ remainingMs: 300000, incrementMs: 0, legalMoves: 30, level: 1 });
    expect(b.minThinkMs).toBeCloseTo(b.movetimeMs * 0.35);
  });
});
