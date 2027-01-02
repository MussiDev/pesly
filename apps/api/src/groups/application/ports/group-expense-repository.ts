import type { AccountCurrency, ExpenseSnapshot, GroupSplitMode, RateType } from '@pesly/shared';
import type { DefaultSplit, GroupExpense, PersonalShare } from '../../domain/group-expense';
import type { AutomaticCategoryChange } from '@pesly/shared';
import type { PayerMovementToRecord } from './payer-movement-recorder';

export interface NewGroupExpenseShare {
  memberId: string;
  amount: bigint;
  basisPoints: number | null;
}

/** The log entry written with the expense (spec D10); `createdAt` comes from the `Clock`. */
export interface NewExpenseActivity {
  action: 'expense_created';
  memberId: string;
  createdAt: Date;
  /** True when the expense was created from an existing movement (spec 05i D7). */
  fromMovement: boolean;
}

/** An existing movement adopted as the payer's movement; the values are those the use case saw. */
export interface AdoptedMovement {
  userId: string;
  movementId: string;
  expectedAmount: bigint;
  expectedOccurredAt: Date;
}

/** The card installment an expense is sent from; the amount is the one the use case saw. */
export interface SentInstallment {
  userId: string;
  purchaseId: string;
  number: number;
  expectedAmount: bigint;
}

/** The saved expense plus what the automatic category resolution did (spec 05i D18). */
export type SavedExpense = GroupExpense & { autoCategory: AutomaticCategoryChange | null };

export interface NewGroupExpense {
  /** Chosen by the client; a taken one is `ResourceNotFound` and writes nothing. */
  id?: string;
  groupId: string;
  payerMemberId: string;
  createdByMemberId: string;
  amount: bigint;
  currency: AccountCurrency;
  occurredAt: Date;
  /** Null only with `adoptedMovement` or `installment`: the repository resolves the automatic category (D18). */
  categoryId: string | null;
  description: string;
  splitMode: GroupSplitMode;
  /** Shares already allocated: they add up to `amount`. */
  shares: NewGroupExpenseShare[];
  activity: NewExpenseActivity;
  /** Set only when the caller is the payer; recorded in the same transaction. */
  payerMovement: PayerMovementToRecord | null;
  /** Mutually exclusive with `payerMovement`: links an existing movement instead of recording one. */
  adoptedMovement: AdoptedMovement | null;
  /** Set only for an installment, which never has a payer movement: its purchase already counts. */
  installment?: SentInstallment;
}

/**
 * The log entry written with an edit or a deletion (spec D7). `before` is the snapshot the use
 * case read; `after` is the snapshot of the new values and null for a deletion. `createdAt` comes
 * from the `Clock`.
 */
export interface ExpenseChangeActivity {
  action: 'expense_updated' | 'expense_deleted';
  memberId: string;
  createdAt: Date;
  before: ExpenseSnapshot;
  after: ExpenseSnapshot | null;
}

/**
 * A full replacement of the editable fields (spec D2): currency, payer and creator stay as stored.
 */
export interface UpdateGroupExpenseData {
  groupId: string;
  expenseId: string;
  /** The version the client saw; compared with the stored one under lock (spec 04e D2). */
  baseVersion: number;
  amount: bigint;
  occurredAt: Date;
  categoryId: string;
  description: string;
  splitMode: GroupSplitMode;
  /** Shares already allocated: they add up to `amount`. They replace the stored ones. */
  shares: NewGroupExpenseShare[];
  /** The group's default rate type, for the payer movement rewrite (spec D6). */
  rateType: RateType;
  activity: ExpenseChangeActivity & { action: 'expense_updated'; after: ExpenseSnapshot };
}

export interface DeleteGroupExpenseData {
  groupId: string;
  expenseId: string;
  baseVersion: number;
  rateType: RateType;
  activity: ExpenseChangeActivity & { action: 'expense_deleted'; after: null };
}

export interface ListExpensesQuery {
  limit: number;
  /** Opaque; produced by a previous page. */
  cursor?: string;
  /** Keeps only expenses of these categories (already validated, 1 to 50 distinct ids). */
  categoryIds?: readonly string[];
  /** Keeps only what this member paid. */
  payerMemberId?: string;
  /** Inclusive UTC bounds on `occurredAt`. */
  from?: Date;
  to?: Date;
}

