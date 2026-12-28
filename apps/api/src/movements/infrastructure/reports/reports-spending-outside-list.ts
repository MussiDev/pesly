import { DrizzleFlowReader, matchShareCategory, type FlowWindow } from '../../../reports';
import type { AccessScope } from '../../../shared/access';
import type { Database } from '../../../shared/db/client';
import { localDayRange } from '../../application/local-day-range';
import type { MovementFilterOptions } from '../../application/movement-filter-options';
import type { MovementSummaryRow } from '../../application/ports/movement-summary-reader';
import type { SpendingOutsideList } from '../../application/ports/spending-outside-list';
import type { UserPreferences } from '../../application/ports/user-preferences';

/** The bounds of a filter that was not given. */
const FIRST_DAY = '0001-01-01';
const LAST_DAY = '9999-12-31';

/** The installment purchases, shares and refunds of the reports, as summary rows. */
export class ReportsSpendingOutsideList implements SpendingOutsideList {
  private readonly flows: DrizzleFlowReader;

  constructor(
    db: Database,
    private readonly preferences: UserPreferences,
  ) {
    this.flows = new DrizzleFlowReader(db);
  }

  async rows(
    scope: AccessScope<'read'>,
    options: MovementFilterOptions,
  ): Promise<MovementSummaryRow[]> {
    const { type, accountId, tag, categoryId, from, to } = options;
    if (type !== undefined && type !== 'expense') return [];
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
      filtered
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
        .filter(
          (item) =>
            categoryId === undefined ||
            item.categoryId === categoryId ||
            item.topCategoryId === categoryId,
        )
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
