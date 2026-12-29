import { AppError, type CreateGroupExpenseRequest } from '@pesly/shared';
import { ResourceNotFound } from '../../shared/access';
import {
  ExpenseAmountNotPositive,
  ExpenseDateTooFarAhead,
  GroupExpenseCategoryInvalid,
  GroupPayerAccountInvalid,
  GroupSplitMemberInvalid,
  isTooFarAhead,
  type GroupExpense,
} from '../domain/group-expense';
import type { Member } from '../domain/member';
import { isSameExpense } from '../domain/same-expense';
import { allocateShares, splitMemberIds } from './allocate-expense-shares';
import { GroupAccess } from './group-access';
import type { Clock } from './ports/clock';
import type { GroupExpenseRepository } from './ports/group-expense-repository';
import type { GroupRepository } from './ports/group-repository';
import type { PayerMovementRecorder, PayerMovementToRecord } from './ports/payer-movement-recorder';

export interface RecordGroupExpenseDependencies {
  groups: GroupRepository;
  expenses: GroupExpenseRepository;
  payerMovements: PayerMovementRecorder;
  clock: Clock;
}

export class RecordGroupExpense {
  private readonly access: GroupAccess;

  constructor(private readonly deps: RecordGroupExpenseDependencies) {
    this.access = new GroupAccess(deps.groups);
  }

  /**
   * With an `id`, the same request sent again answers the stored expense (`replayed`) instead of
   * recording a second one. It is looked up before anything is checked, so a retry never fails for
   * something that changed since, and again after any failure, because a concurrent attempt may
   * have stored it: the failure stands when nothing is found.
   */
  async execute(
    userId: string,
    groupId: string,
    data: CreateGroupExpenseRequest,
    id?: string,
  ): Promise<GroupExpense & { replayed?: true }> {
    const caller = await this.access.member(userId, groupId);
    if (id === undefined) return this.record(userId, caller, groupId, data);

    const before = await this.deps.expenses.getExpense(groupId, id);
    if (before !== null) return this.replay(userId, caller, before, data);
    try {
      return await this.record(userId, caller, groupId, data, id);
    } catch (error) {
      const stored = await this.deps.expenses.getExpense(groupId, id);
      if (stored === null) throw error;
      return this.replay(userId, caller, stored, data);
    }
  }

  /** Another member's id answers like an unknown one; the caller's own must name the same values. */
  private async replay(
    userId: string,
    caller: Member,
    stored: GroupExpense,
    data: CreateGroupExpenseRequest,
  ): Promise<GroupExpense & { replayed: true }> {
    if (stored.createdByMemberId !== caller.id) throw new ResourceNotFound();
    if (
      !isSameExpense(stored, data) ||
      !(await this.isSamePayerAccount(userId, caller, stored, data))
    ) {
      throw new AppError('REQUEST_ID_REUSED', 'This id already recorded another expense');
    }
    return { ...stored, replayed: true };
  }

  /** A movement its owner deleted since leaves nothing to compare. */
  private async isSamePayerAccount(
    userId: string,
    caller: Member,
    stored: GroupExpense,
    data: CreateGroupExpenseRequest,
  ): Promise<boolean> {
    if ((caller.id === stored.payerMemberId) !== (data.payerAccount !== undefined)) return false;
    if (data.payerAccount === undefined || stored.payerMovementId === null) return true;
    const used = await this.deps.payerMovements.findPayerAccount(userId, stored.payerMovementId);
    return (
      used === null ||
      (used.accountId === data.payerAccount.accountId &&
        used.categoryId === data.payerAccount.categoryId)
    );
  }

  /**
   * Any member. Checks what needs state (membership of the payer and of every split member, the
   * category, the payer account), allocates the shares so they add up to the amount, and hands the
   * repository one write that includes the log row and, when the caller pays, the movement.
   */
  private async record(
    userId: string,
    caller: Member,
    groupId: string,
    data: CreateGroupExpenseRequest,
    id?: string,
  ): Promise<GroupExpense> {
    const amount = BigInt(data.amount);
    if (amount <= 0n) throw new ExpenseAmountNotPositive();
    const occurredAt = new Date(data.occurredAt);
    const now = this.deps.clock.now();
    if (isTooFarAhead(occurredAt, now)) throw new ExpenseDateTooFarAhead();

    const detail = await this.deps.groups.getGroup(groupId);
    if (detail === null) throw new GroupSplitMemberInvalid();
    const memberIds = new Set(detail.members.map((member) => member.id));
    if (
      !memberIds.has(data.payerMemberId) ||
      splitMemberIds(data.split).some((id) => !memberIds.has(id))
    ) {
      throw new GroupSplitMemberInvalid();
    }

    const categories = await this.deps.groups.listCategories(groupId);
    const category = categories.find((candidate) => candidate.id === data.categoryId);
    if (category === undefined || category.archivedAt !== null) {
      throw new GroupExpenseCategoryInvalid();
    }

    const shares = allocateShares(amount, data.payerMemberId, data.split, detail.members);

    const payerMovement = await this.payerMovement(
      userId,
      caller.id === data.payerMemberId,
      data,
      amount,
      occurredAt,
      detail.group.defaultRateType,
    );

    return this.deps.expenses.saveExpense({
      ...(id === undefined ? {} : { id }),
      groupId,
      payerMemberId: data.payerMemberId,
      createdByMemberId: caller.id,
      amount,
      currency: data.currency,
      occurredAt,
      categoryId: data.categoryId,
      description: data.description,
      splitMode: data.split.mode,
      shares,
      activity: {
        action: 'expense_created',
        memberId: caller.id,
        createdAt: now,
        fromMovement: false,
      },
      payerMovement,
      adoptedMovement: null,
    });
  }

  /** The account rules of spec D5: required when the caller pays, forbidden otherwise. */
  private async payerMovement(
    userId: string,
    callerPays: boolean,
    data: CreateGroupExpenseRequest,
    amount: bigint,
    occurredAt: Date,
    rateType: PayerMovementToRecord['rateType'],
  ): Promise<PayerMovementToRecord | null> {
    if (!callerPays) {
      if (data.payerAccount !== undefined) throw new GroupPayerAccountInvalid();
      return null;
    }
    if (data.payerAccount === undefined) throw new GroupPayerAccountInvalid();
    const { accountId, categoryId } = data.payerAccount;
    const usable = await this.deps.payerMovements.isUsable({
      userId,
      accountId,
      categoryId,
      currency: data.currency,
    });
    if (!usable) throw new GroupPayerAccountInvalid();
    return { userId, accountId, categoryId, amount, occurredAt, note: data.description, rateType };
  }
}
