import { randomUUID } from 'node:crypto';
import {
  AUTOMATIC_SEND_CATEGORY_KEY,
  DEFAULT_CATEGORIES,
  type AccountCurrency,
  type AutomaticCategoryChange,
  type ExpenseSnapshot,
  type GroupActivityAction,
  type SettlementSnapshot,
} from '@pesly/shared';
import {
  assertChangedMembersActive,
  expenseChangedMembers,
  expenseSnapshot,
  type BalanceSources,
  type BalanceSourcesByCurrency,
  type DeleteGroupExpenseData,
  type GroupSettlement,
  type Member,
  type AdoptableMovement,
  type LinkPayerMovementData,
  type MovementCandidateRow,
  type SavedExpense,
  type PayerMovementRemoval,
  type PayerMovementUpdate,
  type UpdateGroupExpenseData,
} from '../../src/groups';
import { GroupRecordConflictError } from '../../src/groups/domain/errors';
import { GroupExpenseAlreadyLinked } from '../../src/groups/domain/group-expense';
import { ResourceNotFound } from '../../src/shared/access';
import type {
  DefaultSplit,
  GroupExpense,
  GroupExpensePageResult,
  GroupExpenseRepository,
  ListExpensesQuery,
  ListPersonalSharesQuery,
  NewGroupExpense,
  PayerAccountCheck,
  PayerMovementRecorder,
  PayerMovementToRecord,
  PersonalSharesPageResult,
  PersonalShare,
} from '../../src/groups';
import type { InMemoryGroupRepository } from './fakes';

/** The fake "transaction": what the repository stages and only commits when the write succeeds. */
export interface FakeUnitOfWork {
  movements: RecordedMovement[];
  updates: PayerMovementUpdate[];
  removals: PayerMovementRemoval[];
}

export function newUnitOfWork(): FakeUnitOfWork {
  return { movements: [], updates: [], removals: [] };
}

/** One call of update or remove, recorded when it is made (committed or not). */
export type RecordedMovementCall =
  ({ kind: 'update' } & PayerMovementUpdate) | ({ kind: 'remove' } & PayerMovementRemoval);

export interface RecordedMovement extends PayerMovementToRecord {
  id: string;
}

interface FakeAccount {
  userId: string;
  currency: 'ARS' | 'USD';
}

interface FakeCategory {
  userId: string;
  kind: 'expense' | 'income';
}

export class InMemoryPayerMovementRecorder implements PayerMovementRecorder<FakeUnitOfWork> {
  readonly accounts = new Map<string, FakeAccount>();
  readonly categories = new Map<string, FakeCategory>();
  /** Committed movements only. */
  readonly movements: RecordedMovement[] = [];
  readonly calls: RecordedMovementCall[] = [];
  /** Movements a person already has, readable for adoption (spec 05i D2). */
  readonly adoptable = new Map<string, AdoptableMovement & { userId: string }>();

  seedMovement(userId: string, movement: Partial<AdoptableMovement> = {}): string {
    const id = randomUUID();
    this.adoptable.set(id, {
      id,
      userId,
      type: 'expense',
      amount: 4_000_000n,
      currency: 'ARS',
      occurredAt: new Date('2026-10-01T12:00:00.000Z'),
      note: 'Supermercado',
      categoryId: null,
      categoryDefaultKey: null,
      linked: false,
      ...movement,
    });
    return id;
  }

  async peekAdoptable(userId: string, movementId: string): Promise<AdoptableMovement | null> {
    await Promise.resolve();
    const found = this.adoptable.get(movementId);
    if (found === undefined || found.userId !== userId) return null;
    return {
      id: found.id,
      type: found.type,
      amount: found.amount,
      currency: found.currency,
      occurredAt: found.occurredAt,
      note: found.note,
      categoryId: found.categoryId,
      categoryDefaultKey: found.categoryDefaultKey,
      linked: found.linked,
    };
  }

  async lockForAdoption(
    _unit: FakeUnitOfWork,
    userId: string,
    movementId: string,
  ): Promise<AdoptableMovement | null> {
    return this.peekAdoptable(userId, movementId);
  }

  async findPayerAccount(
    userId: string,
    movementId: string,
  ): Promise<{ accountId: string; categoryId: string | null } | null> {
    await Promise.resolve();
    const found = this.movements.find((m) => m.id === movementId && m.userId === userId);
    return found ? { accountId: found.accountId, categoryId: found.categoryId } : null;
  }

