'use client';

import { ACCOUNT_CURRENCIES, exactIntegerStringSchema } from '@pesly/shared';
import { useLocale, useTranslations } from 'next-intl';
import { Amount } from '@/components/ui/amount';
import { BalanceCard } from '@/components/ui/balance-card';
import type { ReactNode } from 'react';
import type { Locale } from '@/i18n/routing';
import type { CurrencyTotals } from '../totals';

interface MinorAmountProps {
  /** A minor-unit string from the API; anything but an exact integer renders a placeholder. */
  value: string;
  currency: string;
  locale: Locale;
  className?: string;
  softDecimals?: boolean;
  wrap?: boolean;
  fit?: boolean;
}

/**
 * `Amount` for an API string. The old `formatAmount` threw on a malformed value; here it shows a
 * dash instead, so one bad figure never takes the whole screen down.
 */
export function MinorAmount({
  value,
  currency,
  locale,
  className,
  softDecimals,
  wrap,
  fit,
}: MinorAmountProps) {
  const parsed = exactIntegerStringSchema.safeParse(value);
  if (!parsed.success) return <span className="text-muted-foreground">—</span>;
  return (
    <Amount
      value={BigInt(parsed.data)}
      currency={currency}
      locale={locale}
      className={className}
      softDecimals={softDecimals}
      wrap={wrap}
      fit={fit}
    />
  );
}

export interface AccountsHeadlineProps {
  /** Minor-unit strings per currency: what the user can spend (included accounts). */
  availableTotals: CurrencyTotals;
  /** Minor-unit strings per currency: every active account, card debt included. */
  netWorthTotals: CurrencyTotals;
  /** What can be done with the money, on the same card. */
  actions?: ReactNode;
}

/** Per currency, Available as the main figure and Net worth as the smaller secondary one. */
export function AccountsHeadline({
  availableTotals,
  netWorthTotals,
  actions,
}: AccountsHeadlineProps) {
  const t = useTranslations('accounts');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';

  return (
    <div className="grid gap-5 rounded-card bg-hero px-5 pt-4.5 pb-5 text-hero-foreground sm:grid-cols-2 sm:gap-8">
      {ACCOUNT_CURRENCIES.map((currency) => (
        <BalanceCard
          bare
          key={currency}
          label={t(`currencies.${currency}`)}
          primaryLabel={t('headline.available')}
          primary={
            <MinorAmount
              value={availableTotals[currency] ?? '0'}
              currency={currency}
              locale={locale}
              softDecimals
              fit
            />
          }
          secondaryLabel={t('headline.netWorth')}
          secondary={
            <MinorAmount
              value={netWorthTotals[currency] ?? '0'}
              currency={currency}
              locale={locale}
            />
          }
        />
      ))}
      {actions ? <div className="flex flex-wrap gap-2 sm:col-span-2">{actions}</div> : null}
    </div>
  );
}
