import {
  REPORT_MAX_MONTHS,
  monthsInRange,
  type IncomeExpensesResponse,
  type ReportFlowQuery,
} from '@pesly/shared';
import type { AccessScope } from '../../shared/access';
import { convertRefunds, convertRows } from '../domain/flows';
import { groupAmountsByMonth } from '../domain/group-amounts';
import { foldMonthlyFlows, type MonthAmount, type MonthlyFlow } from '../domain/monthly-flows';
import type { FlowReader, FlowWindow } from './ports/flow-reader';
import type { ReportUseCase } from './ports/report-use-cases';
import { prepareReport, type PrepareReportDependencies } from './prepare-report';

const SPEC = { maxMonths: REPORT_MAX_MONTHS.incomeExpenses, defaultMonths: 12 } as const;

export interface IncomeExpensesResult {
  currency: 'ARS' | 'USD';
  from: string;
  to: string;
  months: readonly MonthlyFlow[];
  unconvertedShareCount: number;
  unconvertedInstallmentCount: number;
  unconvertedRefundCount: number;
  unconvertedGroupCount: number;
}

export interface GetIncomeExpensesDependencies extends PrepareReportDependencies {
  flows: FlowReader;
  /** Writes the bigint result as the response; lives in infrastructure, so it is injected. */
  present: (result: IncomeExpensesResult) => IncomeExpensesResponse;
}

export class GetIncomeExpenses implements ReportUseCase<ReportFlowQuery, IncomeExpensesResponse> {
  constructor(private readonly deps: GetIncomeExpensesDependencies) {}

  async execute(scope: AccessScope, query: ReportFlowQuery): Promise<IncomeExpensesResponse> {
    const context = await prepareReport(this.deps, scope, query, SPEC);
    const { range, preferences, bounds } = context;
    if (range.months < 1 || range.months > SPEC.maxMonths) {
      throw new RangeError('The range does not fit the income and expenses report');
    }
    const display = preferences.displayCurrency;
    const window: FlowWindow = {
      from: bounds.from,
      before: bounds.before,
      timeZone: preferences.timeZone,
      ...(context.accountId === undefined ? {} : { accountId: context.accountId }),
      ...(context.tag === undefined ? {} : { tag: context.tag }),
    };

    const [personalRows, refundRows] = await Promise.all([
      this.deps.flows.personalRows(scope, window),
      this.deps.flows.refundRows(scope, window),
    ]);
    const personal = convertRows(personalRows, display, 'throw');
    const incomes: MonthAmount[] = [];
    const expenses: MonthAmount[] = [];
    for (const { row, amount } of personal.items) {
      (row.type === 'income' ? incomes : expenses).push({ month: row.month, amount });
    }
    const refunds = convertRefunds(refundRows, display);
    for (const { row, amount } of refunds.items) expenses.push({ month: row.month, amount });

    let unconvertedShareCount = 0;
    let unconvertedInstallmentCount = 0;
    // A filter narrows the report to movements: shares and installments have no account or tag.
    if (context.accountId === undefined && context.tag === undefined) {
      const shares = convertRows(await this.deps.flows.shareRows(scope, window), display, 'count');
      for (const { row, amount } of shares.items) expenses.push({ month: row.month, amount });
      unconvertedShareCount = shares.unconvertedCount;

      const installments = convertRows(
        await this.deps.flows.installmentRows(scope, range),
        display,
        'count',
      );
      for (const { row, amount } of installments.items) {
        expenses.push({ month: row.month, amount });
      }
      unconvertedInstallmentCount = installments.unconvertedCount;
    }

    // A tag marks movements, and nothing of a group is one. An account keeps what entered it.
    const groups = groupAmountsByMonth(
      context.tag === undefined ? await this.deps.flows.groupLines(scope) : [],
      window,
      display,
    );

    return this.deps.present({
      currency: display,
      from: range.from,
      to: range.to,
      months: foldMonthlyFlows(
        monthsInRange(range.from, range.to),
        incomes,
        expenses,
        groups.byMonth,
      ),
      unconvertedShareCount,
      unconvertedInstallmentCount,
      unconvertedRefundCount: refunds.unconvertedCount,
      unconvertedGroupCount: groups.unconvertedCount,
    });
  }
}
