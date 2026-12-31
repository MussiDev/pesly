'use client';

import type { GoalTotal } from '@pesly/shared';
import { useLocale, useTranslations } from 'next-intl';
import { Meter } from '@/components/ui/meter';
import { Panel } from '@/components/ui/panel';
import { useMoneyFormatter } from '@/lib/hidden-amounts';

/** How far all the goals are together, per currency, as the API totals them. */
export function GoalsTotal({ totals }: { totals: readonly GoalTotal[] }) {
  const t = useTranslations('goals.list.total');
  const locale = useLocale();
  const formatMoney = useMoneyFormatter();
  return (
    <Panel title={t('title')}>
      <ul className="grid gap-4">
        {totals.map(({ currency, saved, targetAmount, percentage }) => (
          <li key={currency} className="grid gap-2">
            <p className="text-small tabular-nums">
              {t('saved', {
                saved: formatMoney(BigInt(saved), currency, locale),
                target: formatMoney(BigInt(targetAmount), currency, locale),
              })}
            </p>
            <div className="flex items-center gap-3">
              <Meter percent={percentage} />
              <span className="text-heading tabular-nums">
                {t('percent', { percent: percentage / 100 })}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
