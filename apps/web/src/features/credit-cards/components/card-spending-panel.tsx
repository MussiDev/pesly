'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { DonutCentre, DonutChart } from '@/components/ui/donut-chart';
import { Panel } from '@/components/ui/panel';
import { Select } from '@/components/ui/select';
import type { Locale } from '@/i18n/routing';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { formatRingPercent, ringShares } from '@/lib/ring-shares';
import { CARD_PERIODS, type CardPeriod, type CardSpend } from '../card-spending';

/** What the card was used for, one currency at a time. */
export function CardSpendingPanel({
  spending,
  categoryNames,
  period,
  onPeriod,
}: {
  spending: readonly CardSpend[];
  categoryNames: ReadonlyMap<string, string>;
  period: CardPeriod;
  onPeriod: (period: CardPeriod) => void;
}) {
  const t = useTranslations('creditCards.spending');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const formatMoney = useMoneyFormatter();
  const currencies = (['ARS', 'USD'] as const).filter((currency) =>
    spending.some((item) => item.currency === currency && item.amount > 0n),
  );
  const [chosen, setChosen] = useState<'ARS' | 'USD'>();
  const currency =
    chosen !== undefined && currencies.includes(chosen) ? chosen : (currencies[0] ?? 'ARS');
  const parts = spending.filter((item) => item.currency === currency);
  const total = parts.reduce((sum, item) => sum + item.amount, 0n);
  const shares = ringShares(
    parts.map((item) => ({
      key: item.categoryId ?? 'none',
      label:
        (item.categoryId === null ? undefined : categoryNames.get(item.categoryId)) ??
        t('noCategory'),
      amount: item.amount,
    })),
    t('other'),
  );
  return (
    <Panel
      title={t('title')}
      actions={
        <span className="flex gap-2">
          {currencies.length > 1 ? (
            <Select
              aria-label={t('currency')}
              value={currency}
              onChange={(event) => {
                setChosen(event.target.value === 'USD' ? 'USD' : 'ARS');
              }}
            >
              <option value="ARS">ARS</option>
              <option value="USD">USD</option>
            </Select>
          ) : null}
          <Select
            aria-label={t('period')}
            value={period}
            onChange={(event) => {
              const next = CARD_PERIODS.find((item) => item === event.target.value);
              if (next !== undefined) onPeriod(next);
            }}
          >
            {CARD_PERIODS.map((item) => (
              <option key={item} value={item}>
                {t(`periods.${item}`)}
              </option>
            ))}
          </Select>
        </span>
      }
    >
      {shares.length === 0 ? (
        <p className="text-small text-muted-foreground">{t('empty')}</p>
      ) : (
        <DonutChart
          label={t('title')}
          size="lg"
          segments={shares.map((share) => ({
            ...share,
            amount: formatMoney(share.amount, currency, locale),
          }))}
          formatPercent={(basisPoints) => formatRingPercent(basisPoints, locale)}
          centre={<DonutCentre label={t('total')} value={formatMoney(total, currency, locale)} />}
        />
      )}
    </Panel>
  );
}
