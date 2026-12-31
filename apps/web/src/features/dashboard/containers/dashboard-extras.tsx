'use client';
import {
  convertMinorUnits,
  parseAmountInput,
  type AccountResponse,
  type GoalResponse,
  type MovementResponse,
} from '@pesly/shared';
import { ArrowDownUp, ArrowUpRight, ArrowLeftRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useState, type ReactNode } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { useApiClient } from '@/lib/api-client-provider';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { formatAmount } from '@/lib/format-amount';
import { toIncomeExpensesView } from '@/features/reports/report-adapters';
import { Remote } from '@/components/ui/remote';
import { CashFlow } from '../components/cash-flow';
import type { DashboardView, Currency } from '../dashboard-view';
import { setExchangeDraft } from '@/features/movements/exchange-draft';

function Panel({
  label,
  href,
  children,
  actions,
}: {
  label: string;
  href: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const t = useTranslations('fynix');
  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2">{label}</CardTitle>
        {actions}
        <Link
          className="grid size-11 place-items-center rounded-lg border"
          aria-label={label + ' · ' + t('all')}
          href={href}
        >
          <ArrowUpRight className="size-4" />
        </Link>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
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
      label={t('flow')}
      href="/reports/income-expenses"
      actions={
        <select
          className="ml-auto min-h-10 rounded-lg border bg-card px-2 text-small"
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
        </select>
      }
    >
      <Remote load={load}>
        {(view) =>
          !view.months.some((m) => m.income !== 0n || m.expenses !== 0n) ? (
            <p>{t('empty')}</p>
          ) : (
            <>
              <CashFlow view={view} locale={locale} />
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
    <Panel label={t('fynix.summary')} href="/goals">
      <div className="mb-4 grid grid-cols-2 gap-2 text-small">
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
            <Link className="grid min-h-11 gap-2" href={'/goals/' + goal.id}>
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
  } | null> => {
    const [recent, accounts] = await Promise.all([
      api.listMovements({ limit: 5 }),
      api.listAccounts({ limit: 100 }),
    ]);
    return recent.ok && accounts.ok
      ? { items: recent.data.items, accounts: accounts.data.items }
      : null;
  }, [api]);
  return (
    <Panel label={t('fynix.recent')} href="/movements">
      <Remote load={load}>
        {({ items, accounts }) =>
          items.length === 0 ? (
            <p>{t('fynix.empty')}</p>
          ) : (
            <ul className="divide-y">
              {items.map((row) => {
                const account = accounts.find((a) => a.id === row.accountId);
                return (
                  <li key={row.id}>
                    <Link
                      href={'/movements?period=all&focus=' + row.id}
                      className="flex min-h-12 items-center gap-2 py-2 text-small"
                    >
                      <ArrowLeftRight aria-hidden className="size-4 shrink-0" />
                      <span className="grid min-w-0 flex-1">
                        <span className="truncate">
                          {row.note || t('movements.types.' + row.type)}
                        </span>
                        <span className="truncate text-caption text-muted-foreground">
                          {account?.name}
                        </span>
                      </span>
                      <span className={row.type === 'income' ? 'text-accent-foreground' : ''}>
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
    <Panel label={t('fynix.exchange')} href="/settings/profile">
      {rate === null ? (
        <p>{t('dashboard.hero.conversionUnavailable')}</p>
      ) : (
        <div className="grid gap-2 text-small">
          <p className="rounded-lg bg-surface p-2 text-center">
            {t('fynix.quote', { rate: formatAmount(rate.value / 100n, locale) })} ·{' '}
            {t('dashboard.hero.rateTypes.' + rate.type)}
          </p>
          <label className="flex items-center gap-2 rounded-lg border px-3">
            {from}
            <input
              className="h-11 min-w-0 flex-1"
              aria-label={t('fynix.amount') + ' ' + from}
              inputMode="decimal"
              maxLength={18}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
              }}
            />
          </label>
          <button
            className="grid size-11 place-items-center justify-self-center rounded-full border"
            type="button"
            aria-label={t('fynix.reverse')}
            onClick={() => {
              setFrom(to);
            }}
          >
            <ArrowDownUp className="size-4" />
          </button>
          <output className="rounded-lg border p-3">
            {to} {result === null ? '—' : formatAmount(result, locale)}
          </output>
          {input && (!result || result < 0n) ? (
            <p role="alert">{t('movements.errors.amountInvalid')}</p>
          ) : null}
          <Link
            className="min-h-11 rounded-lg bg-accent p-3 text-center text-accent-foreground"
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
