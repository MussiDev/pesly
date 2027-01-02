import type { IncomeExpensesResponse } from '@pesly/shared';
import { presentGroupAmounts } from './present-group-amounts';
import type { IncomeExpensesResult } from '../../application/get-income-expenses';

/** Amounts leave the module as exact integer strings, never as numbers. */
export function presentIncomeExpenses(result: IncomeExpensesResult): IncomeExpensesResponse {
  return {
    currency: result.currency,
    from: result.from,
    to: result.to,
    months: result.months.map((entry) => ({
      month: entry.month,
      income: entry.income.toString(),
      expenses: entry.expenses.toString(),
      ...(entry.groups === undefined ? {} : { groups: presentGroupAmounts(entry.groups) }),
    })),
    unconvertedShareCount: result.unconvertedShareCount,
    unconvertedInstallmentCount: result.unconvertedInstallmentCount,
    unconvertedRefundCount: result.unconvertedRefundCount,
    ...(result.unconvertedGroupCount === 0
      ? {}
      : { unconvertedGroupCount: result.unconvertedGroupCount }),
  };
}
