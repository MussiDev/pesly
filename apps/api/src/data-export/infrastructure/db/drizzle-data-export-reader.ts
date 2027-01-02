import { isIanaTimeZone } from '@pesly/shared';
import { and, asc, desc, eq, exists, gte, inArray, lt, lte, or, sql } from 'drizzle-orm';
import { assertIssuedScope, type AccessScope } from '../../../shared/access';
import { scopedTo } from '../../../shared/access/infrastructure/drizzle-access-scope';
import type { Database } from '../../../shared/db/client';
import type { DataExportReader } from '../../application/ports/data-export-reader';
import type {
  ExportBudget,
  ExportData,
  ExportGoal,
  ExportGroupExpense,
  ExportInstallmentPurchase,
  ExportMovement,
  ExportWindow,
} from '../../domain/export-data';
import {
  accounts,
  budgetVersionCategories,
  budgetVersions,
  budgets,
  categories,
  creditCardStatements,
  creditCards,
  goalEntries,
  goals,
  groupCategories,
  groupExpenseShares,
  groupExpenses,
  groupMembers,
  groups,
  installmentPurchases,
  installments,
  movementTags,
  movements,
  recurringPayments,
  tags,
  users,
} from './foreign-relations';

const DEFAULT_TIME_ZONE = 'America/Argentina/Buenos_Aires';

/** Read-only; each statement filters on the scope's owner, or on the caller's own member rows. */
export class DrizzleDataExportReader implements DataExportReader {
  constructor(private readonly db: Database) {}

  async timeZoneOf(scope: AccessScope): Promise<string> {
    assertIssuedScope(scope);
    const [row] = await this.db
      .select({ timeZone: users.timeZone })
      .from(users)
      .where(eq(users.id, scope.userId))
      .limit(1);
    if (!row) throw new Error('Data export requested for a user that does not exist');
    return isIanaTimeZone(row.timeZone) ? row.timeZone : DEFAULT_TIME_ZONE;
  }

  async read(scope: AccessScope, window: ExportWindow): Promise<ExportData> {
    const [
      profile,
      accountRows,
      categoryRows,
      movementRows,
      cardRows,
      statementRows,
      purchases,
      groupRows,
      recurringRows,
      budgetRows,
      goalRows,
    ] = await Promise.all([
      this.profile(scope),
      this.accounts(scope),
      this.categories(scope),
      this.movements(scope, window),
      this.creditCards(scope),
      this.statements(scope, window),
      this.installmentPurchases(scope, window),
      this.groupExpenses(scope, window),
      this.recurringPayments(scope),
      this.budgets(scope, window),
      this.goals(scope),
    ]);
    return {
      profile,
      accounts: accountRows,
      categories: categoryRows,
      movements: movementRows,
      creditCards: cardRows,
      statements: statementRows,
      installmentPurchases: purchases,
      groupExpenses: groupRows,
      recurringPayments: recurringRows,
      budgets: budgetRows,
      goals: goalRows,
    };
  }

  private async profile(scope: AccessScope): Promise<ExportData['profile']> {
    // An explicit column list: the email, the password hash and the credential fields never leave.
    const [row] = await this.db
      .select({
        displayName: users.displayName,
        language: users.language,
        timeZone: users.timeZone,
        displayCurrency: users.displayCurrency,
        defaultRateType: users.defaultRateType,
      })
      .from(users)
      .where(and(scopedTo(scope, { owner: users.id })))
      .limit(1);
    if (!row) throw new Error('Data export requested for a user that does not exist');
    return row;
  }

  private async accounts(scope: AccessScope): Promise<ExportData['accounts']> {
    const rows = await this.db
      .select({
        id: accounts.id,
        name: accounts.name,
        type: accounts.type,
        currency: accounts.currency,
        openingBalance: accounts.openingBalance,
        archivedAt: accounts.archivedAt,
      })
      .from(accounts)
      .where(scopedTo(scope, { owner: accounts.ownerId }))
      .orderBy(asc(accounts.createdAt), asc(accounts.id));
    return rows.map(({ archivedAt, ...row }) => ({ ...row, archived: archivedAt !== null }));
  }

