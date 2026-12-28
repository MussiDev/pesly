import type { AccessScope } from '../../../shared/access';
import type { Database } from '../../../shared/db/client';
import { ListInstallmentPurchases } from '../../application/list-installment-purchases';
import type { Clock } from '../../application/ports/clock';
import { SystemClock } from '../system-clock';
import { DrizzleCreditCardRepository } from './drizzle-credit-card-repository';
import { DrizzleInstallmentRepository } from './drizzle-installment-repository';
import { DrizzleUserTimeZone } from './drizzle-user-time-zone';

/**
 * The accounts module's `InstallmentDebts` port: per card account, the installments of statements
 * not yet closed. The closed ones are already charged to the account balance.
 */
export class DrizzleCardInstallmentDebts {
  private readonly cards: DrizzleCreditCardRepository;
  private readonly purchases: ListInstallmentPurchases;

  constructor(db: Database, clock: Clock = new SystemClock()) {
    this.cards = new DrizzleCreditCardRepository(db);
    this.purchases = new ListInstallmentPurchases({
      cards: this.cards,
      installments: new DrizzleInstallmentRepository(db),
      timeZones: new DrizzleUserTimeZone(db),
      clock,
    });
  }

  async totalsByAccount(scope: AccessScope): Promise<ReadonlyMap<string, bigint>> {
    const totals = new Map<string, bigint>();
    for (const card of await this.cards.list(scope)) {
      const { pendingDebt } = await this.purchases.execute(scope, card.id);
      if (pendingDebt.ARS !== 0n) totals.set(card.arsAccountId, pendingDebt.ARS);
      if (pendingDebt.USD !== 0n) totals.set(card.usdAccountId, pendingDebt.USD);
    }
    return totals;
  }
}
