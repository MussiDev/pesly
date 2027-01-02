import type { AccessScope } from '../../../shared/access';
import type { FlowCurrency } from '../../domain/conversion';
import type { TopCategory } from '../../domain/flows';
import type { GroupLineReader } from './group-line-reader';

/** Half-open `[from, before)` instants, the zone that buckets months, and the optional filters. */
export interface FlowWindow {
  from: Date;
  before: Date;
  timeZone: string;
  accountId?: string;
  tag?: string;
}

/** Sum of the expense or income movements of one (month, top category, currency, rate) group. */
export interface PersonalFlowRow {
  /** `YYYY-MM` in the window's zone. */
  month: string;
  type: 'expense' | 'income';
  topCategoryId: string;
  currency: FlowCurrency;
  /** The frozen rate, ARS per USD scaled by 10,000. */
  rate: bigint;
  sum: bigint;
  count: number;
}

/** Sum of the caller's shares of one (month, group category, currency, payer rate) group. */
export interface ShareFlowRow {
  month: string;
  categoryName: string | null;
  categoryDefaultKey: string | null;
  currency: FlowCurrency;
  /** The caller's own payer movement rate; null when someone else paid. */
  rate: bigint | null;
  sum: bigint;
  /** Shares, not rows of the grouping. */
  count: number;
}

/**
 * Sum of the installment purchases of one (purchase month, category, currency) group, each counted
 * whole on its purchase day.
 */
export interface InstallmentFlowRow {
  /** `YYYY-MM` of the purchase day. */
  month: string;
  topCategoryId: string;
  /** The purchase's own category: the top one or a subcategory of it. */
  categoryId: string;
  currency: FlowCurrency;
  /** Installment purchases store no frozen rate. */
  rate: null;
  sum: bigint;
  /** Purchases, not installments. */
  count: number;
}

/** Sum of the card refunds of one (month, currency) group, as a positive amount. */
export interface RefundFlowRow {
  month: string;
  currency: FlowCurrency;
  /** A refund is stored as an adjustment, which has no frozen rate. */
  rate: null;
  sum: bigint;
  count: number;
}

/** What of a group falls inside the narrower range a read was also asked about. */
export interface FlowPart {
  sum: bigint;
  count: number;
}

/** Local calendar days, `YYYY-MM-DD`, both inclusive. */
export interface DayRange {
  from: string;
  to: string;
}

/**
 * Aggregated flows of the caller, one statement per method (never one per month or row). Amounts
 * are minor units of the row currency, unconverted; conversion is the domain's job. The use cases
 * call `shareRows` and `installmentRows` only when `accountId` and `tag` are both unset.
 */
export interface FlowReader extends GroupLineReader {
  personalRows(scope: AccessScope, window: FlowWindow): Promise<PersonalFlowRow[]>;
  shareRows(scope: AccessScope, window: FlowWindow): Promise<ShareFlowRow[]>;
  /**
   * Installment purchases bought within the days. With `part`, days inside those, each row also
   * carries what of it falls there, so comparing two periods costs one statement.
   */
  installmentRows(
    scope: AccessScope,
    days: DayRange,
    part?: DayRange,
  ): Promise<(InstallmentFlowRow & { part?: FlowPart })[]>;
  /** Card refunds inside the window; the account and tag filters apply. `part` as above. */
  refundRows(
    scope: AccessScope,
    window: FlowWindow,
    part?: { from: Date; before: Date },
  ): Promise<(RefundFlowRow & { part?: FlowPart })[]>;
  /** The caller's top-level expense categories, oldest first. */
  topCategories(scope: AccessScope): Promise<TopCategory[]>;
}