  async listCandidates(
    userId: string,
    query: { amount: bigint; currency: 'ARS' | 'USD'; limit: number },
  ): Promise<MovementCandidateRow[]> {
    await Promise.resolve();
    return [...this.adoptable.values()]
      .filter(
        (movement) =>
          movement.userId === userId &&
          movement.type === 'expense' &&
          !movement.linked &&
          movement.amount === query.amount &&
          movement.currency === query.currency,
      )
      .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
      .slice(0, query.limit)
      .map((movement) => ({
        id: movement.id,
        amount: movement.amount,
        occurredAt: movement.occurredAt,
        note: movement.note,
        accountId: 'fake-account',
        accountName: 'Fake account',
      }));
  }

  seedAccount(userId: string, currency: 'ARS' | 'USD'): string {
    const id = randomUUID();
    this.accounts.set(id, { userId, currency });
    return id;
  }

  seedCategory(userId: string, kind: 'expense' | 'income' = 'expense'): string {
    const id = randomUUID();
    this.categories.set(id, { userId, kind });
    return id;
  }

  async isUsable(check: PayerAccountCheck): Promise<boolean> {
    await Promise.resolve();
    const account = this.accounts.get(check.accountId);
    const category = this.categories.get(check.categoryId);
    return (
      account !== undefined &&
      category !== undefined &&
      account.userId === check.userId &&
      account.currency === check.currency &&
      category.userId === check.userId &&
      category.kind === 'expense'
    );
  }

  async record(unit: FakeUnitOfWork, movement: PayerMovementToRecord): Promise<{ id: string }> {
    await Promise.resolve();
    const recorded: RecordedMovement = { ...movement, id: randomUUID() };
    unit.movements.push(recorded);
    return { id: recorded.id };
  }

  async update(unit: FakeUnitOfWork, change: PayerMovementUpdate): Promise<void> {
    await Promise.resolve();
    this.calls.push({ kind: 'update', ...change });
    unit.updates.push(change);
  }

  async remove(unit: FakeUnitOfWork, removal: PayerMovementRemoval): Promise<void> {
    await Promise.resolve();
    this.calls.push({ kind: 'remove', ...removal });
    unit.removals.push(removal);
  }

  /** The commit of a unit of work: staged inserts, rewrites and deletions become visible. */
  commit(unit: FakeUnitOfWork): void {
    this.movements.push(...unit.movements);
    for (const change of unit.updates) {
      const index = this.movements.findIndex(
        (m) => m.id === change.movementId && m.userId === change.userId,
      );
      const current = this.movements[index];
      if (current === undefined) continue;
      this.movements[index] = {
        ...current,
        amount: change.amount,
        occurredAt: change.occurredAt,
        note: change.note,
        rateType: change.rateType,
      };
    }
    for (const removal of unit.removals) {
      const index = this.movements.findIndex(
        (m) => m.id === removal.movementId && m.userId === removal.userId,
      );
      if (index >= 0) this.movements.splice(index, 1);
    }
  }

  /** Account balance as derived from committed movements (an expense lowers it). */
  spentOn(accountId: string): bigint {
    return this.movements
      .filter((m) => m.accountId === accountId)
      .reduce((total, m) => total + m.amount, 0n);
  }
}

export interface ActivityRow {
  id: string;
  groupId: string;
  memberId: string;
  action: GroupActivityAction;
  subjectId: string;
  createdAt: Date;
  before: ExpenseSnapshot | SettlementSnapshot | null;
  after: ExpenseSnapshot | SettlementSnapshot | null;
  fromMovement?: boolean;
  autoCategory?: AutomaticCategoryChange | null;
}

interface MutableSources {
  paid: Map<string, bigint>;
  shares: Map<string, bigint>;
  legs: Map<string, bigint>;
}

function emptySources(): MutableSources {
  return { paid: new Map(), shares: new Map(), legs: new Map() };
}

function addTo(map: Map<string, bigint>, key: string, value: bigint): void {
  const next = (map.get(key) ?? 0n) + value;
  if (next === 0n) map.delete(key);
  else map.set(key, next);
}

/**
 * The balance sources of every group, kept up to date row by row (apply a row, or revert it with
 * the opposite sign) so 10,000 operations stay linear; the SQL aggregates derive the same values.
 */
export class FakeLedger {
  private readonly byGroup = new Map<string, Record<AccountCurrency, MutableSources>>();

  applyExpense(expense: GroupExpense, sign: 1n | -1n): void {
    const sources = this.totalsOf(expense.groupId)[expense.currency];
    addTo(sources.paid, expense.payerMemberId, expense.amount * sign);
    for (const share of expense.shares) addTo(sources.shares, share.memberId, share.amount * sign);
  }

