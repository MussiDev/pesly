/** Pure geometry of reading a page image: where the pictures sit and where to cut the strip. */

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Width in pixels of the picture's own data. */
  pixels: number;
}

/** A 2D affine matrix in PDF order `[a, b, c, d, e, f]`. */
export type Matrix = [number, number, number, number, number, number];

export function multiply(current: Matrix, next: Matrix): Matrix {
  const [a, b, c, d, e, f] = current;
  const [g, h, i, j, k, l] = next;
  return [
    a * g + c * h,
    b * g + d * h,
    a * i + c * j,
    b * i + d * j,
    a * k + c * l + e,
    b * k + d * l + f,
  ];
}

/** Where a picture lands on the page: the unit square under the current matrix. */
export function imageBox(matrix: Matrix, pixels: number): Box {
  const [a, b, c, d, e, f] = matrix;
  const xs = [e, a + e, c + e, a + c + e];
  const ys = [f, b + f, d + f, b + d + f];
  return {
    x0: Math.min(...xs),
    y0: Math.min(...ys),
    x1: Math.max(...xs),
    y1: Math.max(...ys),
    pixels,
  };
}

/**
 * Rows at which to cut a tall strip into pieces of at most `maxRows`, preferring the last blank
 * row of each piece so no line of text is split. Returns the end of every piece.
 */
export function bandEnds(blank: readonly boolean[], maxRows: number): number[] {
  const ends: number[] = [];
  let start = 0;
  while (blank.length - start > maxRows) {
    let cut = start + maxRows;
    while (cut > start + maxRows / 2 && blank[cut - 1] !== true) cut -= 1;
    if (blank[cut - 1] !== true) cut = start + maxRows;
    ends.push(cut);
    start = cut;
  }
  ends.push(blank.length);
  return ends;
}
