import type { AccessScope } from '../../../shared/access';
import type { Database } from '../../../shared/db/client';
import { DrizzleCreditCardRepository } from './drizzle-credit-card-repository';
import { DrizzleInstallmentRepository } from './drizzle-installment-repository';

/** The accounts module's `InstallmentDebts` port, from the cards and their installments. */
export class DrizzleCardInstallmentDebts {
  constructor(private readonly db: Database) {}

  async totalsByAccount(scope: AccessScope): Promise<ReadonlyMap<string, bigint>> {
    const [cards, rows] = await Promise.all([
      new DrizzleCreditCardRepository(this.db).list(scope),
      new DrizzleInstallmentRepository(this.db).listRows(scope),
    ]);
    const byCard = new Map(cards.map((card) => [card.id, card]));
    const totals = new Map<string, bigint>();
    for (const row of rows) {
      const card = byCard.get(row.cardId);
      if (card === undefined) continue;
      const accountId = row.currency === 'ARS' ? card.arsAccountId : card.usdAccountId;
      totals.set(accountId, (totals.get(accountId) ?? 0n) + row.amount);
    }
    return totals;
  }
}
