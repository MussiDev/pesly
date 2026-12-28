import { AppError, type AccountCurrency, LIST_ACCOUNTS_MAX_LIMIT } from '@pesly/shared';
import type { AccessScope } from '../../shared/access';
import type { AccountWithBalance } from '../domain/account';
import { balanceOf, totalsOf } from '../domain/account';
import { sumsFor, withBalance } from './account-balances';
import type { AccountMovements } from './ports/account-movements';
import type { AccountRepository, ListAccountsOptions } from './ports/account-repository';
import type { InstallmentDebts } from './ports/installment-debts';

export interface ListAccountsDependencies {
  accounts: AccountRepository;
  movements: AccountMovements;
  /** Absent where there are no credit cards. */
  installments?: InstallmentDebts;
}

export interface AccountList {
  items: AccountWithBalance[];
  /** Accounts matching the `archived` filter, across pages. */
  total: number;
  /** Balances of ALL active accounts included in the available total, per currency; zero when none. */
  availableTotals: Record<AccountCurrency, bigint>;
  /** Balances of ALL active accounts, credit cards included, minus their installments. */
  netWorthTotals: Record<AccountCurrency, bigint>;
  /** Balances of ALL active credit cards per currency, installments included; negative is owed. */
  debtTotals: Record<AccountCurrency, bigint>;
  /** Active credit cards across all pages. */
  creditCardCount: number;
  /** Each card account's installments not yet charged to its balance, in minor units. */
  pendingInstallments: ReadonlyMap<string, bigint>;
}

export class ListAccounts {
  constructor(private readonly deps: ListAccountsDependencies) {}

  async execute(scope: AccessScope, options: ListAccountsOptions): Promise<AccountList> {
    const { limit, offset } = options;
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > LIST_ACCOUNTS_MAX_LIMIT ||
      !Number.isInteger(offset) ||
      offset < 0
    ) {
      throw new AppError('VALIDATION_FAILED', 'limit or offset out of range');
    }

    const [page, active, pendingInstallments] = await Promise.all([
      this.deps.accounts.list(scope, options),
      this.deps.accounts.listActive(scope),
      this.deps.installments?.totalsByAccount(scope) ?? new Map<string, bigint>(),
    ]);

    const ids = [...new Set([...page.items.map((a) => a.id), ...active.map((a) => a.id)])];
    const sums = await sumsFor(this.deps.movements, ids);

    const totals = totalsOf(
      active.map((account) => ({
        type: account.type,
        currency: account.currency,
        includeInAvailable: account.includeInAvailable,
        balance: balanceOf(account.openingBalance, sums.get(account.id) ?? 0n),
      })),
    );

    for (const account of active) {
      const owed = pendingInstallments.get(account.id) ?? 0n;
      totals.netWorth[account.currency] -= owed;
      totals.debt[account.currency] -= owed;
    }

    return {
      items: page.items.map((account) => withBalance(account, sums)),
      total: page.total,
      availableTotals: totals.available,
      netWorthTotals: totals.netWorth,
      debtTotals: totals.debt,
      creditCardCount: totals.creditCardCount,
      pendingInstallments,
    };
  }
}
