'use client';

import { ACCOUNT_CURRENCIES, type AccountCurrency, type NetWorthResponse } from '@pesly/shared';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ColumnChart } from '@/components/ui/column-chart';
import { Panel } from '@/components/ui/panel';
import { Select } from '@/components/ui/select';
import type { Locale } from '@/i18n/routing';
import { formatCompact } from '@/lib/chart-scale';
import { useAmountsHidden, useMoneyFormatter } from '@/lib/hidden-amounts';
import { signedPercent } from '@/lib/signed-percent';

export type HistoryPart = 'accounts' | 'investments';

const RANGES = [6, 12] as const;
type Range = (typeof RANGES)[number];

interface MonthValue {
  date: string;
  value: bigint;
}

/** The value of one part of the net worth at the end of each month, in one currency. */
export function historyOf(
  response: NetWorthResponse,
  part: HistoryPart,
  currency: AccountCurrency,
): MonthValue[] {
  return response.points.flatMap((point) => {
    const amounts = point[part];
    // An API of the previous release does not send the parts.
    return amounts === undefined ? [] : [{ date: point.date, value: BigInt(amounts[currency]) }];
  });
}

export interface ValueHistoryProps {
  response: NetWorthResponse;
  part: HistoryPart;
  title: string;
  description: string;
  locale: Locale;
}

/** How a value moved month by month. Currencies are never added up: one at a time. */
export function ValueHistory({ response, part, title, description, locale }: ValueHistoryProps) {
  const t = useTranslations('reports.history');
  const format = useFormatter();
  const money = useMoneyFormatter();
  const hidden = useAmountsHidden();
  const [range, setRange] = useState<Range>(6);
  const [chosen, setChosen] = useState<AccountCurrency>();
  const available = ACCOUNT_CURRENCIES.filter((code) =>
    historyOf(response, part, code).some(({ value }) => value !== 0n),
  );
  const currency = chosen !== undefined && available.includes(chosen) ? chosen : available[0];
  if (currency === undefined) {
    // Accounts always have a balance; portfolios have a value only once their first day is stored.
    return part === 'accounts' ? null : (
      <Panel title={title} description={description} headingAs="h3">
        <p className="text-small text-muted-foreground">{t('investmentsEmpty')}</p>
      </Panel>
    );
  }

  const months = historyOf(response, part, currency).slice(-range);
  const last = months.at(-1);
  const previous = months.at(-2);
  const change =
    last === undefined || previous === undefined ? undefined : last.value - previous.value;

  return (
    <Panel
      title={title}
      description={description}
      headingAs="h3"
      actions={
        <div className="flex flex-wrap gap-2">
          {available.length < 2 ? null : (
            <div className="w-24">
              <Select
                aria-label={t('currency')}
                value={currency}
                onChange={(event) => {
                  setChosen(available.find((code) => code === event.currentTarget.value));
                }}
              >
                {available.map((code) => (
                  <option key={code}>{code}</option>
                ))}
              </Select>
            </div>
          )}
          <div className="w-44">
            <Select
              aria-label={t('range')}
              value={String(range)}
              onChange={(event) => {
                const next = RANGES.find((months) => String(months) === event.currentTarget.value);
                if (next !== undefined) setRange(next);
              }}
            >
              {RANGES.map((count) => (
                <option key={count} value={count}>
                  {t('months', { count })}
                </option>
              ))}
            </Select>
          </div>
        </div>
      }
    >
      {change === undefined || previous === undefined ? null : (
        <p className="text-small text-muted-foreground">
          {hidden
            ? money(change, currency, locale)
            : t('change', {
                amount: `${change > 0n ? '+' : ''}${money(change, currency, locale)}`,
                percent: signedPercent(change, previous.value),
              })}
        </p>
      )}
      <ColumnChart
        label={title}
        formatTick={(value) => (hidden ? '' : formatCompact(value, locale))}
        columns={months.map(({ date, value }, index) => {
          const day = new Date(`${date}T00:00:00Z`);
          return {
            key: date,
            label: format.dateTime(day, { month: 'short', timeZone: 'UTC' }),
            up: value > 0n ? value : 0n,
            ...(value < 0n ? { down: -value } : {}),
            highlighted: index === months.length - 1,
            description: t('point', {
              date: format.dateTime(day, { dateStyle: 'medium', timeZone: 'UTC' }),
              value: money(value, currency, locale),
            }),
          };
        })}
      />
    </Panel>
  );
}
