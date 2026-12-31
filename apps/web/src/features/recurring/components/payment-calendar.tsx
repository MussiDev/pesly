'use client';
import {
  addMonths,
  dueDatesBetween,
  todayInTimeZone,
  type RecurringPaymentResponse,
} from '@pesly/shared';
import { Panel } from '@/components/ui/panel';
import { calendarDay } from '@/features/credit-cards/format-dates';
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

/** The whole weeks, Monday first, that cover the month `start` opens, `YYYY-MM-DD`. */
function weeksOfMonth(start: Date): string[] {
  const days: string[] = [];
  const day = new Date(start);
  day.setUTCDate(1 - ((start.getUTCDay() + 6) % 7));
  const next = new Date(start);
  next.setUTCMonth(next.getUTCMonth() + 1);
  while (day < next || days.length % 7 !== 0) {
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
  const first = month + '-01';
  const start = new Date(first + 'T12:00:00Z');
  const days = weeksOfMonth(start);
  const last = days.findLast((day) => day.startsWith(month)) ?? first;
  const dates = scheduleFor(payments, first, last);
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
        .join(' + ') || t('fynix.noPayments')
    );
  };
  const shift = (n: number) => {
    pick(undefined);
    setMonth(addMonths(month, n));
  };
  return (
    <Panel title={t('fynix.calendar')}>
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
        <span className="first-letter:uppercase" aria-live="polite">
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
          <span key={i} className="text-caption text-muted-foreground first-letter:uppercase">
            {format.dateTime(new Date(Date.UTC(2024, 0, 1 + i)), {
              weekday: 'short',
              timeZone: 'UTC',
            })}
          </span>
        ))}
        {days.map((day) => {
          const due = dates.filter((e) => e.date === day);
          const label = calendarDay(day);
          if (!day.startsWith(month)) {
            return (
              <span
                key={day}
                aria-hidden="true"
                className="grid h-11 place-items-center text-muted-foreground"
              >
                {label}
              </span>
            );
          }
          return due.length === 0 ? (
            <span key={day} className="grid h-11 place-items-center">
              {label}
            </span>
          ) : (
            <button
              key={day}
              type="button"
              aria-pressed={selected === day}
              aria-label={day + ' · ' + due.map((d) => d.payment.name).join(', ')}
              className="mx-auto size-11 rounded-full bg-accent text-accent-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              onClick={() => {
                pick(day === selected ? undefined : day);
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
      {dates
        .filter((d) => d.date === selected)
        .map(({ payment }) => (
          <Link
            key={payment.id}
            className="flex min-h-11 items-center rounded-lg bg-surface px-3 text-small"
            href={'/recurring/' + payment.id}
          >
            {payment.name} · {sums([{ date: selected ?? first, payment }])}
          </Link>
        ))}
      <div className="grid gap-2 border-t pt-3 text-small">
        <span>
          {t('fynix.monthTotal')} · {sums(dates)}
        </span>
      </div>
    </Panel>
  );
}
