import { GROUP_RULE_START } from '@pesly/shared';

export interface GroupExpenseFacts {
  /** The local day of the group expense, `YYYY-MM-DD`. */
  occurredOn: string;
  /** The local day it was recorded in the group or sent to it. */
  sentOn: string;
  /** Whether its payer paid it with a card, in one payment or in installments. */
  paidWithCard: boolean;
}

/**
 * Whether a group expense follows the rule in force from `GROUP_RULE_START`, in which the others'
 * part leaves "spent" when the payer's money goes out and is shown as paid for others. Any other
 * expense keeps the previous rule: only the payer's share counts, from its own date, and getting
 * the rest back is not income.
 *
 * What is paid with a card depends on the day it was sent, because nothing is taken out of "spent"
 * until its statement is paid, however old the purchase is. Anything else depends on its own date.
 */
export function followsGroupRule({ occurredOn, sentOn, paidWithCard }: GroupExpenseFacts): boolean {
  return (paidWithCard ? sentOn : occurredOn) >= GROUP_RULE_START;
}

/**
 * When the others' part of a card expense counts as paid for them: when its statement was paid. One
 * paid before the rule started counts on the day it was sent, so no month before the rule gets a
 * line it did not have.
 */
export function paidForOthersAt(statementPaidAt: Date, sentAt: Date, ruleStart: Date): Date {
  return statementPaidAt < ruleStart ? sentAt : statementPaidAt;
}
