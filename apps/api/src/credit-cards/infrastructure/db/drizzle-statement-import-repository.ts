import { and, eq, inArray } from 'drizzle-orm';
import type { AccessScope } from '../../../shared/access';
import { scopedTo } from '../../../shared/access/infrastructure/drizzle-access-scope';
import type { Database } from '../../../shared/db/client';
import type { StatementImportRepository } from '../../application/ports/statement-import-repository';
import { cardStatementImportLines } from './schema';

export class DrizzleStatementImportRepository implements StatementImportRepository {
  constructor(private readonly db: Database) {}

  async claim(
    scope: AccessScope<'write'>,
    cardId: string,
    fingerprint: string,
    period: string,
  ): Promise<boolean> {
    const rows = await this.db
      .insert(cardStatementImportLines)
      .values({ ownerId: scope.userId, cardId, fingerprint, period })
      .onConflictDoNothing()
      .returning({ fingerprint: cardStatementImportLines.fingerprint });
    return rows.length === 1;
  }

  async claimed(
    scope: AccessScope,
    cardId: string,
    fingerprints: readonly string[],
  ): Promise<ReadonlySet<string>> {
    if (fingerprints.length === 0) return new Set();
    const rows = await this.db
      .select({ fingerprint: cardStatementImportLines.fingerprint })
      .from(cardStatementImportLines)
      .where(
        and(
          scopedTo(scope, { owner: cardStatementImportLines.ownerId }),
          eq(cardStatementImportLines.cardId, cardId),
          inArray(cardStatementImportLines.fingerprint, [...fingerprints]),
        ),
      );
    return new Set(rows.map((row) => row.fingerprint));
  }

  async release(scope: AccessScope<'write'>, cardId: string, fingerprint: string): Promise<void> {
    await this.db
      .delete(cardStatementImportLines)
      .where(
        and(
          eq(cardStatementImportLines.ownerId, scope.userId),
          eq(cardStatementImportLines.cardId, cardId),
          eq(cardStatementImportLines.fingerprint, fingerprint),
        ),
      );
  }
}
