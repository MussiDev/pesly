import { addDays, VALUATION_CURRENCIES, type ValuationCurrency } from '@pesly/shared';
import type { AccessScope } from '../../shared/access';
import { periodReturn, type HoldingSnapshot, type PeriodReturn } from '../domain/period-return';
import { localDateOf } from '../domain/snapshot-date';
import type { Clock } from './ports';

export const RETURN_WINDOW_DAYS = 30;
/** Yesterday is the newest day that can be stored; one more covers the hours until the job runs. */
const LATEST_SNAPSHOT_MAX_AGE_DAYS = 2;

/** What was stored about the caller's holdings, day by day. */
export interface HoldingHistoryReader {
  timeZoneOf(scope: AccessScope): Promise<string>;
  /** The currencies of the holdings the caller has now. */
  currenciesHeld(scope: AccessScope): Promise<ValuationCurrency[]>;
  /** The caller's daily snapshots from that local day on. */
  snapshotsSince(scope: AccessScope, date: string): Promise<HoldingSnapshot[]>;
}

export interface CurrencyReturn {
  currency: ValuationCurrency;
  /** How many days back the stored history of the currency goes, up to the window. */
  recordedDays: number;
  result: PeriodReturn;
}

export interface InvestmentsReturn {
  /** The first and last day compared; null while nothing recent is stored. */
  period: { from: string; to: string } | null;
  currencies: CurrencyReturn[];
}

/** The return of the last 30 days, per currency; it only reads what the daily job stored. */
export class GetInvestmentsReturn {
  constructor(
    private readonly history: HoldingHistoryReader,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope): Promise<InvestmentsReturn> {
    const today = localDateOf(this.clock.now(), await this.history.timeZoneOf(scope));
    const oldest = addDays(today, -(RETURN_WINDOW_DAYS + LATEST_SNAPSHOT_MAX_AGE_DAYS));
    const [held, stored] = await Promise.all([
      this.history.currenciesHeld(scope),
      this.history.snapshotsSince(scope, oldest),
    ]);
    const currencies = VALUATION_CURRENCIES.filter((currency) => held.includes(currency));
    const to = stored.reduce((latest, { date }) => (date > latest ? date : latest), '');

    if (to < addDays(today, -LATEST_SNAPSHOT_MAX_AGE_DAYS)) {
      const reason = to === '' ? 'insufficient_history' : 'incomplete_history';
      return {
        period: null,
        currencies: currencies.map((currency) => ({
          currency,
          recordedDays: 0,
          result: { available: false, reason },
        })),
      };
    }

    const from = addDays(to, -RETURN_WINDOW_DAYS);
    const inPeriod = stored.filter(({ date }) => date >= from);
    const storedDays = [...new Set(inPeriod.map(({ date }) => date))];
    return {
      period: { from, to },
      currencies: currencies.map((currency) => {
        const rows = inPeriod.filter((row) => row.currency === currency);
        return {
          currency,
          recordedDays: daysCovered(rows, from, to),
          result: periodReturn(rows, storedDays, { from, to, nextDay: (day) => addDays(day, 1) }),
        };
      }),
    };
  }
}

function daysCovered(rows: readonly HoldingSnapshot[], from: string, to: string): number {
  const first = rows.reduce((earliest, { date }) => (date < earliest ? date : earliest), to);
  let days = 0;
  for (let day = first; day < to && day >= from; day = addDays(day, 1)) days += 1;
  return days;
}