  private async categories(scope: AccessScope): Promise<ExportData['categories']> {
    const rows = await this.db
      .select({
        id: categories.id,
        kind: categories.kind,
        parentId: categories.parentId,
        name: categories.name,
        defaultKey: categories.defaultKey,
        archivedAt: categories.archivedAt,
      })
      .from(categories)
      .where(scopedTo(scope, { owner: categories.ownerId }))
      .orderBy(asc(categories.createdAt), asc(categories.id));
    return rows.map(({ archivedAt, ...row }) => ({ ...row, archived: archivedAt !== null }));
  }

  private async movements(scope: AccessScope, window: ExportWindow): Promise<ExportMovement[]> {
    const rows = await this.db
      .select({
        id: movements.id,
        type: movements.type,
        occurredAt: movements.occurredAt,
        accountId: movements.accountId,
        currency: accounts.currency,
        categoryId: movements.categoryId,
        amount: movements.amount,
        destinationAccountId: movements.destinationAccountId,
        destinationAmount: movements.destinationAmount,
        rate: movements.rate,
        rateType: movements.rateType,
        note: movements.note,
        tags: sql<string[]>`coalesce((
          select array_agg(${tags.name} order by ${movementTags.position})
          from ${movementTags}
          join ${tags} on ${tags.id} = ${movementTags.tagId} and ${tags.ownerId} = ${movementTags.ownerId}
          where ${movementTags.movementId} = ${movements.id}
            and ${movementTags.ownerId} = ${movements.ownerId}
        ), '{}')`,
        groupExpensePayment: exists(
          this.db
            .select({ one: sql`1` })
            .from(groupExpenses)
            .where(eq(groupExpenses.payerMovementId, movements.id)),
        ).mapWith(Boolean),
      })
      .from(movements)
      .innerJoin(
        accounts,
        and(eq(accounts.id, movements.accountId), eq(accounts.ownerId, movements.ownerId)),
      )
      .where(
        and(
          scopedTo(scope, { owner: movements.ownerId }),
          gte(movements.occurredAt, window.fromInstant),
          window.untilInstant ? lt(movements.occurredAt, window.untilInstant) : undefined,
        ),
      )
      .orderBy(asc(movements.occurredAt), asc(movements.id));
    return rows;
  }

  private async creditCards(scope: AccessScope): Promise<ExportData['creditCards']> {
    return this.db
      .select({
        id: creditCards.id,
        name: creditCards.name,
        closingDay: creditCards.closingDay,
        dueDay: creditCards.dueDay,
        arsAccountId: creditCards.arsAccountId,
        usdAccountId: creditCards.usdAccountId,
      })
      .from(creditCards)
      .where(scopedTo(scope, { owner: creditCards.ownerId }))
      .orderBy(asc(creditCards.createdAt), asc(creditCards.id));
  }

  private async statements(
    scope: AccessScope,
    window: ExportWindow,
  ): Promise<ExportData['statements']> {
    return this.db
      .select({
        cardId: creditCardStatements.cardId,
        period: creditCardStatements.period,
        closingDate: creditCardStatements.closingDate,
        dueDate: creditCardStatements.dueDate,
      })
      .from(creditCardStatements)
      .where(
        and(
          scopedTo(scope, { owner: creditCardStatements.ownerId }),
          gte(creditCardStatements.period, window.firstPeriod),
          window.lastPeriod ? lte(creditCardStatements.period, window.lastPeriod) : undefined,
        ),
      )
      .orderBy(asc(creditCardStatements.period), asc(creditCardStatements.cardId));
  }

