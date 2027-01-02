import type { SendInstallmentToGroupRequest } from '@pesly/shared';
import { ResourceNotFound } from '../../shared/access';
import {
  GroupExpenseCategoryInvalid,
  GroupInstallmentAlreadySent,
  GroupInstallmentNotDue,
  GroupSplitMemberInvalid,
} from '../domain/group-expense';
import { allocateShares, splitMemberIds } from './allocate-expense-shares';
import { GroupAccess } from './group-access';
import type { CardInstallments } from './ports/card-installments';
import type { Clock } from './ports/clock';
import type { GroupExpenseRepository, SavedExpense } from './ports/group-expense-repository';
import type { GroupRepository } from './ports/group-repository';

export interface SendInstallmentToGroupDependencies {
  groups: GroupRepository;
  expenses: GroupExpenseRepository;
  installments: CardInstallments;
  clock: Clock;
}

/**
 * Sends one installment of a card purchase to a group, as an expense of its own amount dated today.
 * Nothing changes in the spending of its owner until the statement is paid: that is worked out from
 * the payments of the card, so nothing is stored about it.
 */
export class SendInstallmentToGroup {
  private readonly access: GroupAccess;

  constructor(private readonly deps: SendInstallmentToGroupDependencies) {
    this.access = new GroupAccess(deps.groups);
  }

  async execute(
    userId: string,
    groupId: string,
    data: SendInstallmentToGroupRequest,
  ): Promise<SavedExpense> {
    const caller = await this.access.member(userId, groupId);
    const { purchaseId, number } = data;
    const installment = await this.deps.installments.find(userId, purchaseId, number);
    if (installment === null) throw new ResourceNotFound();
    if (installment.sent) throw new GroupInstallmentAlreadySent();
    if (!installment.due) throw new GroupInstallmentNotDue();

    const detail = await this.deps.groups.getGroup(groupId);
    if (detail === null) throw new ResourceNotFound();
    const memberIds = new Set(detail.members.map((member) => member.id));
    if (splitMemberIds(data.split).some((id) => !memberIds.has(id))) {
      throw new GroupSplitMemberInvalid();
    }
    if (data.categoryId !== undefined) {
      const categories = await this.deps.groups.listCategories(groupId);
      const category = categories.find((candidate) => candidate.id === data.categoryId);
      if (category === undefined || category.archivedAt !== null) {
        throw new GroupExpenseCategoryInvalid();
      }
    }

    const now = this.deps.clock.now();
    return this.deps.expenses.saveExpense({
      groupId,
      payerMemberId: caller.id,
      createdByMemberId: caller.id,
      amount: installment.amount,
      currency: installment.currency,
      occurredAt: now,
      categoryId: data.categoryId ?? null,
      description: data.description,
      splitMode: data.split.mode,
      shares: allocateShares(installment.amount, caller.id, data.split, detail.members),
      activity: {
        action: 'expense_created',
        memberId: caller.id,
        createdAt: now,
        fromMovement: false,
      },
      payerMovement: null,
      adoptedMovement: null,
      installment: { userId, purchaseId, number, expectedAmount: installment.amount },
    });
  }
}
