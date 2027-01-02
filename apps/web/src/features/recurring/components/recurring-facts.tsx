'use client';

import {
  ACCOUNT_CURRENCIES,
  dueDatesBetween,
  sumExact,
  todayInTimeZone,
  type RecurringPaymentResponse,
} from '@pesly/shared';
import { CalendarCheck, Layers, Pause } from 'lucide-react';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { StatTile, StatTiles } from '@/components/ui/stat-tile';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import type { RecurringLookups } from './recurring-lookups';

/** The last day of the twelve months that start on `today`. */
function lastDayOfYearFrom(today: string): string {
  const end = new Date(`${today}T12:00:00Z`);
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString().slice(0, 10);
}

/** How many payments run or are paused, and what the active ones take in the next twelve months. */
export function RecurringFacts({
  payments,
  lookups,
}: {
  payments: readonly RecurringPaymentResponse[];
  lookups: RecurringLookups;
}) {
  const t = useTranslations('recurring.facts');
  const locale = useLocale();
  const formatMoney = useMoneyFormatter();
  const today = todayInTimeZone(new Date(), useTimeZone() ?? 'UTC');
  const until = lastDayOfYearFrom(today);
  const active = payments.filter((payment) => payment.status === 'active');
  const year = ACCOUNT_CURRENCIES.flatMap((currency) => {
    const amounts = active
      .filter((payment) => lookups.accounts[payment.accountId]?.currency === currency)
      .flatMap((payment) =>
        dueDatesBetween(payment, today, until).map(() => BigInt(payment.amount)),
      );
    return amounts.length === 0 ? [] : [formatMoney(sumExact(amounts), currency, locale)];
  });
  // A payment from an archived account has no known currency, so it cannot be added.
  const unknown = active.some((payment) => lookups.accounts[payment.accountId] === undefined);
  return (
    <StatTiles label={t('label')}>
      <StatTile icon={<CalendarCheck />} label={t('active')} values={[String(active.length)]} />
      <StatTile
        icon={<Pause />}
        label={t('paused')}
        values={[String(payments.length - active.length)]}
      />
      <StatTile
        icon={<Layers />}
        label={t('year')}
        values={year.length === 0 ? [formatMoney(0n, 'ARS', locale)] : year}
        hint={unknown ? t('incomplete') : undefined}
        className="col-span-full md:col-span-1"
      />
    </StatTiles>
  );
}
