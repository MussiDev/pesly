import { and, eq, gte, lte, sql } from 'drizzle-orm';
import type { Database } from '../../../shared/db/client';
import type {
  ExpenseSummaryRange,
  ExpenseSummaryRow,
  GroupExpenseSummaryReader,
  PayerSummaryRow,
} from '../../application/ports/group-expense-summary-reader';
import { groupExpenses } from './schema';

export class DrizzleGroupExpenseSummaryReader implements GroupExpenseSummaryReader {
  constructor(private readonly db: Database) {}

  async summarize(groupId: string, range: ExpenseSummaryRange): Promise<ExpenseSummaryRow[]> {
    // `sum(bigint)` is numeric in PostgreSQL, so it cannot overflow; it travels as text.
    const rows = await this.db
      .select({
        currency: groupExpenses.currency,
        categoryId: groupExpenses.categoryId,
        total: sql<string>`sum(${groupExpenses.amount})::text`,
        count: sql<number>`count(*)::int`,
      })
      .from(groupExpenses)
      .where(
        and(
          eq(groupExpenses.groupId, groupId),
          gte(groupExpenses.occurredAt, range.from),
          lte(groupExpenses.occurredAt, range.to),
        ),
      )
      .groupBy(groupExpenses.currency, groupExpenses.categoryId);
    return rows.map((row) => ({
      currency: row.currency,
      categoryId: row.categoryId,
      total: BigInt(row.total),
      count: row.count,
    }));
  }

  async summarizePayers(groupId: string, range: ExpenseSummaryRange): Promise<PayerSummaryRow[]> {
    const rows = await this.db
      .select({
        currency: groupExpenses.currency,
        memberId: groupExpenses.payerMemberId,
        total: sql<string>`sum(${groupExpenses.amount})::text`,
        count: sql<number>`count(*)::int`,
      })
      .from(groupExpenses)
      .where(
        and(
          eq(groupExpenses.groupId, groupId),
          gte(groupExpenses.occurredAt, range.from),
          lte(groupExpenses.occurredAt, range.to),
        ),
      )
      .groupBy(groupExpenses.currency, groupExpenses.payerMemberId);
    return rows.map((row) => ({
      currency: row.currency,
      memberId: row.memberId,
      total: BigInt(row.total),
      count: row.count,
    }));
  }
}
