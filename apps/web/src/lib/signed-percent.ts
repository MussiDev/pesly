/** How much `change` is of `base`, whole percent with its sign: "+12%", "-4%", "0%". */
export function signedPercent(change: bigint, base: bigint): string {
  if (base <= 0n) return '—';
  const percent = (change * 100n) / base;
  return `${percent > 0n ? '+' : ''}${percent.toString()}%`;
}
