import { and, asc, eq, gte } from 'drizzle-orm';
import type { ValuationCurrency } from '@pesly/shared';
// Deliberate read-only import across modules: the user's stored time zone decides the snapshot day.
import { users } from '../../../identity/infrastructure/db/schema';
import type { AccessScope } from '../../../shared/access';
import { scopedTo } from '../../../shared/access/infrastructure/drizzle-access-scope';
import type { HoldingHistoryReader } from '../../application/get-investments-return';
import type { HoldingSnapshot } from '../../domain/period-return';
import { holdingPriceSnapshots, holdings, type InvestmentsDb } from './schema';

/** Read-only and scoped: the API never writes the history, only the daily job does. */
export class DrizzleHoldingHistoryReader implements HoldingHistoryReader {
  constructor(private readonly db: InvestmentsDb) {}

  async timeZoneOf(scope: AccessScope): Promise<string> {
    const [row] = await this.db
      .select({ timeZone: users.timeZone })
      .from(users)
      .where(eq(users.id, scope.userId))
      .limit(1);
    // The account can be deleted while its last request is running: nothing is left to date.
    return row?.timeZone ?? 'UTC';
  }

  async currenciesHeld(scope: AccessScope): Promise<ValuationCurrency[]> {
    const rows = await this.db
      .selectDistinct({ currency: holdings.valuationCurrency })
      .from(holdings)
      .where(scopedTo(scope, { owner: holdings.ownerId }));
    return rows.map((row) => row.currency);
  }

  snapshotsSince(scope: AccessScope, date: string): Promise<HoldingSnapshot[]> {
    return this.db
      .select({
        holdingId: holdingPriceSnapshots.holdingId,
        date: holdingPriceSnapshots.snapshotDate,
        currency: holdingPriceSnapshots.currency,
        quantity: holdingPriceSnapshots.quantity,
        unitPrice: holdingPriceSnapshots.unitPrice,
        pricedAt: holdingPriceSnapshots.pricedAt,
        takenAt: holdingPriceSnapshots.takenAt,
      })
      .from(holdingPriceSnapshots)
      .where(
        and(
          scopedTo(scope, { owner: holdingPriceSnapshots.ownerId }),
          gte(holdingPriceSnapshots.snapshotDate, date),
        ),
      )
      .orderBy(asc(holdingPriceSnapshots.snapshotDate), asc(holdingPriceSnapshots.holdingId));
  }
}
