import { matchingCategoryIds } from '../db/search-categories';
import { and, eq, inArray } from 'drizzle-orm';
import {
  addGroupLine,
  DrizzleFlowReader,
  groupLinesIn,
  matchShareCategory,
  noGroupAmounts,
  type FlowWindow,
  type GroupLine,
} from '../../../reports';
import { scopedTo } from '../../../shared/access/infrastructure/drizzle-access-scope';
import type { AccessScope } from '../../../shared/access';
import type { Database } from '../../../shared/db/client';
import { localDayRange } from '../../application/local-day-range';
import type { MovementFilterOptions } from '../../application/movement-filter-options';
import { movementCardStatements } from '../db/schema';
import type { MovementSummaryRow } from '../../application/ports/movement-summary-reader';
import type {
  GroupSummaryRow,
  InstallmentPurchaseRow,
  SpendingOutsideList,
} from '../../application/ports/spending-outside-list';
import type { Clock } from '../../application/ports/clock';
import type { UserPreferences } from '../../application/ports/user-preferences';

/** The bounds of a filter that was not given. */
const FIRST_DAY = '0001-01-01';
const LAST_DAY = '9999-12-31';

/** The installment purchases, shares and refunds of the reports, as summary rows. */
/** As in the reports: an installment purchase has no account or tag, and is an expense. */
function countsPurchases({ type, accountId, tag }: MovementFilterOptions): boolean {
  return (type === undefined || type === 'expense') && accountId === undefined && tag === undefined;
}

function inCategory(
  purchase: { categoryId: string; topCategoryId: string },
  categoryId: string | undefined,
): boolean {
  return (
    categoryId === undefined ||
    purchase.categoryId === categoryId ||
    purchase.topCategoryId === categoryId
  );
}

export class ReportsSpendingOutsideList implements SpendingOutsideList {
  private readonly flows: DrizzleFlowReader;

  constructor(
    private readonly db: Database,
    private readonly preferences: UserPreferences,
    clock?: Clock,
  ) {
    this.flows = new DrizzleFlowReader(db, clock);
  }

  async groupPaymentLines(scope: AccessScope<'read'>): Promise<GroupLine[]> {
    const lines = await this.flows.groupLines(scope);
    return lines.filter((line) => line.paymentId !== null);
  }

  async groupAmounts(
    scope: AccessScope<'read'>,
    { type, accountId, categoryId, tag, from, to }: MovementFilterOptions,
    paymentIds?: ReadonlySet<string>,
  ): Promise<GroupSummaryRow[]> {
    // Nothing of a group has a category or a tag, and none of it is one type of movement alone.
    if (categoryId !== undefined || tag !== undefined || type === 'expense') return [];
    const { timeZone } = await this.preferences.find(scope.userId);
    const range = localDayRange(from, to, timeZone);
    const lines = groupLinesIn(await this.flows.groupLines(scope), {
      from: range.occurredFrom ?? new Date(`${FIRST_DAY}T00:00:00Z`),
      before: range.occurredBefore ?? new Date(`${LAST_DAY}T00:00:00Z`),
      accountId,
    }).filter(
      ({ paymentId }) =>
        paymentIds === undefined || (paymentId !== null && paymentIds.has(paymentId)),
    );
    const rows = new Map<string, GroupSummaryRow>();
    for (const { kind, currency, amount, accountId: account } of lines) {
      const row = rows.get(currency) ?? { currency, ...noGroupAmounts() };
      rows.set(currency, row);
      addGroupLine(row, { kind, hasAccount: account !== null }, amount);
    }
    return [...rows.values()];
  }