  applySettlement(settlement: GroupSettlement, sign: 1n | -1n): void {
    for (const leg of settlement.legs) {
      const sources = this.totalsOf(settlement.groupId)[leg.currency];
      addTo(sources.legs, settlement.fromMemberId, leg.amount * sign);
      addTo(sources.legs, settlement.toMemberId, -leg.amount * sign);
    }
  }

  /** A copy, so callers cannot change the ledger. */
  sourcesOf(groupId: string): BalanceSourcesByCurrency {
    const totals = this.totalsOf(groupId);
    const copy = (sources: BalanceSources): BalanceSources => ({
      paid: new Map(sources.paid),
      shares: new Map(sources.shares),
      legs: new Map(sources.legs),
    });
    return { ARS: copy(totals.ARS), USD: copy(totals.USD) };
  }

  private totalsOf(groupId: string): Record<AccountCurrency, MutableSources> {
    let totals = this.byGroup.get(groupId);
    if (totals === undefined) {
      totals = { ARS: emptySources(), USD: emptySources() };
      this.byGroup.set(groupId, totals);
    }
    return totals;
  }
}

function encodeCursor(occurredAt: Date, id: string): string {
  return `${occurredAt.toISOString()}|${id}`;
}

function afterCursor(occurredAt: Date, id: string, cursor: string | undefined): boolean {
  if (cursor === undefined) return true;
  const [at, cursorId] = cursor.split('|');
  const time = new Date(at ?? '').getTime();
  if (occurredAt.getTime() !== time) return occurredAt.getTime() < time;
  return id < (cursorId ?? '');
}

function newestFirst(a: GroupExpense, b: GroupExpense): number {
  const byTime = b.occurredAt.getTime() - a.occurredAt.getTime();
  if (byTime !== 0) return byTime;
  return a.id < b.id ? 1 : -1;
}

/** Same contract as the Drizzle adapter; the transaction is simulated by staging then committing. */
export class InMemoryGroupExpenseRepository implements GroupExpenseRepository {
  readonly expenses: GroupExpense[] = [];
  readonly activity: ActivityRow[] = [];
  readonly defaultSplits = new Map<string, DefaultSplit>();
  readonly ledger = new FakeLedger();
  /** When set, the write fails after the movement was staged (atomicity test). */
  failAfterMovement = false;
  /** Every saveExpense call as received, so a test can see what the use case passed. */
  readonly saveCalls: NewGroupExpense[] = [];

  constructor(
    private readonly groups: InMemoryGroupRepository,
    private readonly recorder: InMemoryPayerMovementRecorder,
  ) {}

  async saveExpense(data: NewGroupExpense): Promise<SavedExpense> {
    this.saveCalls.push(data);
    const unit = newUnitOfWork();
    let payerMovementId: string | null = null;
    let autoCategory: AutomaticCategoryChange | null = null;
    let categoryId = data.categoryId ?? '';
    if (data.payerMovement !== null) {
      payerMovementId = (await this.recorder.record(unit, data.payerMovement)).id;
    }
    if (data.adoptedMovement !== null) {
      payerMovementId = data.adoptedMovement.movementId;
    }
    if (data.categoryId === null) {
      const resolved = await this.resolveAutomaticCategory(data.groupId);
      categoryId = resolved.id;
      autoCategory = resolved.change;
    }
    if (this.failAfterMovement) throw new Error('forced failure');
    const expense: GroupExpense = {
      id: data.id ?? randomUUID(),
      groupId: data.groupId,
      payerMemberId: data.payerMemberId,
      createdByMemberId: data.createdByMemberId,
      amount: data.amount,
      currency: data.currency,
      occurredAt: data.occurredAt,
      categoryId,
      description: data.description,
      splitMode: data.splitMode,
      payerMovementId,
      adoptedMovement: data.adoptedMovement !== null,
      createdAt: data.activity.createdAt,
      version: 1,
      shares: data.shares.map((share) => ({ ...share })),
    };
    this.expenses.push(expense);
    this.activity.push({
      id: randomUUID(),
      groupId: data.groupId,
      memberId: data.activity.memberId,
      action: data.activity.action,
      subjectId: expense.id,
      createdAt: data.activity.createdAt,
      before: null,
      after: null,
      fromMovement: data.activity.fromMovement,
      autoCategory,
    });
    this.ledger.applyExpense(expense, 1n);
    this.recorder.commit(unit);
    if (data.adoptedMovement !== null) {
      const adopted = this.recorder.adoptable.get(data.adoptedMovement.movementId);
      if (adopted !== undefined) adopted.linked = true;
    }
    return { ...expense, autoCategory };
  }

