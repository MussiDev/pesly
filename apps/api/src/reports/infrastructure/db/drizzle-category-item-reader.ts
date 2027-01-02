import { databaseTimeZone } from '@pesly/shared';
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { assertIssuedScope, type AccessScope } from '../../../shared/access';
import { scopedTo } from '../../../shared/access/infrastructure/drizzle-access-scope';
import type { Database } from '../../../shared/db/client';
import type {
  CategoryItemReader,
  InstallmentItemRow,
  PersonalItemRow,
  ShareItemRow,
} from '../../application/ports/category-item-reader';
import type { Clock } from '../../application/ports/clock';
import type { DayRange, FlowWindow } from '../../application/ports/flow-reader';
import { instant, personalConditions } from './flow-conditions';
import {
  accounts,
  categories,
  groupCategories,
  groupExpenseShares,
  groupExpenses,
  groupMembers,
  groups,
  installmentPurchases,
  installments,
  movements,
} from './foreign-relations';
import { SharedExpenseReader } from './shared-expenses';
import { countedShare, spentOfInstallment } from './spending-rule';

const dayIn = (column: AnyPgColumn, timeZone: string) =>
  sql<string>`to_char(${column} at time zone ${databaseTimeZone(timeZone)}, 'YYYY-MM-DD')`;

const topOf = sql`coalesce(${categories.parentId}, ${categories.id})`;

/** The reads of `DrizzleFlowReader`, one item per row and narrowed to one category. */
export class DrizzleCategoryItemReader implements CategoryItemReader {
  private readonly shared: SharedExpenseReader;

  constructor(
    private readonly db: Database,
    clock?: Clock,
  ) {
    this.shared = new SharedExpenseReader(db, clock);
  }

  async personalItems(
    scope: AccessScope,
    window: FlowWindow,
    topCategoryId: string,
  ): Promise<PersonalItemRow[]> {
    const shared = await this.shared.cardSpending(scope);
    const rows = await this.db
      .select({
        movementId: movements.id,
        day: dayIn(movements.occurredAt, window.timeZone),
        note: movements.note,
        categoryId: categories.id,
        categoryName: categories.name,
        categoryDefaultKey: categories.defaultKey,
        currency: accounts.currency,
        rate: movements.rate,
        amount: movements.amount,
      })
      .from(movements)
      .innerJoin(
        accounts,
        and(eq(accounts.id, movements.accountId), eq(accounts.ownerId, movements.ownerId)),
      )
      .innerJoin(
        categories,
        and(eq(categories.id, movements.categoryId), eq(categories.ownerId, movements.ownerId)),
      )
      .where(
        and(
          personalConditions(this.db, scope, window, shared),
          eq(movements.type, 'expense'),
          sql`${topOf} = ${topCategoryId}`,
        ),
      )
      .orderBy(desc(movements.occurredAt), desc(movements.id));

    return rows.map((row) => {
      if (row.rate === null) throw new Error('A flow movement has no frozen rate');
      return {
        movementId: row.movementId,
        day: row.day,
        note: row.note,
        categoryId: row.categoryId,
        categoryName: row.categoryName,
        categoryDefaultKey: row.categoryDefaultKey,
        type: 'expense',
        topCategoryId,
        currency: row.currency,
        rate: row.rate,
        sum: row.amount,
        count: 1,
      };
    });
  }

  async installmentItems(
    scope: AccessScope,
    days: DayRange,
    topCategoryId: string,
  ): Promise<InstallmentItemRow[]> {
    const spent = spentOfInstallment(await this.shared.cardSpending(scope));
    const rows = await this.db
      .select({
        purchaseId: installmentPurchases.id,
        cardId: installmentPurchases.cardId,
        installmentCount: installmentPurchases.installmentCount,
        day: sql<string>`to_char(${installmentPurchases.purchasedOn}, 'YYYY-MM-DD')`,
        note: installmentPurchases.note,
        categoryId: categories.id,
        categoryName: categories.name,
        categoryDefaultKey: categories.defaultKey,
        currency: installmentPurchases.currency,
        sum: sql<string>`sum(${spent})::text`,
      })
      .from(installments)
      .innerJoin(
        installmentPurchases,
        and(
          eq(installmentPurchases.id, installments.purchaseId),
          eq(installmentPurchases.ownerId, installments.ownerId),
        ),
      )
      .innerJoin(
        categories,
        and(
          eq(categories.id, installmentPurchases.categoryId),
          eq(categories.ownerId, installmentPurchases.ownerId),
        ),
      )
      .where(
        and(
          scopedTo(scope, { owner: installments.ownerId }),
          sql`${installmentPurchases.purchasedOn} between ${days.from}::date and ${days.to}::date`,
          sql`${topOf} = ${topCategoryId}`,
        ),
      )
      .groupBy(installmentPurchases.id, categories.id)
      .orderBy(desc(installmentPurchases.purchasedOn), desc(installmentPurchases.id));

    return rows.map((row) => ({
      ...row,
      topCategoryId,
      rate: null,
      sum: BigInt(row.sum),
      count: 1,
    }));
  }

  async shareItems(scope: AccessScope, window: FlowWindow): Promise<ShareItemRow[]> {
    assertIssuedScope(scope);
    const shared = await this.shared.cardSpending(scope);
    // The same reach as `DrizzleFlowReader.shareRows`: only through the caller's member rows.
    const rows = await this.db
      .select({
        expenseId: groupExpenses.id,
        groupId: groups.id,
        groupName: groups.name,
        day: dayIn(groupExpenses.occurredAt, window.timeZone),
        month: sql<string>`to_char(${groupExpenses.occurredAt} at time zone ${databaseTimeZone(window.timeZone)}, 'YYYY-MM')`,
        description: groupExpenses.description,
        groupCategoryId: groupCategories.id,
        categoryName: groupCategories.name,
        categoryDefaultKey: groupCategories.defaultKey,
        currency: groupExpenses.currency,
        rate: movements.rate,
        amount: groupExpenseShares.amount,
      })
      .from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .innerJoin(groupExpenses, eq(groupExpenses.groupId, groupMembers.groupId))
      .innerJoin(groupCategories, eq(groupCategories.id, groupExpenses.categoryId))
      .innerJoin(
        groupExpenseShares,
        and(
          eq(groupExpenseShares.expenseId, groupExpenses.id),
          eq(groupExpenseShares.memberId, groupMembers.id),
        ),
      )
      .leftJoin(
        movements,
        and(eq(movements.id, groupExpenses.payerMovementId), eq(movements.ownerId, scope.userId)),
      )
      .where(
        and(
          eq(groupMembers.userId, scope.userId),
          sql`${groupExpenseShares.amount} > 0`,
          ...countedShare(shared),
          gte(groupExpenses.occurredAt, instant(window.from)),
          lt(groupExpenses.occurredAt, instant(window.before)),
        ),
      )
      .orderBy(desc(groupExpenses.occurredAt), desc(groupExpenses.id));

    return rows.map(({ amount, ...row }) => ({ ...row, sum: amount, count: 1 }));
  }
}
