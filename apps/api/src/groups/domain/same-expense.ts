import type { CreateGroupExpenseRequest } from '@pesly/shared';
import type { GroupExpense, GroupExpenseShare } from './group-expense';

/** Whether the split asked for is the one the stored shares came from. */
function isSameSplit(
  shares: readonly GroupExpenseShare[],
  split: CreateGroupExpenseRequest['split'],
): boolean {
  const stored = new Map(shares.map((share) => [share.memberId, share]));
  if (split.mode === 'equal') {
    return split.memberIds.length === stored.size && split.memberIds.every((id) => stored.has(id));
  }
  if (split.shares.length !== stored.size) return false;
  if (split.mode === 'percentage') {
    return split.shares.every(
      (share) => stored.get(share.memberId)?.basisPoints === share.basisPoints,
    );
  }
  return split.shares.every((share) => stored.get(share.memberId)?.amount === BigInt(share.amount));
}

/** Whether a repeated creation request names the values the stored expense holds. */
export function isSameExpense(stored: GroupExpense, data: CreateGroupExpenseRequest): boolean {
  return (
    !stored.adoptedMovement &&
    stored.amount === BigInt(data.amount) &&
    stored.currency === data.currency &&
    stored.occurredAt.getTime() === new Date(data.occurredAt).getTime() &&
    stored.payerMemberId === data.payerMemberId &&
    stored.categoryId === data.categoryId &&
    stored.description === data.description &&
    stored.splitMode === data.split.mode &&
    isSameSplit(stored.shares, data.split)
  );
}
