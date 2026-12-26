import type { CategoryLanguage, ExpenseOptionsResponse, GroupExpenseResponse } from '@pesly/shared';
import { formatMoney as formatPlainMoney } from '@pesly/shared';
import { formatShortDate } from '@/lib/format-amount';
import type { MoneyFormatter } from '@/lib/hidden-amounts';
import { resolveCategory } from '../category-views/resolve-category';
import type { ExpenseListItem } from '../expenses/list/group-expenses-list';

export interface RecentExpenseContext {
  language: CategoryLanguage;
  timeZone: string;
  /** Translated text for a category the options do not list. */
  uncategorizedLabel: string;
  /** Translated text for a payer the options do not list. */
  unnamedLabel: string;
  /** Hides the amounts when the person asked for it; the plain format otherwise. */
  formatMoney?: MoneyFormatter;
}

/** The rows of the recent expenses, in the order given; read-only, so no row carries edit actions. */
export function buildRecentExpenseItems(
  expenses: readonly GroupExpenseResponse[],
  options: ExpenseOptionsResponse,
  context: RecentExpenseContext,
): ExpenseListItem[] {
  const { language, timeZone, uncategorizedLabel, unnamedLabel } = context;
  const formatMoney = context.formatMoney ?? formatPlainMoney;
  return expenses.map((expense) => {
    const own = expense.shares.find((share) => share.memberId === options.selfMemberId);
    return {
      id: expense.id,
      description: expense.description,
      category: resolveCategory(
        expense.categoryId,
        options.categories,
        language,
        uncategorizedLabel,
      ),
      payer:
        options.members.find((member) => member.id === expense.payerMemberId)?.displayName ??
        unnamedLabel,
      payerIsSelf: expense.payerMemberId === options.selfMemberId,
      amount: formatMoney(BigInt(expense.amount), expense.currency, language),
      date: formatShortDate(expense.occurredAt, timeZone, language),
      share:
        own === undefined ? undefined : formatMoney(BigInt(own.amount), expense.currency, language),
    };
  });
}
