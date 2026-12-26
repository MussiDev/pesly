'use client';

import { useLocale, useTranslations } from 'next-intl';
import { HeroCard } from '@/components/ui/hero-card';
import type { Locale } from '@/i18n/routing';
import type { CurrencyTotal } from './shares-request';
import { useMoneyFormatter } from '@/lib/hidden-amounts';

/** One total per currency of what is listed; currencies are never converted into each other. */
export function SharesTotals({
  totals,
  partial,
}: {
  totals: readonly CurrencyTotal[];
  /** More pages remain, so the totals cover only what is loaded so far. */
  partial: boolean;
}) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('groups.shares.totals');
  const locale = useLocale() as Locale;

  return (
    <HeroCard
      label={t('title')}
      title={t('title')}
      figures={totals.map(({ currency, total }) => formatMoney(total, currency, locale))}
    >
      {partial ? <p className="text-small text-hero-muted">{t('partial')}</p> : null}
    </HeroCard>
  );
}