  /** The D18 resolution against the fake group repository: use, restore or create the default. */
  private async resolveAutomaticCategory(
    groupId: string,
  ): Promise<{ id: string; change: AutomaticCategoryChange | null }> {
    const existing = (await this.groups.listCategories(groupId)).find(
      (c) => c.defaultKey === AUTOMATIC_SEND_CATEGORY_KEY,
    );
    if (existing !== undefined && existing.archivedAt === null) {
      return { id: existing.id, change: null };
    }
    if (existing !== undefined) {
      await this.groups.updateCategory(groupId, existing.id, { archivedAt: null });
      return { id: existing.id, change: 'restored' };
    }
    const base = DEFAULT_CATEGORIES.find((c) => c.key === AUTOMATIC_SEND_CATEGORY_KEY);
    if (base === undefined) throw new Error('The automatic category is not a default');
    const created = await this.groups.addCategory(groupId, {
      defaultKey: base.key,
      name: null,
      icon: base.icon,
      color: base.color,
    });
    return { id: created.id, change: 'created' };
  }

  async updateExpense(data: UpdateGroupExpenseData): Promise<GroupExpense> {
    await Promise.resolve();
    const index = this.expenses.findIndex(
      (e) => e.groupId === data.groupId && e.id === data.expenseId,
    );
    const stored = this.expenses[index];
    if (stored === undefined) throw new ResourceNotFound();
    if (data.baseVersion !== stored.version) {
      throw new GroupRecordConflictError({ kind: 'expense', current: stored }, data.baseVersion);
    }
    // The lock-time recheck of D5, from the row read under lock.
    assertChangedMembersActive(
      expenseChangedMembers(stored, {
        payerMemberId: stored.payerMemberId,
        amount: data.amount,
        shares: data.shares,
      }),
      this.activeIds(data.groupId),
    );
    const unit = newUnitOfWork();
    if (stored.payerMovementId !== null) {
      await this.recorder.update(unit, {
        userId: this.payerUserId(stored),
        movementId: stored.payerMovementId,
        amount: data.amount,
        occurredAt: data.occurredAt,
        note: data.description,
        rateType: data.rateType,
      });
    }
    if (this.failAfterMovement) throw new Error('forced failure');
    const updated: GroupExpense = {
      ...stored,
      amount: data.amount,
      occurredAt: data.occurredAt,
      categoryId: data.categoryId,
      description: data.description,
      splitMode: data.splitMode,
      version: stored.version + 1,
      shares: data.shares.map((share) => ({ ...share })),
    };
    this.ledger.applyExpense(stored, -1n);
    this.ledger.applyExpense(updated, 1n);
    this.expenses[index] = updated;
    this.logChange(data.groupId, stored.id, { ...data.activity, before: expenseSnapshot(stored) });
    this.recorder.commit(unit);
    return updated;
  }

  async deleteExpense(data: DeleteGroupExpenseData): Promise<void> {
    await Promise.resolve();
    const index = this.expenses.findIndex(
      (e) => e.groupId === data.groupId && e.id === data.expenseId,
    );
    const stored = this.expenses[index];
    if (stored === undefined) throw new ResourceNotFound();
    if (data.baseVersion !== stored.version) {
      throw new GroupRecordConflictError({ kind: 'expense', current: stored }, data.baseVersion);
    }
    assertChangedMembersActive(expenseChangedMembers(stored, null), this.activeIds(data.groupId));
    const unit = newUnitOfWork();
    if (stored.payerMovementId !== null) {
      await this.recorder.remove(unit, {
        userId: this.payerUserId(stored),
        movementId: stored.payerMovementId,
      });
    }
    if (this.failAfterMovement) throw new Error('forced failure');
    this.ledger.applyExpense(stored, -1n);
    this.expenses.splice(index, 1);
    this.logChange(data.groupId, stored.id, { ...data.activity, before: expenseSnapshot(stored) });
    this.recorder.commit(unit);
  }

  /** Appends the log row of an edit or a deletion; the settlement fake shares it. */
  logChange(
    groupId: string,
    subjectId: string,
    activity: {
      action: GroupActivityAction;
      memberId: string;
      createdAt: Date;
      before: ExpenseSnapshot | SettlementSnapshot;
      after: ExpenseSnapshot | SettlementSnapshot | null;
    },
  ): void {
    this.activity.push({
      id: randomUUID(),
      groupId,
      memberId: activity.memberId,
      action: activity.action,
      subjectId,
      createdAt: activity.createdAt,
      before: activity.before,
      after: activity.after,
    });
  }

