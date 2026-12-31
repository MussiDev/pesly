/** The palette has five colours, so a ring has at most five parts. */
export const MAX_RING_PARTS = 5;

export interface RingPart {
  key: string;
  label: string;
  amount: bigint;
  href?: string | undefined;
}

export interface RingShare extends RingPart {
  basisPoints: number;
}

export const OTHER_KEY = 'other-parts';

/**
 * The parts of a ring, largest first, with what each is of the whole in basis points. The smallest
 * ones share one "other" part so a colour never stands for two things. Only positive amounts have a
 * place in a ring. Whole-percent shares that add up to 100, by the largest remainder.
 */
export function ringShares(parts: readonly RingPart[], otherLabel: string): RingShare[] {
  const positive = parts
    .filter((part) => part.amount > 0n)
    .sort((a, b) => (a.amount === b.amount ? 0 : a.amount > b.amount ? -1 : 1));
  const kept =
    positive.length > MAX_RING_PARTS ? positive.slice(0, MAX_RING_PARTS - 1) : [...positive];
  const rest = positive.slice(kept.length).reduce((sum, part) => sum + part.amount, 0n);
  if (rest > 0n) kept.push({ key: OTHER_KEY, label: otherLabel, amount: rest });

  const total = kept.reduce((sum, part) => sum + part.amount, 0n);
  if (total === 0n) return [];
  const shares = kept.map((part, index) => ({
    index,
    percent: Number.parseInt(((part.amount * 100n) / total).toString(), 10),
    remainder: (part.amount * 100n) % total,
  }));
  let leftover = 100 - shares.reduce((sum, share) => sum + share.percent, 0);
  for (const share of [...shares].sort((a, b) => (a.remainder > b.remainder ? -1 : 1))) {
    if (leftover <= 0) break;
    share.percent += 1;
    leftover -= 1;
  }
  // A part under 1% still draws a sliver.
  return kept.map((part, index) => ({
    ...part,
    basisPoints: Math.max(25, (shares[index]?.percent ?? 0) * 100),
  }));
}

/** "35 %", or "<1 %" for a sliver, in the language's own way. */
export function formatRingPercent(basisPoints: bigint | number, locale: string): string {
  const percent = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-AR', { style: 'percent' });
  const value =
    typeof basisPoints === 'bigint' ? Number.parseInt(basisPoints.toString(), 10) : basisPoints;
  return value < 100 ? `<${percent.format(0.01)}` : percent.format(value / 10_000);
}