  async installmentPurchases(
    scope: AccessScope<'read'>,
    options: MovementFilterOptions,
  ): Promise<InstallmentPurchaseRow[]> {
    if (!countsPurchases(options)) return [];
    const rows = await this.flows.installmentPurchaseRows(scope, {
      from: options.from ?? FIRST_DAY,
      to: options.to ?? LAST_DAY,
    });
    const phrase = options.q?.toLowerCase();
    const categoryMatches =
      options.q === undefined
        ? new Set<string>()
        : new Set(
            (await this.db.execute(matchingCategoryIds(scope, options.q))).rows.map((row) =>
              String(row.id),
            ),
          );
    return rows
      .filter(
        (row) =>
          inCategory(row, options.categoryId) &&
          (phrase === undefined ||
            row.note?.toLowerCase().includes(phrase) ||
            categoryMatches.has(row.categoryId)),
      )
      .map((row) => ({
        id: row.id,
        cardId: row.cardId,
        cardName: row.cardName,
        categoryId: row.categoryId,
        currency: row.currency,
        amount: row.sum,
        installmentCount: row.installmentCount,
        purchasedOn: row.purchasedOn,
        note: row.note,
      }));
  }

  async cardRefundIds(
    scope: AccessScope<'read'>,
    movementIds: readonly string[],
  ): Promise<string[]> {
    if (movementIds.length === 0) return [];
    const rows = await this.db
      .select({ id: movementCardStatements.movementId })
      .from(movementCardStatements)
      .where(
        and(
          scopedTo(scope, { owner: movementCardStatements.ownerId }),
          eq(movementCardStatements.kind, 'refund'),
          inArray(movementCardStatements.movementId, [...movementIds]),
        ),
      );
    return rows.map((row) => row.id);
  }

  async rows(
    scope: AccessScope<'read'>,
    options: MovementFilterOptions,
  ): Promise<MovementSummaryRow[]> {
    const { type, accountId, tag, categoryId, from, to } = options;
    if (type !== undefined && type !== 'expense') return [];
    if (options.q !== undefined) {
      const matches = await this.installmentPurchases(scope, options);
      return matches.map((item) => ({
        categoryId: item.categoryId,
        currency: item.currency,
        type: 'expense',
        amount: item.amount,
        count: 1,
      }));
    }
    const { timeZone } = await this.preferences.find(scope.userId);
    const range = localDayRange(from, to, timeZone);
    const window: FlowWindow = {
      from: range.occurredFrom ?? new Date(`${FIRST_DAY}T00:00:00Z`),
      before: range.occurredBefore ?? new Date(`${LAST_DAY}T00:00:00Z`),
      timeZone,
      ...(accountId === undefined ? {} : { accountId }),
      ...(tag === undefined ? {} : { tag }),
    };
    // As in the reports: a share and an installment purchase have no account or tag to filter by.
    const filtered = accountId !== undefined || tag !== undefined;
    const [installments, shares, refunds, categories] = await Promise.all([
      !countsPurchases(options)
        ? []
        : this.flows.installmentRows(scope, { from: from ?? FIRST_DAY, to: to ?? LAST_DAY }),
      filtered ? [] : this.flows.shareRows(scope, window),
      // A refund has no category, so a category filter matches none.
      categoryId === undefined ? this.flows.refundRows(scope, window) : [],
      filtered ? [] : this.flows.topCategories(scope),
    ]);

    const row = (
      category: string | null,
      source: { currency: 'ARS' | 'USD'; count: number },
      amount: bigint,
    ): MovementSummaryRow => ({
      categoryId: category,
      currency: source.currency,
      type: 'expense',
      amount,
      count: source.count,
    });
    return [
      ...installments
        .filter((item) => inCategory(item, categoryId))
        .map((item) => row(item.categoryId, item, item.sum)),
      ...shares.flatMap((item) => {
        const matched = matchShareCategory(
          { name: item.categoryName, defaultKey: item.categoryDefaultKey },
          categories,
        );
        return categoryId === undefined || matched === categoryId
          ? [row(matched, item, item.sum)]
          : [];
      }),
      ...refunds.map((item) => row(null, item, -item.sum)),
    ];
  }
}
