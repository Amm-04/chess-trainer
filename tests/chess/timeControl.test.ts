import { describe, expect, test } from 'vitest';
import { PRESETS, tcToTag, timeClassOf } from '../../src/chess/timeControl';

describe('timeClassOf', () => {
  test.each([
    ['60', 'bullet'],
    ['120+1', 'bullet'],
    ['180+2', 'blitz'],
    ['300+3', 'blitz'],
    ['600', 'rapid'],
    ['900+10', 'rapid'],
    ['1800', 'classical'],
    ['-', 'unlimited'],
    [undefined, 'unknown'],
    ['abc', 'unknown'],
  ])('%s -> %s', (tag, cls) => expect(timeClassOf(tag)).toBe(cls));
});

describe('tcToTag', () => {
  test('formats', () => {
    expect(tcToTag({ initialMs: 300000, incrementMs: 3000 })).toBe('300+3');
    expect(tcToTag({ initialMs: 600000, incrementMs: 0 })).toBe('600');
    expect(tcToTag(null)).toBe('-');
  });
});

describe('PRESETS', () => {
  test('ids and class consistency', () => {
    expect(PRESETS.map((p) => p.id)).toEqual(['1+0', '2+1', '3+0', '3+2', '5+0', '5+3', '10+0', '10+5', '15+10', '30+0']);
    for (const p of PRESETS) expect(timeClassOf(tcToTag(p.tc))).toBe(p.cls);
  });
});