export interface ListPersonalSharesQuery {
  limit: number;
  cursor?: string;
  /** Inclusive UTC bounds on `occurredAt`. */
  from?: Date;
  to?: Date;
}

export interface GroupExpensePageResult {
  items: GroupExpense[];
  nextCursor: string | null;
}

export interface PersonalSharesPageResult {
  items: PersonalShare[];
  nextCursor: string | null;
}

/**
 * Newest first (`occurred_at desc, id desc`), keyset pages. Every read is scoped by group id (or,
 * for the personal view, by the user's own member rows); the use case checks membership first.
 */
/** What the payer of an expense that has no movement links to it afterwards (FEAT-008). */
export interface LinkPayerMovementData {
  groupId: string;
  expenseId: string;
  /** The payer: the caller, a registered member of the group. */
  payerUserId: string;
  link:
    | { mode: 'create'; movement: PayerMovementToRecord }
    | { mode: 'adopt'; movementId: string; expectedAmount: bigint; expectedOccurredAt: Date };
}

export interface GroupExpenseRepository {
  /**
   * One transaction: the expense, its shares, the log row and, when `payerMovement` is set, the
   * movement through the `PayerMovementRecorder` on the same unit of work; the movement id lands
   * in `payerMovementId`. Any failure leaves nothing behind.
   */
  saveExpense(data: NewGroupExpense): Promise<SavedExpense>;
  /**
   * One transaction under the group row `for share` (spec D4): load the expense in the group
   * (`ResourceNotFound` when it is gone), recompute under lock which members' balances change
   * (`expenseChangedMembers`) and throw `GroupRecordFormerMember` when one of them is no longer an
   * active member, replace the fields and the shares, insert the log row with `before` taken from
   * the row read under lock (spec D10) and, when `payerMovementId` is set, call
   * `PayerMovementRecorder.update` on the same unit under the payer's own scope (spec D6). A null
   * `payerMovementId` touches no movement. Right after the row is read under lock, a `baseVersion`
   * different from the stored `version` (older or newer) throws `GroupRecordConflictError` with the
   * stored record and writes nothing; otherwise the version grows by 1 (spec 04e D1, D3). Any
   * failure leaves nothing behind.
   */
  updateExpense(data: UpdateGroupExpenseData): Promise<GroupExpense>;
  /**
   * Same locks and checks as `updateExpense` with no new values: the expense and its shares go,
   * the log row is written, and `PayerMovementRecorder.remove` runs when `payerMovementId` is set.
   * The same `baseVersion` check applies before anything is removed.
   */
  deleteExpense(data: DeleteGroupExpenseData): Promise<void>;
  /**
   * One transaction, with the locks of an expense change (group, then the adopted movement, then the
   * expense row, then the payer member): re-check that the expense has no movement
   * (`GroupExpenseAlreadyLinked`) and that the payer is still the caller; `create` records the movement
   * through the `PayerMovementRecorder` on the same unit, `adopt` re-checks the movement under its lock
   * (`GroupMovementChanged`, `GroupMovementAlreadySent`); then set `payerMovementId` and
   * `adoptedMovement` and nothing else: no version, no shares, no log row (FEAT-008).
   */
  linkPayerMovement(data: LinkPayerMovementData): Promise<GroupExpense>;
  listExpenses(groupId: string, query: ListExpensesQuery): Promise<GroupExpensePageResult>;
  /** Null when the expense does not exist or belongs to another group. */
  getExpense(groupId: string, expenseId: string): Promise<GroupExpense | null>;
  /** Expenses where the user's member rows pay or hold a share, across groups. */
  listPersonalShares(
    userId: string,
    query: ListPersonalSharesQuery,
  ): Promise<PersonalSharesPageResult>;
  getDefaultSplit(groupId: string): Promise<DefaultSplit>;
  /** Replaces the whole default split. */
  setDefaultSplit(groupId: string, split: DefaultSplit): Promise<DefaultSplit>;
}
