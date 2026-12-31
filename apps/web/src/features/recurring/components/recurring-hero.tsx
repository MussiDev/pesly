'use client';

import { ACCOUNT_CURRENCIES, sumExact, type UpcomingItem } from '@pesly/shared';
import { useLocale, useTranslations } from 'next-intl';
import { HeroCard } from '@/components/ui/hero-card';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import type { RecurringLookups } from './recurring-lookups';

/** What the recurring payments take over the next 30 days, overdue ones included, per currency. */
export function RecurringHero({
  items,
  lookups,
}: {
  items: readonly UpcomingItem[];
  lookups: RecurringLookups;
}) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('recurring.hero');
  const locale = useLocale() === 'en' ? 'en' : 'es';
  const figures = ACCOUNT_CURRENCIES.flatMap((currency) => {
    const due = items.filter((item) => lookups.accounts[item.accountId]?.currency === currency);
    return due.length === 0
      ? []
      : [formatMoney(sumExact(due.map((item) => BigInt(item.amount))), currency, locale)];
  });
  const toConfirm = items.filter((item) => item.kind !== 'scheduled').length;
  return (
    <HeroCard
      tone="plain"
      label={t('label')}
      title={t('total')}
      figures={figures.length === 0 ? [formatMoney(0n, 'ARS', locale)] : figures}
      rows={toConfirm === 0 ? [] : [{ label: t('toConfirm'), values: [String(toConfirm)] }]}
    />
  );
}
