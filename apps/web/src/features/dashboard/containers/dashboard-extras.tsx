'use client';
import {
  convertMinorUnits,
  parseAmountInput,
  type AccountResponse,
  type CategoryResponse,
  type GoalResponse,
  type MovementResponse,
} from '@pesly/shared';
import { ArrowDownUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel, PanelLink } from '@/components/ui/panel';
import { Select } from '@/components/ui/select';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { useApiClient } from '@/lib/api-client-provider';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { formatAmount } from '@/lib/format-amount';
import { toIncomeExpensesView } from '@/features/reports/report-adapters';
import { Remote } from '@/components/ui/remote';
import { CashFlow } from '../components/cash-flow';
import type { DashboardView, Currency } from '../dashboard-view';
import { MovementAvatar } from '@/features/movements/components/movement-avatar';
import { setExchangeDraft } from '@/features/movements/exchange-draft';

function SeeAll({ href, of }: { href: string; of: string }) {
  const t = useTranslations('fynix');
  return (
    <PanelLink href={href} label={`${t('all')} · ${of}`}>
      {t('all')}
    </PanelLink>
  );
}

export function FlowPanel({ today, locale }: { today: string; locale: Locale }) {
  const api = useApiClient();
  const t = useTranslations('fynix');
  const [count, setCount] = useState(12);
  const load = useCallback(async () => {
    const date = new Date(today.slice(0, 7) + '-01T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth() - count + 1);
    const result = await api.getIncomeExpenses({
      from: date.toISOString().slice(0, 10),
      to: today,
    });
    return result.ok ? toIncomeExpensesView(result.data) : null;
  }, [api, today, count]);
  return (
    <Panel
      title={t('flow')}
      actions={
        <span className="flex flex-wrap items-center gap-2">
          <Select
            className="w-auto"
            aria-label={t('flow')}
            value={count}
            onChange={(e) => {
              setCount(parseInt(e.target.value, 10));
            }}
          >
            {[3, 6, 12].map((n) => (
              <option key={n} value={n}>
                {t('months', { count: n })}
              </option>
            ))}
          </Select>
          <SeeAll href="/reports/income-expenses" of={t('flow')} />
        </span>
      }
    >
      <Remote load={load}>
        {(view) =>
          !view.months.some((m) => m.income !== 0n || m.expenses !== 0n) ? (
            <p>{t('empty')}</p>
          ) : (
            <>
              <CashFlow view={view} locale={locale} label={t('flow')} />
              {view.unconvertedShareCount +
                view.unconvertedInstallmentCount +
                view.unconvertedRefundCount >
              0 ? (
                <p>{t('partial')}</p>
              ) : null}
            </>
          )
        }
      </Remote>
    </Panel>
  );
}

export function GoalPanel({ view, locale }: { view: DashboardView; locale: Locale }) {
  const api = useApiClient();
  const t = useTranslations();
  const money = useMoneyFormatter();
  const load = useCallback(async (): Promise<GoalResponse[] | null> => {
    const result = await api.listGoals();
    return result.ok ? result.data.goals : null;
  }, [api]);
  return (
    <Panel title={t('fynix.summary')} actions={<SeeAll href="/goals" of={t('app.nav.goals')} />}>
      <div className="mb-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,max(8rem,40%)),1fr))] gap-2 text-small">
        {(
          [
            ['due', view.dueSoon.total],
            [
              'after',
              view.available.total === null || view.dueSoon.total === null
                ? null
                : view.available.total - view.dueSoon.total,
            ],
          ] as const
        ).map(([key, amount]) => (
          <div className="grid gap-2 rounded-lg border p-2" key={key}>
            {t('fynix.' + key)}
            <span className="text-body wrap-anywhere">
              {amount === null ? t('fynix.partial') : money(amount, view.currency, locale)}
            </span>
          </div>
        ))}
      </div>
      <Remote load={load}>
        {(goals) => {
          const goal = goals[0];
          return goal ? (
            <Link className="grid min-h-11 grid-cols-1 gap-2" href={'/goals/' + goal.id}>
              <span className="flex items-center justify-between gap-2 text-small">
                <span className="truncate">{goal.name}</span>
                {String(goal.percentage)}%
              </span>
              <span aria-hidden className="h-4 overflow-hidden rounded-lg bg-accent">
                <span
                  className="block h-full rounded-lg bg-primary"
                  style={{ width: String(Math.max(0, Math.min(100, goal.percentage))) + '%' }}
                />
              </span>
            </Link>
          ) : (
            <Link className="inline-flex min-h-11 items-center" href="/goals">
              {t('app.nav.goals')}
            </Link>
          );
        }}
      </Remote>
    </Panel>
  );
}

export function RecentPanel({ locale }: { locale: Locale }) {
  const api = useApiClient();
  const t = useTranslations();
  const money = useMoneyFormatter();
  const load = useCallback(async (): Promise<{
    items: MovementResponse[];
    accounts: AccountResponse[];
    categories: CategoryResponse[];
  } | null> => {
    const [recent, accounts, categories] = await Promise.all([
      api.listMovements({ limit: 5 }),
      api.listAccounts({ limit: 100 }),
      api.listCategories({ limit: 100 }),
    ]);
    return recent.ok && accounts.ok
      ? {
          items: recent.data.items,
          accounts: accounts.data.items,
          // Without them a row falls back to a neutral icon.
          categories: categories.ok ? categories.data.items : [],
        }
      : null;
  }, [api]);
  return (
    <Panel
      title={t('fynix.recent')}
      actions={<SeeAll href="/movements" of={t('app.nav.movements')} />}
    >
      <Remote load={load}>
        {({ items, accounts, categories }) =>
          items.length === 0 ? (
            <p>{t('fynix.empty')}</p>
          ) : (
            <ul className="divide-y">
              {items.map((row) => {
                const account = accounts.find((a) => a.id === row.accountId);
                const category = categories.find((c) => c.id === row.categoryId);
                return (
                  <li key={row.id}>
                    <Link
                      href={'/movements?period=all&focus=' + row.id}
                      className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-2 text-small"
                    >
                      <MovementAvatar
                        type={row.type}
                        note={row.note}
                        categoryName={category?.name ?? undefined}
                        categoryIcon={category?.icon}
                        categoryColor={category?.color}
                      />
                      <span className="grid min-w-0 flex-1 basis-24">
                        <span className="truncate">
                          {row.note || t('movements.types.' + row.type)}
                        </span>
                        <span className="truncate text-caption text-muted-foreground">
                          {account?.name}
                        </span>
                      </span>
                      <span
                        className={
                          row.type === 'income' ? 'ml-auto text-accent-foreground' : 'ml-auto'
                        }
                      >
                        {account
                          ? money(
                              BigInt(row.amount) * (row.type === 'expense' ? -1n : 1n),
                              account.currency,
                              locale,
                            )
                          : t('movements.types.' + row.type)}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )
        }
      </Remote>
    </Panel>
  );
}

export function ExchangePanel({ rate, locale }: { rate: DashboardView['rate']; locale: Locale }) {
  const [from, setFrom] = useState<Currency>('USD');
  const [input, setInput] = useState('');
  const to = from === 'USD' ? 'ARS' : 'USD';
  const t = useTranslations();
  const value = parseAmountInput(input, locale);
  const result =
    rate && value !== null && value > 0n ? convertMinorUnits(value, from, rate.value) : null;
  return (
    <Panel title={t('fynix.exchange')}>
      {rate === null ? (
        <p>{t('dashboard.hero.conversionUnavailable')}</p>
      ) : (
        <div className="grid gap-2 text-small">
          <p className="rounded-lg bg-surface p-2 text-center">
            {t('fynix.quote', { rate: formatAmount(rate.value / 100n, locale) })} ·{' '}
            {t('dashboard.hero.rateTypes.' + rate.type)}
          </p>
          <label className="flex items-center gap-3">
            {from}
            <Input
              aria-label={t('fynix.amount') + ' ' + from}
              inputMode="decimal"
              maxLength={18}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
              }}
            />
          </label>
          <Button
            variant="outline"
            size="icon"
            className="justify-self-center rounded-pill"
            aria-label={t('fynix.reverse')}
            onClick={() => {
              setFrom(to);
            }}
          >
            <ArrowDownUp aria-hidden />
          </Button>
          <output className="rounded-lg border p-3">
            {to} {result === null ? '—' : formatAmount(result, locale)}
          </output>
          {input && (!result || result < 0n) ? (
            <p role="alert">{t('movements.errors.amountInvalid')}</p>
          ) : null}
          <Link
            className={buttonVariants({ variant: 'secondary' })}
            href="/movements/new?type=exchange"
            onClick={() => {
              if (result && value)
                setExchangeDraft({
                  from,
                  amount: input,
                  destinationAmount: formatAmount(result, locale),
                });
            }}
          >
            {t('dashboard.hero.actions.exchange')}
          </Link>
        </div>
      )}
    </Panel>
  );
}
