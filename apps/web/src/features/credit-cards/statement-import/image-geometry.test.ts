import { describe, expect, it } from 'vitest';
import { bandEnds, imageBox, multiply } from './image-geometry';

describe('page image geometry', () => {
  it('finds where a placed picture sits on the page', () => {
    const matrix = multiply([1, 0, 0, 1, 0, 0], [580, 0, 0, 800, 10, 30]);
    expect(imageBox(matrix, 915)).toEqual({ x0: 10, y0: 30, x1: 590, y1: 830, pixels: 915 });
  });

  it('cuts a tall strip at blank rows, never through a line when it can avoid it', () => {
    const blank = Array.from({ length: 25 }, (_, row) => row === 7 || row === 15);
    expect(bandEnds(blank, 10)).toEqual([8, 16, 25]);
  });

  it('cuts at the limit when a piece has no blank row', () => {
    expect(bandEnds(Array<boolean>(25).fill(false), 10)).toEqual([10, 20, 25]);
    expect(bandEnds([false, false], 10)).toEqual([2]);
  });
});
