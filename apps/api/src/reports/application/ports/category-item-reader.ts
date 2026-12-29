import type { AccessScope } from '../../../shared/access';
import type {
  DayRange,
  FlowWindow,
  InstallmentFlowRow,
  PersonalFlowRow,
  ShareFlowRow,
} from './flow-reader';

/** One movement of the category: a row of the flows with a single movement in it. */
export interface PersonalItemRow extends Omit<PersonalFlowRow, 'month'> {
  movementId: string;
  /** `YYYY-MM-DD` in the window's zone. */
  day: string;
  note: string | null;
  categoryId: string;
  categoryName: string | null;
  categoryDefaultKey: string | null;
}

/** One installment purchase, whole. */
export interface InstallmentItemRow extends Omit<InstallmentFlowRow, 'month'> {
  purchaseId: string;
  cardId: string;
  installmentCount: number;
  /** The purchase day. */
  day: string;
  note: string | null;
  categoryName: string | null;
  categoryDefaultKey: string | null;
}

export interface ShareItemRow extends ShareFlowRow {
  expenseId: string;
  /** Grouping key of the flows: the group category. */
  groupCategoryId: string;
  groupId: string;
  groupName: string;
  day: string;
  description: string;
}

/**
 * The flows of `FlowReader` one item per row (`count` is 1), so the category detail lists what
 * the dashboard adds up. Personal and installment reads are narrowed to one top-level
 * category; a share is matched to a category by name, so every share of the window is read.
 */
export interface CategoryItemReader {
  personalItems(
    scope: AccessScope,
    window: FlowWindow,
    topCategoryId: string,
  ): Promise<PersonalItemRow[]>;
  installmentItems(
    scope: AccessScope,
    days: DayRange,
    topCategoryId: string,
  ): Promise<InstallmentItemRow[]>;
  shareItems(scope: AccessScope, window: FlowWindow): Promise<ShareItemRow[]>;
}
