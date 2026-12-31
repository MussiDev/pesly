'use client';

import {
  ACCOUNT_CURRENCIES,
  addExact,
  exactIntegerStringSchema,
  type AccountCurrency,
  type AccountResponse,
} from '@pesly/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useId, type ReactNode } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CreateLink } from '@/components/ui/create-link';
import { DonutCentre, DonutChart } from '@/components/ui/donut-chart';
import { Panel } from '@/components/ui/panel';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { formatRingPercent, ringShares } from '@/lib/ring-shares';
import { EmptyState } from '@/components/ui/empty-state';
import { FormAlert } from '@/features/auth/components/form-alert';
import type { ErrorMessageKey } from '@/features/auth/form-errors';
import type { Locale } from '@/i18n/routing';
import type { AccountFieldMessage } from '../account-form-errors';
import { parseMinor, type CurrencyTotals } from '../totals';
import { AccountRow } from './account-row';
import { AccountsHeadline, MinorAmount } from './accounts-headline';

export interface AccountListProps {
  accounts: readonly AccountResponse[];
  /** Per currency, minor-unit strings from the API; shown on the active view only. */
  availableTotals: CurrencyTotals;
  netWorthTotals: CurrencyTotals;
  debtTotals: CurrencyTotals;
  /** Active credit cards across all pages: the Debt section shows when it is above 0. */
  creditCardCount: number;
  /** The page lists the credit cards on its own: neither their rows nor the debt show here. */
  cardsElsewhere?: boolean;
  showArchived: boolean;
  /** An action is in flight: the row buttons wait. */
  pending: boolean;
  editingId: string | undefined;
  confirmingDeleteId: string | undefined;
  /** The API refused to delete this account because it has movements. */
  blockedDeleteId: string | undefined;
  renameError: AccountFieldMessage | undefined;
  /** The row whose set-balance dialog is open. */
  settingBalanceId: string | undefined;
  /** The dialog itself, built by the container; it is drawn inside the row of `settingBalanceId`. */
  balanceDialog: ReactNode;
  actionError: ErrorMessageKey | undefined;
  /** How the balance moved; beside the active accounts on a wide screen, under them on a phone. */
  history?: ReactNode;
  onToggleArchived: () => void;
  onToggleAvailable: (id: string, value: boolean) => void;
  onStartRename: (id: string) => void;
  onCancelRename: () => void;
  onRename: (id: string, name: string) => void;
  onStartSetBalance: (id: string) => void;
  onArchive: (id: string) => void;
  onUnarchive: (id: string) => void;
  onAskDelete: (id: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (id: string) => void;
}

function RowList({ children }: { children: ReactNode }) {
  return (
    <ul className="grid divide-y divide-border/70 rounded-card bg-card px-4 shadow-xs">
      {children}
    </ul>
  );
}

/** What each account is of the money in one currency; one account alone has nothing to compare. */
function BalanceComposition({
  currency,
  accounts,
}: {
  currency: AccountCurrency;
  accounts: readonly AccountResponse[];
}) {
  const t = useTranslations('fynix');
  const money = useMoneyFormatter();
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const balances = accounts.flatMap((account) => {
    const amount = account.currency === currency ? (parseMinor(account.balance) ?? 0n) : 0n;
    return amount > 0n ? [{ account, amount }] : [];
  });
  if (balances.length < 2) return null;
  const parts = ringShares(
    balances.map(({ account, amount }) => ({
      key: account.id,
      label: account.name,
      amount,
      href: `/movements?period=all&accountId=${account.id}`,
    })),
    t('other'),
  );
  const total = balances.reduce((sum, { amount }) => sum + amount, 0n);
  return (
    <Panel headingAs="h3" title={`${t('composition')} · ${currency}`}>
      <DonutChart
        label={t('composition')}
        size="lg"
        segments={parts.map((part) => ({ ...part, amount: money(part.amount, currency, locale) }))}
        formatPercent={(share) => formatRingPercent(share, locale)}
        centre={<DonutCentre label={t('total')} value={money(total, currency, locale)} />}
      />
    </Panel>
  );
}

interface AccountGroupProps {
  currency: AccountCurrency;
  accounts: readonly AccountResponse[];
  renderRow: (account: AccountResponse) => ReactNode;
}

/** The sum of the balances shown, or null when one of them is not an exact integer. */
function subtotalOf(accounts: readonly AccountResponse[]): string | null {
  let sum = 0n;
  for (const account of accounts) {
    const parsed = exactIntegerStringSchema.safeParse(account.balance);
    if (!parsed.success) return null;
    sum = addExact(sum, BigInt(parsed.data));
  }
  return sum.toString();
}

/** The accounts of one currency on one card, with what they add up to; with none nothing is drawn. */
function AccountGroup({ currency, accounts, renderRow }: AccountGroupProps) {
  const t = useTranslations('accounts');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const titleId = useId();
  if (accounts.length === 0) return null;
  const subtotal = subtotalOf(accounts);

  return (
    <section aria-labelledby={titleId} className="grid gap-2">
      <div className="flex items-baseline justify-between gap-3 px-1 text-small font-semibold text-muted-foreground">
        <h3 id={titleId}>{t(`list.sections.${currency}`)}</h3>
        {/* One account already says its balance on the row. */}
        {accounts.length > 1 && subtotal !== null ? (
          <MinorAmount value={subtotal} currency={currency} locale={locale} />
        ) : null}
      </div>
      <RowList>{accounts.map(renderRow)}</RowList>
    </section>
  );
}

interface DebtSectionProps {
  cards: readonly AccountResponse[];
  debtTotals: CurrencyTotals;
  renderRow: (account: AccountResponse) => ReactNode;
  /** The total holds installments that no listed balance does. */
  includesInstallments: boolean;
}

function DebtSection({ cards, debtTotals, renderRow, includesInstallments }: DebtSectionProps) {
  const t = useTranslations('accounts');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const titleId = useId();
  // A currency shows when it owes something or a listed card uses it.
  const currencies = ACCOUNT_CURRENCIES.filter(
    (currency) =>
      (debtTotals[currency] ?? '0') !== '0' || cards.some((card) => card.currency === currency),
  );

  return (
    <section aria-labelledby={titleId} className="grid gap-3">
      <h3 id={titleId} className="text-heading">
        {t('debt.title')}
      </h3>
      {currencies.length === 0 ? null : (
        <Card className="p-4">
          <dl className="grid gap-2">
            {currencies.map((currency) => (
              <div key={currency} className="flex items-center justify-between gap-2">
                <dt className="text-small text-muted-foreground">{t(`currencies.${currency}`)}</dt>
                <dd className="text-body font-semibold">
                  <MinorAmount
                    value={debtTotals[currency] ?? '0'}
                    currency={currency}
                    locale={locale}
                  />
                </dd>
              </div>
            ))}
          </dl>
          {includesInstallments ? (
            <p className="pt-2 text-caption text-muted-foreground">
              {t('debt.includesInstallments')}
            </p>
          ) : null}
        </Card>
      )}
      {cards.length === 0 ? null : <RowList>{cards.map(renderRow)}</RowList>}
    </section>
  );
}

/**
 * Active view: the Available / Net worth headline, the accounts that hold money and, when the user
 * has credit cards, the Debt section. Archived view: one flat list with no totals or setting.
 */
export function AccountList(props: AccountListProps) {
  const {
    accounts,
    availableTotals,
    netWorthTotals,
    debtTotals,
    creditCardCount,
    showArchived,
    pending,
    editingId,
    confirmingDeleteId,
    blockedDeleteId,
    renameError,
    settingBalanceId,
    balanceDialog,
    actionError,
    history,
  } = props;
  const t = useTranslations('accounts');
  const labels = useTranslations();

  function renderRow(account: AccountResponse) {
    return (
      <AccountRow
        key={account.id}
        onToggleAvailable={props.onToggleAvailable}
        onStartRename={props.onStartRename}
        onCancelRename={props.onCancelRename}
        onRename={props.onRename}
        onStartSetBalance={props.onStartSetBalance}
        onArchive={props.onArchive}
        onUnarchive={props.onUnarchive}
        onAskDelete={props.onAskDelete}
        onCancelDelete={props.onCancelDelete}
        onConfirmDelete={props.onConfirmDelete}
        account={account}
        pending={pending}
        editing={editingId === account.id}
        confirmingDelete={confirmingDeleteId === account.id}
        blockedDelete={blockedDeleteId === account.id}
        renameError={renameError}
        balanceDialog={settingBalanceId === account.id ? balanceDialog : undefined}
      />
    );
  }

  const cards = showArchived ? [] : accounts.filter((account) => account.type === 'credit_card');
  const others = showArchived ? accounts : accounts.filter((a) => a.type !== 'credit_card');
  const showDebt = !showArchived && creditCardCount > 0 && props.cardsElsewhere !== true;
  const charts = !showArchived && others.length > 0;
  const isEmpty = showArchived ? accounts.length === 0 : others.length === 0 && !showDebt;

  return (
    <section className="grid gap-4">
      {showArchived ? null : (
        <AccountsHeadline
          availableTotals={availableTotals}
          netWorthTotals={netWorthTotals}
          actions={
            others.length === 0
              ? null
              : (['income', 'transfer', 'expense'] as const).map((type) => (
                  <Link
                    key={type}
                    className={buttonVariants({
                      variant: type === 'income' ? 'default' : 'outline',
                    })}
                    href={`/movements/new?type=${type}`}
                  >
                    {labels(`home.quickActions.${type}`)}
                  </Link>
                ))
          }
        />
      )}
      <div className={cn('grid min-w-0 gap-4', charts && 'desk:grid-cols-2 desk:items-start')}>
        <div className="grid min-w-0 gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-heading">
              {showArchived ? t('list.archivedTitle') : t('list.activeTitle')}
              {others.length === 0 ? null : (
                <span className="text-muted-foreground">{` (${String(others.length)})`}</span>
              )}
            </h2>
            {isEmpty && !showArchived ? null : (
              <CreateLink href="/accounts/new">{t('list.newAccount')}</CreateLink>
            )}
          </div>
          <FormAlert error={actionError} />
          {isEmpty ? (
            showArchived ? (
              <EmptyState headingAs="h3" title={t('list.emptyArchived')} />
            ) : (
              <EmptyState
                headingAs="h3"
                title={t('list.emptyTitle')}
                description={t('list.empty')}
                action={<CreateLink href="/accounts/new">{t('list.newAccount')}</CreateLink>}
              />
            )
          ) : null}
          {showArchived ? (
            others.length === 0 ? null : (
              <RowList>{others.map(renderRow)}</RowList>
            )
          ) : (
            <>
              {ACCOUNT_CURRENCIES.map((currency) => (
                <AccountGroup
                  key={currency}
                  currency={currency}
                  accounts={others.filter((account) => account.currency === currency)}
                  renderRow={renderRow}
                />
              ))}
            </>
          )}
          {showDebt ? (
            <DebtSection
              cards={cards}
              debtTotals={debtTotals}
              renderRow={renderRow}
              includesInstallments={ACCOUNT_CURRENCIES.some((currency) => {
                const listed = cards
                  .filter((card) => card.currency === currency)
                  .reduce((sum, card) => sum + (parseMinor(card.balance) ?? 0n), 0n);
                const total = parseMinor(debtTotals[currency] ?? '0');
                return total !== undefined && total !== listed;
              })}
            />
          ) : null}
          <Button variant="outline" disabled={pending} onClick={props.onToggleArchived}>
            {showArchived ? t('list.showActive') : t('list.showArchived')}
          </Button>
        </div>
        {charts ? (
          <div className="grid min-w-0 gap-4">
            {ACCOUNT_CURRENCIES.map((currency) => (
              <BalanceComposition key={currency} currency={currency} accounts={others} />
            ))}
            {history}
          </div>
        ) : null}
      </div>
    </section>
  );
}
