import {
  gainOrLoss,
  holdingValue,
  isPriceStale,
  QUANTITY_SCALE,
  type ValuationCurrency,
} from '@pesly/shared';

/** One holding at the end of one local day, as it was stored that day. */
export interface HoldingSnapshot {
  holdingId: string;
  /** `YYYY-MM-DD`, the owner local date. */
  date: string;
  currency: ValuationCurrency;
  /** Scaled by 10^8. */
  quantity: bigint;
  /** Null when the holding had no price that day. */
  unitPrice: bigint | null;
  pricedAt: Date | null;
  takenAt: Date;
}

/**
 * Why a period has no figure:
 * - `insufficient_history`: nothing was stored on the first day of the period.
 * - `incomplete_history`: a day on which quantities changed was never stored, or the latest is old.
 * - `missing_price`: a holding had no price on a day it counted.
 * - `stale_price`: a price that decides the figure was already old on the day it was stored.
 */
export type UnavailableReason =
  'insufficient_history' | 'incomplete_history' | 'missing_price' | 'stale_price';

export type PeriodReturn =
  | {
      available: true;
      /** Time-weighted: what the prices did, whatever was added or withdrawn on the way. */
      basisPoints: bigint;
      startValue: bigint;
      endValue: bigint;
      /** `endValue - startValue - contributions + withdrawals`, exactly. */
      priceChange: bigint;
      contributions: bigint;
      withdrawals: bigint;
    }
  | { available: false; reason: UnavailableReason };

type Priced = HoldingSnapshot & { unitPrice: bigint; pricedAt: Date };

/** Fixed point of the accumulated growth: nothing here is ever a float. */
const GROWTH_SCALE = 10n ** 18n;

const unavailable = (reason: UnavailableReason): PeriodReturn => ({ available: false, reason });

/** Quantity times price, both positive integers, to minor units: rounded half up. */
const toMinorUnits = (scaled: bigint): bigint => (scaled + QUANTITY_SCALE / 2n) / QUANTITY_SCALE;

const isPriced = (row: HoldingSnapshot): row is Priced =>
  row.unitPrice !== null && row.pricedAt !== null;

const worth = (rows: Iterable<Priced>): bigint => {
  let sum = 0n;
  for (const row of rows) sum += row.quantity * row.unitPrice;
  return sum;
};

const valueOf = (rows: Iterable<Priced>): bigint => {
  let sum = 0n;
  for (const row of rows) sum += holdingValue(row.quantity, row.unitPrice);
  return sum;
};

/** A holding added inside the period counts from its first price; before it, it has no value yet. */
function withoutDaysBeforeFirstPrice(
  rows: readonly HoldingSnapshot[],
  from: string,
): HoldingSnapshot[] {
  const firstDay = new Map<string, string>();
  for (const row of rows) {
    if (!isPriced(row) && row.date !== from) continue;
    const known = firstDay.get(row.holdingId);
    if (known === undefined || row.date < known) firstDay.set(row.holdingId, row.date);
  }
  return rows.filter((row) => {
    const first = firstDay.get(row.holdingId);
    // Never priced at all: kept, so it is reported as a missing price.
    return first === undefined || row.date >= first;
  });
}

const sameQuantities = (
  before: ReadonlyMap<string, Priced>,
  after: ReadonlyMap<string, Priced>,
): boolean =>
  before.size === after.size &&
  [...before].every(([id, row]) => after.get(id)?.quantity === row.quantity);

const anyStale = (day: ReadonlyMap<string, Priced>): boolean =>
  [...day.values()].some((row) => isPriceStale(row.pricedAt, row.takenAt));

/**
 * What the holdings of one currency did between two stored days. `rows` are the owner's snapshots
 * of that currency and `storedDays` every day of the period with a snapshot in any currency, both
 * inside [from, to]; `nextDay` gives the calendar day after another.
 *
 * Between two consecutive stored days the price change is each earlier quantity times the change of
 * its price; every change of quantity is a contribution or a withdrawal at the later day's price,
 * and a holding that is gone left at its last stored price.
 */
export function periodReturn(
  rows: readonly HoldingSnapshot[],
  storedDays: readonly string[],
  { from, to, nextDay }: { from: string; to: string; nextDay: (day: string) => string },
): PeriodReturn {
  const days = [...new Set(storedDays)].sort();
  if (!rows.some((row) => row.date === from)) return unavailable('insufficient_history');
  if (days[0] !== from || days.at(-1) !== to) return unavailable('incomplete_history');

  const byDay = new Map<string, Map<string, Priced>>(days.map((day) => [day, new Map()]));
  for (const row of withoutDaysBeforeFirstPrice(rows, from)) {
    if (!isPriced(row)) return unavailable('missing_price');
    byDay.get(row.date)?.set(row.holdingId, row);
  }

  const first = byDay.get(from) ?? new Map<string, Priced>();
  const last = byDay.get(to) ?? new Map<string, Priced>();
  if (anyStale(first) || anyStale(last)) return unavailable('stale_price');

  let growth = GROWTH_SCALE;
  let contributed = 0n;
  let withdrawn = 0n;
  let [previousDay, before] = [from, first];
  for (const day of days.slice(1)) {
    const after = byDay.get(day) ?? new Map<string, Priced>();
    if (!sameQuantities(before, after)) {
      // What the money was worth when it moved is only known if that day itself was stored.
      if (nextDay(previousDay) !== day) return unavailable('incomplete_history');
      if (anyStale(before) || anyStale(after)) return unavailable('stale_price');
    }
    const opening = worth(before.values());
    let change = 0n;
    for (const [id, row] of before) {
      const later = after.get(id);
      if (later === undefined) {
        withdrawn += row.quantity * row.unitPrice;
        continue;
      }
      change += row.quantity * (later.unitPrice - row.unitPrice);
      const moved = (later.quantity - row.quantity) * later.unitPrice;
      if (moved > 0n) contributed += moved;
      else withdrawn -= moved;
    }
    for (const [id, row] of after) {
      if (!before.has(id)) contributed += row.quantity * row.unitPrice;
    }
    if (opening > 0n) growth = (growth * (opening + change)) / opening;
    [previousDay, before] = [day, after];
  }

  const startValue = valueOf(first.values());
  const endValue = valueOf(last.values());
  const contributions = toMinorUnits(contributed);
  const withdrawals = toMinorUnits(withdrawn);
  return {
    available: true,
    basisPoints: gainOrLoss(growth, GROWTH_SCALE).basisPoints,
    startValue,
    endValue,
    priceChange: endValue - startValue - contributions + withdrawals,
    contributions,
    withdrawals,
  };
}
