import type { ReactNode } from 'react';

export function DistributionRing({
  amounts,
  children,
}: {
  amounts: readonly bigint[];
  children?: ReactNode;
}) {
  const values = amounts.map((n) => (n > 0n ? n : 0n));
  const total = values.reduce((a, b) => a + b, 0n);
  let offset = 0n;
  const stops = values.map((value, index) => {
    const start = offset;
    offset += value;
    const end = (n: bigint) => String(Number((n * 10000n) / (total || 1n)) / 100) + '%';
    return 'var(--chart-' + String((index % 5) + 1) + ') ' + end(start) + ' ' + end(offset);
  });
  return (
    <div
      aria-hidden
      className="grid aspect-square w-full max-w-40 shrink-0 place-items-center rounded-full bg-muted "
      style={total === 0n ? {} : { background: 'conic-gradient(' + stops.join(',') + ')' }}
    >
      <span className="grid size-3/4 place-items-center rounded-full bg-card text-heading">
        {children}
      </span>
    </div>
  );
}
