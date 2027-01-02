import type { AccessScope } from '../../shared/access';
import { toMovementFilters, type MovementFilterOptions } from './movement-filter-options';
import type { MovementSummaryReader, MovementSummaryRow } from './ports/movement-summary-reader';
import type { ReceivedGroupPayments } from './ports/received-group-payments';
import type { GroupSummaryRow, SpendingOutsideList } from './ports/spending-outside-list';
import type { UserPreferences } from './ports/user-preferences';

export interface SummarizeMovementsDependencies {
  summaries: MovementSummaryReader;
  preferences: UserPreferences;
  outside: SpendingOutsideList;
  groupPayments: ReceivedGroupPayments;
}

/**
 * The totals of income and spending for the filters of the list, by category and currency. What is
 * spent is the rule of the reports (P-08), so it is not only the listed movements.
 */
export class SummarizeMovements {
  constructor(private readonly deps: SummarizeMovementsDependencies) {}

  async execute(
    scope: AccessScope<'read'>,
    options: MovementFilterOptions,
  ): Promise<MovementSummaryRow[]> {
    const filters = await toMovementFilters(scope, options, this.deps.preferences);
    const [listed, outside] = await Promise.all([
      this.deps.summaries.summarize(scope, filters),
      this.deps.outside.rows(scope, options),
    ]);
    const merged = new Map<string, MovementSummaryRow>();
    for (const row of [...listed, ...outside]) {
      const key = `${row.type}|${row.currency}|${String(row.categoryId)}`;
      const known = merged.get(key);
      if (known === undefined) merged.set(key, { ...row });
      else {
        known.amount += row.amount;
        known.count += row.count;
      }
    }
    return [...merged.values()];
  }

  /**
   * What the groups add for the same filters. A text search keeps only the payments it lists.
   */
  async groups(
    scope: AccessScope<'read'>,
    options: MovementFilterOptions,
  ): Promise<GroupSummaryRow[]> {
    if (options.q === undefined) return this.deps.outside.groupAmounts(scope, options);
    const found = await this.deps.groupPayments.list(scope, options);
    if (found.length === 0) return [];
    return this.deps.outside.groupAmounts(scope, options, new Set(found.map(({ id }) => id)));
  }
}
