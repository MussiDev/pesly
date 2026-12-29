import type { CSSProperties } from 'react';

/** Rough advance widths, in em, of the bold headline font; a little generous on purpose. */
function advance(character: string) {
  if (/\d/.test(character)) return 0.62;
  return /[.,:\s]/.test(character) ? 0.28 : 0.7;
}

/** How wide a one-line figure is, in em, for the `fit-figure` utility to size it by. */
export function figureStyle(text: string): CSSProperties {
  let em = 0;
  for (const character of text) em += advance(character);
  return { '--figure-em': Math.max(em, 1).toFixed(2) } as CSSProperties;
}
