import { and, asc, desc, eq, gte, isNull, lt, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { assertIssuedScope, type AccessScope } from '../../../shared/access';
import { scopedTo } from '../../../shared/access/infrastructure/drizzle-access-scope';
import type { Database } from '../../../shared/db/client';
import type { Clock } from '../../application/ports/clock';
import type {
  DayRange,
  FlowPart,
  FlowReader,
  FlowWindow,
  InstallmentFlowRow,
  PersonalFlowRow,
  RefundFlowRow,
  ShareFlowRow,
} from '../../application/ports/flow-reader';
import type { TopCategory } from '../../domain/flows';
import type { GroupLine } from '../../domain/group-lines';
import { instant, monthIn, ownedFlowConditions, personalConditions } from './flow-conditions';
import {
  accounts,
  categories,
  creditCards,
  groupCategories,
  groupExpenseShares,
  groupExpenses,
  groupMembers,
  installmentPurchases,
  installments,
  movementCardStatements,
  movements,
} from './foreign-relations';
import { SharedExpenseReader } from './shared-expenses';
import { countedShare, spentOfInstallment } from './spending-rule';

/** Parses the sums of one grouped row; `part` is present only when something falls in it. */
function withPart<Row extends { sum: string; partSum: string | null; partCount: number }>({
  sum,
  partSum,
  partCount,
  ...row
}: Row) {
  return {
    ...row,
    sum: BigInt(sum),
    ...(partSum === null ? {} : { part: { sum: BigInt(partSum), count: partCount } }),
  };
}

export class DrizzleFlowReader implements FlowReader {
  private readonly shared: SharedExpenseReader;

  constructor(
    private readonly db: Database,
    clock?: Clock,
  ) {
    this.shared = new SharedExpenseReader(db, clock);
  }

  groupLines(scope: AccessScope): Promise<GroupLine[]> {
    return this.shared.groupLines(scope);
  }

  async personalRows(scope: AccessScope, window: FlowWindow): Promise<PersonalFlowRow[]> {
    const shared = await this.shared.cardSpending(scope);
    const rows = await this.db
      .select({
        month: monthIn(movements.occurredAt, window.timeZone),
        type: movements.type,
        topCategoryId: sql<string | null>`coalesce(${categories.parentId}, ${categories.id})`,
        currency: accounts.currency,
        rate: movements.rate,
        // Read as text and parsed with BigInt: a bigint sum must never pass through a number.
        sum: sql<string>`sum(${movements.amount})::text`,
        count: sql<number>`count(*)::int`,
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
      .where(personalConditions(this.db, scope, window, shared))
      // Ordinals: the month expression carries a bound zone, so it cannot be repeated here.
      .groupBy(sql.raw('1, 2, 3, 4, 5'))
      .orderBy(sql.raw('1, 2, 3, 4, 5'));

    return rows.map((row) => {
      if (row.topCategoryId === null) throw new Error('A flow movement has no category');
      if (row.rate === null) throw new Error('A flow movement has no frozen rate');
      if (row.type !== 'expense' && row.type !== 'income') {
        throw new Error('A flow row is neither an expense nor an income');
      }
      return {
        month: row.month,
        type: row.type,
        topCategoryId: row.topCategoryId,
        currency: row.currency,
        rate: row.rate,
        sum: BigInt(row.sum),
        count: row.count,
      };
    });
  }

  async shareRows(scope: AccessScope, window: FlowWindow): Promise<ShareFlowRow[]> {
    assertIssuedScope(scope);
    const shared = await this.shared.cardSpending(scope);
    // The same rule as the budgets (06c): the group tables are reached only through the caller's
    // member rows, and the rate is the one of the caller's own payer movement.
    const rows = await this.db
      .select({
        month: monthIn(groupExpenses.occurredAt, window.timeZone),
        categoryName: groupCategories.name,
        categoryDefaultKey: groupCategories.defaultKey,
        currency: groupExpenses.currency,
        rate: movements.rate,
        sum: sql<string>`sum(${groupExpenseShares.amount})::text`,
        count: sql<number>`count(*)::int`,
      })
      .from(groupMembers)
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
      .groupBy(sql.raw('1, 2, 3, 4, 5'), groupCategories.id)
      .orderBy(sql.raw('1, 2, 3, 4, 5'));

    return rows.map((row) => ({
      month: row.month,
      categoryName: row.categoryName,
      categoryDefaultKey: row.categoryDefaultKey,
      currency: row.currency,
      rate: row.rate,
      sum: BigInt(row.sum),
      count: row.count,
    }));
  }

  async installmentRows(
    scope: AccessScope,
    days: DayRange,
    part?: DayRange,
  ): Promise<(InstallmentFlowRow & { part?: FlowPart })[]> {
    const inPart =
      part === undefined
        ? sql`false`
        : sql`${installmentPurchases.purchasedOn} between ${part.from}::date and ${part.to}::date`;
    const spent = spentOfInstallment(await this.shared.cardSpending(scope));
    const rows = await this.db
      .select({
        month: sql<string>`to_char(${installmentPurchases.purchasedOn}, 'YYYY-MM')`,
        topCategoryId: sql<string>`coalesce(${categories.parentId}, ${categories.id})`,
        categoryId: categories.id,
        currency: installmentPurchases.currency,
        sum: sql<string>`sum(${spent})::text`,
        count: sql<number>`count(distinct ${installmentPurchases.id})::int`,
        partSum: sql<string>`(sum(${spent}) filter (where ${inPart}))::text`,
        partCount: sql<number>`(count(distinct ${installmentPurchases.id}) filter (where ${inPart}))::int`,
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
        ),
      )
      .groupBy(sql.raw('1'), categories.id, installmentPurchases.currency)
      .orderBy(sql.raw('1'), asc(categories.id), asc(installmentPurchases.currency));

    return rows.map((row) => ({ ...withPart(row), rate: null }));
  }

  /** The purchases `installmentRows` adds up, one row each, for the movement list. */
  async installmentPurchaseRows(scope: AccessScope, days: DayRange) {
    const spent = spentOfInstallment(await this.shared.cardSpending(scope));
    const rows = await this.db
      .select({
        id: installmentPurchases.id,
        cardId: installmentPurchases.cardId,
        cardName: creditCards.name,
        categoryId: categories.id,
        topCategoryId: sql<string>`coalesce(${categories.parentId}, ${categories.id})`,
        currency: installmentPurchases.currency,
        sum: sql<string>`sum(${spent})::text`,
        installmentCount: installmentPurchases.installmentCount,
        purchasedOn: installmentPurchases.purchasedOn,
        note: installmentPurchases.note,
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
        creditCards,
        and(
          eq(creditCards.id, installmentPurchases.cardId),
          eq(creditCards.ownerId, installmentPurchases.ownerId),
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
        ),
      )
      .groupBy(installmentPurchases.id, categories.id, creditCards.name)
      .orderBy(desc(installmentPurchases.purchasedOn), desc(installmentPurchases.id));

    return rows.map(({ sum, ...row }) => ({ ...row, sum: BigInt(sum) }));
  }

  async refundRows(
    scope: AccessScope,
    window: FlowWindow,
    part?: { from: Date; before: Date },
  ): Promise<(RefundFlowRow & { part?: FlowPart })[]> {
    const inPart =
      part === undefined
        ? sql`false`
        : sql`${movements.occurredAt} >= ${instant(part.from)} and ${movements.occurredAt} < ${instant(part.before)}`;
    const shared = await this.shared.cardSpending(scope);
    const rows = await this.db
      .select({
        month: monthIn(movements.occurredAt, window.timeZone),
        currency: accounts.currency,
        sum: sql<string>`sum(${movements.amount})::text`,
        count: sql<number>`count(*)::int`,
        partSum: sql<string>`(sum(${movements.amount}) filter (where ${inPart}))::text`,
        partCount: sql<number>`(count(*) filter (where ${inPart}))::int`,
      })
      .from(movements)
      .innerJoin(
        accounts,
        and(eq(accounts.id, movements.accountId), eq(accounts.ownerId, movements.ownerId)),
      )
      .innerJoin(
        movementCardStatements,
        and(
          eq(movementCardStatements.movementId, movements.id),
          eq(movementCardStatements.kind, 'refund'),
        ),
      )
      .where(
        and(
          ...ownedFlowConditions(this.db, scope, window, shared),
          gte(movements.occurredAt, instant(window.from)),
          lt(movements.occurredAt, instant(window.before)),
        ),
      )
      .groupBy(sql.raw('1, 2'))
      .orderBy(sql.raw('1, 2'));

    return rows.map((row) => ({ ...withPart(row), rate: null }));
  }

  async topCategories(scope: AccessScope): Promise<TopCategory[]> {
    const parents = await this.db
      .select({
        id: categories.id,
        name: categories.name,
        defaultKey: categories.defaultKey,
        createdAt: categories.createdAt,
      })
      .from(categories)
      .where(
        and(
          scopedTo(scope, { owner: categories.ownerId }),
          eq(categories.kind, 'expense'),
          isNull(categories.parentId),
        ),
      )
      .orderBy(asc(categories.createdAt), asc(categories.id));

    const child = alias(categories, 'child');
    const children = await this.db
      .select({ parentId: child.parentId, name: child.name, defaultKey: child.defaultKey })
      .from(child)
      .where(and(scopedTo(scope, { owner: child.ownerId }), eq(child.kind, 'expense')));

    const namesByParent = new Map<string, { name: string | null; defaultKey: string | null }[]>();
    for (const row of children) {
      if (row.parentId === null) continue;
      const list = namesByParent.get(row.parentId) ?? [];
      list.push({ name: row.name, defaultKey: row.defaultKey });
      namesByParent.set(row.parentId, list);
    }
    return parents.map((parent) => ({
      ...parent,
      children: namesByParent.get(parent.id) ?? [],
    }));
  }
}
