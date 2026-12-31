/** The top of a scale: the smallest 1, 2 or 5 times a power of ten (minor units) at or above `value`. */
export function scaleTop(value: bigint): bigint {
  if (value <= 0n) return 100n;
  let power = 1n;
  while (power * 10n <= value) power *= 10n;
  for (const step of [1n, 2n, 5n, 10n]) {
    if (power * step >= value) return power * step;
  }
  return power * 10n;
}

/** What `value` is of `whole`, as a CSS percentage: a bigint division, so money never meets a float. */
export function percentOf(value: bigint, whole: bigint): string {
  if (whole <= 0n) return '0%';
  const basisPoints = (value * 10_000n) / whole;
  const sign = basisPoints < 0n ? '-' : '';
  const digits = (basisPoints < 0n ? -basisPoints : basisPoints).toString().padStart(3, '0');
  return `${sign}${digits.slice(0, -2)}.${digits.slice(-2)}%`;
}

/** What `value` is of `whole`, as a whole percent for a meter: a bigint division too. */
export function wholePercent(value: bigint, whole: bigint): number {
  if (whole <= 0n || value <= 0n) return 0;
  return Number.parseInt(((value * 100n) / whole).toString(), 10);
}

/** A short axis figure ("2,5 M", "250 mil") from minor units; whole units are enough there. */
export function formatCompact(minorUnits: bigint, locale: string): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-AR', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(minorUnits / 100n);
}
