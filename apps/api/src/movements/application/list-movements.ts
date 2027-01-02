import {
  AppError,
  LIST_MOVEMENTS_MAX_LIMIT,
  todayInTimeZone,
  type MovementGroupLink,
} from '@pesly/shared';
import type { AccessScope } from '../../shared/access';
import type { Movement } from '../domain/movement';
import { toMovementFilters, type MovementFilterOptions } from './movement-filter-options';
import type { MovementRepository } from './ports/movement-repository';
import type { GroupPaymentRow, ReceivedGroupPayments } from './ports/received-group-payments';
import type { InstallmentPurchaseRow, SpendingOutsideList } from './ports/spending-outside-list';
import type { UserPreferences } from './ports/user-preferences';

export interface ListMovementsDependencies {
  movements: MovementRepository;
  preferences: UserPreferences;
  outside: SpendingOutsideList;
  groupPayments: ReceivedGroupPayments;
}

/** `from` and `to` are local `YYYY-MM-DD` days, both inclusive. */
export interface ListMovementsOptions extends MovementFilterOptions {
  limit: number;
  offset: number;
  withCardPurchases?: 'true' | 'false';
}

export class ListMovements {
  constructor(private readonly deps: ListMovementsDependencies) {}

  async execute(
    scope: AccessScope<'read'>,
    options: ListMovementsOptions,
  ): Promise<{
    items: Movement[];
    total: number;
    groupLinks: Record<string, MovementGroupLink>;
    installmentPurchases: InstallmentPurchaseRow[];
    groupPayments: GroupPaymentRow[];
    cardRefundIds: string[];
  }> {
    const { limit, offset, withCardPurchases, ...filterOptions } = options;
    const complete = withCardPurchases === 'true';
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > LIST_MOVEMENTS_MAX_LIMIT ||
      !Number.isInteger(offset) ||
      offset < 0
    ) {
      throw new AppError('VALIDATION_FAILED', 'limit or offset out of range');
    }
    const filters = await toMovementFilters(scope, filterOptions, this.deps.preferences);
    // Past the first page the row before it is read too: it says which days are already answered.
    const lead = complete && offset > 0 ? 1 : 0;
    const read = await this.deps.movements.list(scope, {
      limit: limit + lead,
      offset: offset - lead,
      filters: complete ? { ...filters, refundsAsSpending: true } : filters,
    });
    const previous = lead === 1 ? read.items[0] : undefined;
    const page = { items: read.items.slice(lead), total: read.total };
    const groupLinks = await this.deps.movements.groupLinks(
      scope,
      page.items.map((item) => item.id),
    );
    if (!complete) {
      return {
        ...page,
        groupLinks,
        installmentPurchases: [],
        groupPayments: [],
        cardRefundIds: [],
      };
    }
    const [installmentPurchases, groupPayments, cardRefundIds] = await Promise.all([
      this.purchasesOfPage(scope, options, page, previous),
      this.paymentsOfPage(scope, options, page, previous),
      this.deps.outside.cardRefundIds(
        scope,
        page.items.map((item) => item.id),
      ),
    ]);
    return { ...page, groupLinks, installmentPurchases, groupPayments, cardRefundIds };
  }

  /**
   * The group payments between the movements of this page: from its oldest movement up to, not
   * including, the oldest of the page before. As with the purchases, every one is answered once.
   */
  private async paymentsOfPage(
    scope: AccessScope<'read'>,
    options: ListMovementsOptions,
    page: { items: Movement[]; total: number },
    previous: Movement | undefined,
  ): Promise<GroupPaymentRow[]> {
    const { offset } = options;
    if (offset > 0 && page.items.length === 0) return [];
    const payments = await this.deps.groupPayments.list(scope, options);
    const last = offset + page.items.length >= page.total ? undefined : page.items.at(-1);
    const listed = payments.filter(
      ({ occurredAt }) =>
        (previous === undefined || occurredAt < previous.occurredAt) &&
        (last === undefined || occurredAt >= last.occurredAt),
    );
    if (listed.length === 0) return listed;
    const returned = new Map(
      (await this.deps.outside.groupPaymentLines(scope))
        .filter(({ kind }) => kind === 'returned')
        .map(({ paymentId, amount }) => [paymentId, amount]),
    );
    return listed.map((payment) => {
      const part = returned.get(payment.id);
      return part === undefined ? payment : { ...payment, returned: part };
    });
  }

  /**
   * The purchases that belong between the movements of this page: a purchase has a local day and no
   * time, so a page takes the days from its oldest movement up to, not including, the oldest day of
   * the page before. The first page has no upper end and the last one no lower end, so every
   * purchase is answered once, whatever the page size.
   */
  private async purchasesOfPage(
    scope: AccessScope<'read'>,
    options: ListMovementsOptions,
    page: { items: Movement[]; total: number },
    previous: Movement | undefined,
  ): Promise<InstallmentPurchaseRow[]> {
    const { offset } = options;
    // Past the end: the last page already answered every older purchase.
    if (offset > 0 && page.items.length === 0) return [];
    const purchases = await this.deps.outside.installmentPurchases(scope, options);
    if (purchases.length === 0) return purchases;

    const { timeZone } = await this.deps.preferences.find(scope.userId);
    const dayOf = (movement: Movement) => todayInTimeZone(movement.occurredAt, timeZone);
    const last = offset + page.items.length >= page.total ? undefined : page.items.at(-1);
    const before = previous === undefined ? undefined : dayOf(previous);
    const since = last === undefined ? undefined : dayOf(last);
    return purchases.filter(
      ({ purchasedOn }) =>
        (before === undefined || purchasedOn < before) &&
        (since === undefined || purchasedOn >= since),
    );
  }
}
