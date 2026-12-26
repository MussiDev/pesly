import { and, inArray } from 'drizzle-orm';
import type { AccessScope } from '../../../shared/access';
import { scopedTo } from '../../../shared/access/infrastructure/drizzle-access-scope';
import type { Database } from '../../../shared/db/client';
import type {
  AccountCurrencyReader,
  AgendaAccount,
} from '../../application/ports/account-currency-reader';
import { accounts } from './foreign-relations';

export class DrizzleAccountCurrencyReader implements AccountCurrencyReader {
  constructor(private readonly db: Database) {}

  async accountsOf(
    scope: AccessScope,
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, AgendaAccount>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db
      .select({
        id: accounts.id,
        currency: accounts.currency,
        inAvailable: accounts.includeInAvailable,
      })
      .from(accounts)
      .where(and(inArray(accounts.id, [...ids]), scopedTo(scope, { owner: accounts.ownerId })));
    return new Map(rows.map(({ id, ...account }) => [id, account]));
  }
}
