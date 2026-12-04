import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { LineChart, mergeSameX, rollingAverage, type LineSeries } from '../../../src/ui/charts/LineChart';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const DAY = 86_400_000;
const fmt = { formatX: (x: number) => `d${x / DAY}`, formatY: (y: number) => String(y) };

function attributesHaveNoNaN(root: Element) {
  for (const el of root.querySelectorAll('*')) {
    for (const a of el.attributes) expect(a.value, `${el.tagName} ${a.name}`).not.toMatch(/NaN|Infinity/);
  }
}

describe('LineChart', () => {
  test('a single point draws a dot and no NaN', () => {
    const { container } = render(<LineChart label="One" {...fmt} series={[{ name: 'A', color: '#000', points: [{ x: DAY, y: 50 }] }]} />);
    expect(container.querySelectorAll('circle')).toHaveLength(1);
    attributesHaveNoNaN(container);
  });

  test('all-equal values draw without NaN', () => {
    const points = [1, 2, 3].map(d => ({ x: d * DAY, y: 1500 }));
    const { container } = render(<LineChart label="Flat" {...fmt} series={[{ name: 'A', color: '#000', points }]} />);
    expect(container.querySelector('path')).not.toBeNull();
    attributesHaveNoNaN(container);
  });

  test('dot series draw no line; a line series breaks across long gaps', () => {
    const series: LineSeries[] = [
      { name: 'Games', color: '#000', points: [1, 1, 2].map((d, i) => ({ x: d * DAY, y: 50 + i })), mark: 'dot' },
      { name: 'Avg', color: '#111', points: [1, 2, 200, 201].map(d => ({ x: d * DAY, y: 60 })), breakGapMs: 30 * DAY },
    ];
    const { container } = render(<LineChart label="Mixed" {...fmt} series={series} />);
    const paths = [...container.querySelectorAll('path')];
    expect(paths).toHaveLength(1);
    expect(paths[0].getAttribute('d')!.match(/M/g)).toHaveLength(2); // two runs, no bridge
    expect(screen.getByRole('img').querySelectorAll('circle[fill="#000"]')).toHaveLength(3);
  });

  test('on touch, the first tap shows the tooltip and a second tap on the same point selects it', () => {
    const onSelect = vi.fn();
    render(<LineChart label="Tap" {...fmt} onSelect={onSelect}
      series={[{ name: 'A', color: '#000', points: [{ x: DAY, y: 50, id: 'g1' }, { x: 9 * DAY, y: 60, id: 'g2' }] }]} />);
    const svg = screen.getByRole('img');
    fireEvent.pointerDown(svg, { pointerType: 'touch', clientX: 0 });
    fireEvent.click(svg, { clientX: 0 });
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('d1');
    fireEvent.pointerDown(svg, { pointerType: 'touch', clientX: 0 });
    fireEvent.click(svg, { clientX: 0 });
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'g1' }));
  });

  test('the tooltip never sits left of the chart on a narrow chart', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 120, height: 200, x: 0, y: 0, top: 0, left: 0, right: 120, bottom: 200, toJSON: () => ({}) });
    render(<LineChart label="Narrow" {...fmt}
      series={[{ name: 'A', color: '#000', points: [{ x: DAY, y: 50 }, { x: 9 * DAY, y: 60 }] }]} />);
    fireEvent.pointerMove(screen.getByRole('img'), { clientX: 119 });
    expect(parseFloat(screen.getByRole('status').style.left)).toBeGreaterThanOrEqual(0);
  });
});

describe('rollingAverage', () => {
  test('averages the last n points, starting once n are available', () => {
    const pts = [10, 20, 30, 40, 50, 60].map((y, i) => ({ x: i, y }));
    expect(rollingAverage(pts, 5)).toEqual([{ x: 4, y: 30 }, { x: 5, y: 40 }]);
    expect(rollingAverage(pts.slice(0, 4), 5)).toEqual([]);
  });
});

describe('mergeSameX', () => {
  test('averages points sharing an x (games on one day) into one, keeping order and dropping ids', () => {
    const pts = [
      { x: DAY, y: 40, id: 'a' }, { x: DAY, y: 80, id: 'b' }, { x: DAY, y: 60, id: 'c' },
      { x: 2 * DAY, y: 50, id: 'd' },
      { x: 3 * DAY, y: 90, id: 'e' }, { x: 3 * DAY, y: 70, id: 'f' },
    ];
    expect(mergeSameX(pts)).toEqual([{ x: DAY, y: 60 }, { x: 2 * DAY, y: 50 }, { x: 3 * DAY, y: 80 }]);
    expect(mergeSameX([])).toEqual([]);
  });

  test('rolling the daily means gives one average point per day, so the line cannot zigzag within a day', () => {
    const pts = [1, 1, 1, 2, 2, 3, 4, 5].map((d, i) => ({ x: d * DAY, y: 10 * (i + 1) }));
    const avg = rollingAverage(mergeSameX(pts), 5);
    expect(avg).toEqual([{ x: 5 * DAY, y: (20 + 45 + 60 + 70 + 80) / 5 }]);
    expect(new Set(avg.map(p => p.x)).size).toBe(avg.length);
  });
});
