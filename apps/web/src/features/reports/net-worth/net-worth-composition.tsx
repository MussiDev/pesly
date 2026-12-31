'use client';

import { useTranslations } from 'next-intl';
import { Meter } from '@/components/ui/meter';
import { Panel } from '@/components/ui/panel';
import type { Locale } from '@/i18n/routing';
import { wholePercent } from '@/lib/chart-scale';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import type { NetWorthPointView, ReportCurrency } from '../report-view';

/**
 * How much of a net worth is in pesos and how much in dollars. The API converts the total, so what
 * the display currency does not hold is the converted rest. With a debt in one of them the parts do
 * not make a whole, and there is nothing to compare.
 */
export function NetWorthComposition({
  locale,
  currency,
  point,
}: {
  locale: Locale;
  currency: ReportCurrency;
  point: NetWorthPointView;
}) {
  const t = useTranslations('reports.netWorth');
  const formatMoney = useMoneyFormatter();
  const { total, ars, usd } = point;
  if (total === null || total <= 0n || ars < 0n || usd < 0n) return null;
  const own = currency === 'ARS' ? ars : usd;
  const parts = [
    { code: 'ARS', amount: ars, converted: currency === 'ARS' ? own : total - own },
    { code: 'USD', amount: usd, converted: currency === 'USD' ? own : total - own },
  ] as const;
  // The second share is what is left, so they always add up to 100.
  const first = wholePercent(parts[0].converted, total);
  const shares = [first, 100 - first];
  return (
    <Panel title={t('composition')} headingAs="h3">
      <dl className="grid gap-4">
        {parts.map((part, index) => (
          <div key={part.code} className="grid gap-2 text-small">
            <dt>{t(part.code === 'ARS' ? 'ars' : 'usd')}</dt>
            <dd className="flex items-center gap-3 tabular-nums">
              <Meter percent={shares[index] ?? 0} />
              <span className="shrink-0">{t('share', { percent: shares[index] ?? 0 })}</span>
              <span className="shrink-0 font-medium">
                {formatMoney(part.amount, part.code, locale)}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