  private activeIds(groupId: string): ReadonlySet<string> {
    return new Set(this.groups.membersOf(groupId).map((m) => m.id));
  }

  /** The payer's user, also when the payer has left (the member row is kept). */
  private payerUserId(expense: GroupExpense): string {
    const former = (this.groups as { formerMembers?: readonly Member[] }).formerMembers ?? [];
    const payer = [...this.groups.members, ...former].find((m) => m.id === expense.payerMemberId);
    if (payer?.userId === undefined || payer.userId === null) {
      throw new Error('A payer movement needs a registered payer');
    }
    return payer.userId;
  }

  /** The links made through `linkPayerMovement`, in order. */
  readonly linkCalls: LinkPayerMovementData[] = [];

  async linkPayerMovement(data: LinkPayerMovementData): Promise<GroupExpense> {
    await Promise.resolve();
    const index = this.expenses.findIndex(
      (expense) => expense.groupId === data.groupId && expense.id === data.expenseId,
    );
    const expense = this.expenses[index];
    if (expense === undefined) throw new ResourceNotFound();
    if (expense.payerMovementId !== null) throw new GroupExpenseAlreadyLinked();
    this.linkCalls.push(data);
    const linked = {
      ...expense,
      payerMovementId: data.link.mode === 'adopt' ? data.link.movementId : randomUUID(),
      adoptedMovement: data.link.mode === 'adopt',
    };
    this.expenses[index] = linked;
    return linked;
  }

  async listExpenses(groupId: string, query: ListExpensesQuery): Promise<GroupExpensePageResult> {
    await Promise.resolve();
    const all = this.expenses
      .filter((e) => e.groupId === groupId)
      .filter((e) => query.categoryIds === undefined || query.categoryIds.includes(e.categoryId))
      .filter((e) => query.payerMemberId === undefined || e.payerMemberId === query.payerMemberId)
      .filter((e) => query.from === undefined || e.occurredAt >= query.from)
      .filter((e) => query.to === undefined || e.occurredAt <= query.to)
      .sort(newestFirst)
      .filter((e) => afterCursor(e.occurredAt, e.id, query.cursor));
    const items = all.slice(0, query.limit);
    const last = items[items.length - 1];
    const nextCursor =
      all.length > query.limit && last !== undefined
        ? encodeCursor(last.occurredAt, last.id)
        : null;
    return { items, nextCursor };
  }

  async getExpense(groupId: string, expenseId: string): Promise<GroupExpense | null> {
    await Promise.resolve();
    return this.expenses.find((e) => e.groupId === groupId && e.id === expenseId) ?? null;
  }

  async listPersonalShares(
    userId: string,
    query: ListPersonalSharesQuery,
  ): Promise<PersonalSharesPageResult> {
    await Promise.resolve();
    const own = new Set(this.groups.members.filter((m) => m.userId === userId).map((m) => m.id));
    const rows = this.expenses
      .filter((e) => query.from === undefined || e.occurredAt >= query.from)
      .filter((e) => query.to === undefined || e.occurredAt <= query.to)
      .filter((e) => own.has(e.payerMemberId) || e.shares.some((share) => own.has(share.memberId)))
      .sort(newestFirst)
      .filter((e) => afterCursor(e.occurredAt, e.id, query.cursor));
    const page = rows.slice(0, query.limit);
    const items: PersonalShare[] = page.map((e) => {
      const shareAmount = e.shares
        .filter((share) => own.has(share.memberId))
        .reduce((total, share) => total + share.amount, 0n);
      return {
        expenseId: e.id,
        groupId: e.groupId,
        currency: e.currency,
        occurredAt: e.occurredAt,
        shareAmount,
        receivableAmount: own.has(e.payerMemberId) ? e.amount - shareAmount : null,
      };
    });
    const last = page[page.length - 1];
    const nextCursor =
      rows.length > query.limit && last !== undefined
        ? encodeCursor(last.occurredAt, last.id)
        : null;
    return { items, nextCursor };
  }

  async getDefaultSplit(groupId: string): Promise<DefaultSplit> {
    await Promise.resolve();
    return this.defaultSplits.get(groupId) ?? { mode: 'equal' };
  }

  async setDefaultSplit(groupId: string, split: DefaultSplit): Promise<DefaultSplit> {
    await Promise.resolve();
    this.defaultSplits.set(groupId, split);
    return split;
  }
}