  private async installmentPurchases(
    scope: AccessScope,
    window: ExportWindow,
  ): Promise<ExportInstallmentPurchase[]> {
    // A purchase with an installment from the period before the window on (its due date can fall in
    // the window), with its whole schedule so what is still owed shows too.
    const purchases = await this.db
      .select({
        id: installmentPurchases.id,
        cardId: installmentPurchases.cardId,
        categoryId: installmentPurchases.categoryId,
        currency: installmentPurchases.currency,
        totalAmount: installmentPurchases.totalAmount,
        installmentCount: installmentPurchases.installmentCount,
        purchasedOn: installmentPurchases.purchasedOn,
        note: installmentPurchases.note,
        cancelledAt: installmentPurchases.cancelledAt,
      })
      .from(installmentPurchases)
      .where(
        and(
          scopedTo(scope, { owner: installmentPurchases.ownerId }),
          exists(
            this.db
              .select({ one: sql`1` })
              .from(installments)
              .where(
                and(
                  eq(installments.purchaseId, installmentPurchases.id),
                  eq(installments.ownerId, installmentPurchases.ownerId),
                  gte(installments.period, window.firstPeriod),
                  window.lastPeriod ? lte(installments.period, window.lastPeriod) : undefined,
                ),
              ),
          ),
        ),
      )
      .orderBy(asc(installmentPurchases.purchasedOn), asc(installmentPurchases.id));
    if (purchases.length === 0) return [];

    const schedule = await this.db
      .select({
        purchaseId: installments.purchaseId,
        number: installments.number,
        period: installments.period,
        amount: installments.amount,
      })
      .from(installments)
      .where(
        and(
          scopedTo(scope, { owner: installments.ownerId }),
          inArray(
            installments.purchaseId,
            purchases.map((purchase) => purchase.id),
          ),
        ),
      )
      .orderBy(asc(installments.purchaseId), asc(installments.number));

    const byPurchase = new Map<string, ExportInstallmentPurchase['installments']>();
    for (const { purchaseId, ...installment } of schedule) {
      const list = byPurchase.get(purchaseId) ?? [];
      list.push(installment);
      byPurchase.set(purchaseId, list);
    }
    return purchases.map(({ cancelledAt, ...purchase }) => ({
      ...purchase,
      cancelled: cancelledAt !== null,
      installments: byPurchase.get(purchase.id) ?? [],
    }));
  }

  private async groupExpenses(
    scope: AccessScope,
    window: ExportWindow,
  ): Promise<ExportGroupExpense[]> {
    assertIssuedScope(scope);
    // The group tables are reached only through the caller's own member rows, and only the caller's
    // own share is read: another member's share never leaves (NFR-01).
    const rows = await this.db
      .select({
        id: groupExpenses.id,
        groupId: groupExpenses.groupId,
        groupName: groups.name,
        occurredAt: groupExpenses.occurredAt,
        description: groupExpenses.description,
        categoryName: groupCategories.name,
        categoryDefaultKey: groupCategories.defaultKey,
        currency: groupExpenses.currency,
        amount: groupExpenses.amount,
        myShare: sql<string>`coalesce(${groupExpenseShares.amount}, 0)::text`,
        paidByMe: sql<boolean>`${groupExpenses.payerMemberId} = ${groupMembers.id}`,
        purchaseId: groupExpenses.installmentPurchaseId,
        number: groupExpenses.installmentNumber,
      })
      .from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .innerJoin(groupExpenses, eq(groupExpenses.groupId, groupMembers.groupId))
      .leftJoin(groupCategories, eq(groupCategories.id, groupExpenses.categoryId))
      .leftJoin(
        groupExpenseShares,
        and(
          eq(groupExpenseShares.expenseId, groupExpenses.id),
          eq(groupExpenseShares.memberId, groupMembers.id),
        ),
      )
      .where(
        and(
          eq(groupMembers.userId, scope.userId),
          gte(groupExpenses.occurredAt, window.fromInstant),
          window.untilInstant ? lt(groupExpenses.occurredAt, window.untilInstant) : undefined,
          or(
            sql`${groupExpenseShares.amount} > 0`,
            eq(groupExpenses.payerMemberId, groupMembers.id),
          ),
        ),
      )
      .orderBy(asc(groupExpenses.occurredAt), asc(groupExpenses.id));
    return rows.map(({ purchaseId, number, ...row }) => ({
      ...row,
      myShare: BigInt(row.myShare),
      // Another member's purchase never leaves.
      installment:
        row.paidByMe && purchaseId !== null && number !== null ? { purchaseId, number } : null,
    }));
  }

