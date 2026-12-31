'use client';
import {
  addMonths,
  dueDatesBetween,
  todayInTimeZone,
  type RecurringPaymentResponse,
} from '@pesly/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTimeZone, useLocale, useTranslations, useFormatter } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import type { RecurringLookups } from './recurring-lookups';

export function scheduleFor(
  payments: readonly RecurringPaymentResponse[],
  from: string,
  to: string,
) {
  return payments.flatMap((payment) =>
    payment.status === 'active'
      ? dueDatesBetween(payment, from, to).map((date) => ({ date, payment }))
      : [],
  );
}

/** Every day of the month `start` opens, `YYYY-MM-DD`. */
function daysOfMonth(start: Date): string[] {
  const days: string[] = [];
  const day = new Date(start);
  while (day.getUTCMonth() === start.getUTCMonth()) {
    days.push(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return days;
}

export function PaymentCalendar({
  payments,
  lookups,
}: {
  payments: readonly RecurringPaymentResponse[];
  lookups: RecurringLookups;
}) {
  const timeZone = useTimeZone() ?? 'UTC';
  const locale = useLocale();
  const t = useTranslations();
  const format = useFormatter();
  const money = useMoneyFormatter();
  const [month, setMonth] = useState(() => todayInTimeZone(new Date(), timeZone).slice(0, 7));
  const [selected, pick] = useState<string>();
  const year = month.slice(0, 4);
  const first = month + '-01';
  const start = new Date(first + 'T12:00:00Z');
  const days = daysOfMonth(start);
  const last = days.at(-1) ?? first;
  const dates = scheduleFor(payments, first, last);
  const annual = scheduleFor(payments, year + '-01-01', year + '-12-31');
  const sums = (items: typeof dates) => {
    if (items.some((i) => !lookups.accounts[i.payment.accountId])) return t('fynix.partial');
    return (
      (['ARS', 'USD'] as const)
        .flatMap((c) => {
          const values = items.filter((i) => lookups.accounts[i.payment.accountId]?.currency === c);
          return values.length
            ? [
                money(
                  values.reduce((total, i) => total + BigInt(i.payment.amount), 0n),
                  c,
                  locale,
                ),
              ]
            : [];
        })
        .join(' + ') || '—'
    );
  };
  const shift = (n: number) => {
    pick(undefined);
    setMonth(addMonths(month, n));
  };
  return (
    <section className="grid content-start gap-3 rounded-card bg-card p-4">
      <h2 className="text-heading">{t('fynix.calendar')}</h2>
      <div className="flex items-center justify-between">
        <button
          className="grid size-11 place-items-center rounded-lg border"
          aria-label={t('fynix.previous')}
          onClick={() => {
            shift(-1);
          }}
        >
          <ChevronLeft className="size-4" />
        </button>
        <span className="capitalize" aria-live="polite">
          {format.dateTime(start, { month: 'long', year: 'numeric', timeZone: 'UTC' })}
        </span>
        <button
          className="grid size-11 place-items-center rounded-lg border"
          aria-label={t('fynix.next')}
          onClick={() => {
            shift(1);
          }}
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center text-small">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i}>
            {format.dateTime(new Date(Date.UTC(2024, 0, 1 + i)), {
              weekday: 'narrow',
              timeZone: 'UTC',
            })}
          </span>
        ))}
        {days.map((day, i) => {
          const due = dates.filter((e) => e.date === day);
          const style =
            i === 0 ? { gridColumnStart: 1 + ((start.getUTCDay() + 6) % 7) } : undefined;
          return due.length === 0 ? (
            <span key={day} style={style} className="grid h-11 place-items-center">
              {i + 1}
            </span>
          ) : (
            <button
              key={day}
              type="button"
              aria-pressed={selected === day}
              aria-label={day + ' · ' + due.map((d) => d.payment.name).join(', ')}
              style={style}
              className="h-11 rounded-full bg-accent text-accent-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              onClick={() => {
                pick(day === selected ? undefined : day);
              }}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      {dates
        .filter((d) => d.date === selected)
        .map(({ payment }) => (
          <Link
            key={payment.id}
            className="rounded-lg border p-3"
            href={'/recurring/' + payment.id}
          >
            {payment.name} · {sums([{ date: selected ?? first, payment }])}
          </Link>
        ))}
      <div className="grid gap-2 border-t pt-3 text-small">
        <span>
          {t('fynix.monthTotal')} · {sums(dates)}
        </span>
        <span>
          {t('fynix.annual')} · {sums(annual)}
        </span>
        <span>
          {t('recurring.status.active')} · {payments.filter((p) => p.status === 'active').length} /{' '}
          {t('recurring.status.paused')} · {payments.filter((p) => p.status === 'paused').length}
        </span>
      </div>
    </section>
  );
}