  private async recurringPayments(scope: AccessScope): Promise<ExportData['recurringPayments']> {
    return this.db
      .select({
        id: recurringPayments.id,
        name: recurringPayments.name,
        amount: recurringPayments.amount,
        accountId: recurringPayments.accountId,
        categoryId: recurringPayments.categoryId,
        frequency: recurringPayments.frequency,
        startDate: recurringPayments.startDate,
        endDate: recurringPayments.endDate,
        mode: recurringPayments.mode,
        status: recurringPayments.status,
      })
      .from(recurringPayments)
      .where(scopedTo(scope, { owner: recurringPayments.ownerId }))
      .orderBy(asc(recurringPayments.createdAt), asc(recurringPayments.id));
  }

  private async goals(scope: AccessScope): Promise<ExportGoal[]> {
    const [goalRows, entryRows] = await Promise.all([
      this.db
        .select({
          id: goals.id,
          name: goals.name,
          currency: goals.currency,
          targetAmount: goals.targetAmount,
          targetDate: goals.targetDate,
          linkedAccountId: goals.linkedAccountId,
          plannedAmount: goals.plannedAmount,
          plannedDay: goals.plannedDay,
        })
        .from(goals)
        .where(scopedTo(scope, { owner: goals.ownerId }))
        .orderBy(asc(goals.createdAt), asc(goals.id)),
      this.db
        .select({
          goalId: goalEntries.goalId,
          kind: goalEntries.kind,
          amount: goalEntries.amount,
          note: goalEntries.note,
          createdAt: goalEntries.createdAt,
        })
        .from(goalEntries)
        .where(scopedTo(scope, { owner: goalEntries.ownerId }))
        .orderBy(asc(goalEntries.createdAt), asc(goalEntries.id)),
    ]);
    const byGoal = new Map<string, ExportGoal['entries']>();
    for (const { goalId, ...entry } of entryRows) {
      const list = byGoal.get(goalId) ?? [];
      list.push(entry);
      byGoal.set(goalId, list);
    }
    return goalRows.map((goal) => ({ ...goal, entries: byGoal.get(goal.id) ?? [] }));
  }

  private async budgets(scope: AccessScope, window: ExportWindow): Promise<ExportBudget[]> {
    // The version in force today: the latest one that starts on or before today.
    const versions = await this.db
      .selectDistinctOn([budgetVersions.budgetId], {
        id: budgets.id,
        versionId: budgetVersions.id,
        name: budgetVersions.name,
        currency: budgets.currency,
        amount: budgetVersions.amount,
        rollover: budgetVersions.rollover,
        effectiveFrom: budgetVersions.effectiveFrom,
      })
      .from(budgetVersions)
      .innerJoin(
        budgets,
        and(eq(budgets.id, budgetVersions.budgetId), eq(budgets.ownerId, budgetVersions.ownerId)),
      )
      .where(
        and(
          scopedTo(scope, { owner: budgetVersions.ownerId }),
          lte(budgetVersions.effectiveFrom, window.to),
        ),
      )
      .orderBy(asc(budgetVersions.budgetId), desc(budgetVersions.effectiveFrom));
    if (versions.length === 0) return [];

    const links = await this.db
      .select({
        versionId: budgetVersionCategories.versionId,
        categoryId: budgetVersionCategories.categoryId,
      })
      .from(budgetVersionCategories)
      .where(
        and(
          scopedTo(scope, { owner: budgetVersionCategories.ownerId }),
          inArray(
            budgetVersionCategories.versionId,
            versions.map((version) => version.versionId),
          ),
        ),
      )
      .orderBy(asc(budgetVersionCategories.categoryId));

    const byVersion = new Map<string, string[]>();
    for (const link of links) {
      const list = byVersion.get(link.versionId) ?? [];
      list.push(link.categoryId);
      byVersion.set(link.versionId, list);
    }
    return versions
      .map(({ versionId, ...budget }) => ({
        ...budget,
        categoryIds: byVersion.get(versionId) ?? [],
      }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }
}
