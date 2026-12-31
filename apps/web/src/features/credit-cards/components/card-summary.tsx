'use client';

import { nextStatementDue, type CreditCardResponse, type StatementResponse } from '@pesly/shared';
import { CalendarDays, CircleCheck, CreditCard, Layers, ReceiptText } from 'lucide-react';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { userTimeZone } from '@/features/home/time-zone';
import type { Locale } from '@/i18n/routing';
import { Meter } from '@/components/ui/meter';
import { StatTile, StatTiles } from '@/components/ui/stat-tile';
import { cycleProgress, formatPeriod, formatShortDate } from '../format-dates';
import { useMoneyFormatter } from '@/lib/hidden-amounts';

interface CardSummaryProps {
  card: CreditCardResponse;
  /** Newest first, as the API returns them. */
  statements: readonly StatementResponse[];
  pendingDebt: { ARS: string; USD: string };
  /** Everything the card owes, installments included; absent when it could not be read. */
  totalDebt?: { ARS: bigint; USD: bigint } | undefined;
}

/** Today as `YYYY-MM-DD` in the person's zone (the en-CA layout is sortable and locale-free). */
function todayInZone(timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** Which card it is, what it owes and what is due next, with the cycle under them and its figures. */
export function CardSummary({ card, statements, pendingDebt, totalDebt }: CardSummaryProps) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('creditCards.detail');
  const plasticT = useTranslations('creditCards.plastic');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const timeZone = userTimeZone(useTimeZone());
  const openIndex = statements.findIndex((statement) => statement.status === 'open');
  const open = statements[openIndex];
  if (open === undefined) return null;

  const previous = statements[openIndex + 1];
  const progress = cycleProgress(open.closingDate, previous?.closingDate, todayInZone(timeZone));
  const status = previous?.payments?.ARS.status;
  const next = nextStatementDue(statements);
  const amounts = (figures: { ARS: bigint; USD: bigint }) =>
    (['ARS', 'USD'] as const)
      .filter((currency) => currency === 'ARS' || figures[currency] !== 0n)
      .map((currency) => formatMoney(figures[currency], currency, locale))
      .join(' + ');

  const accumulated = amounts({ ARS: BigInt(open.totals.ARS), USD: BigInt(open.totals.USD) });
  const plastic = [
    card.network && card.network !== 'other' ? plasticT(`networks.${card.network}`) : null,
    card.lastFour ? plasticT('masked', { digits: card.lastFour }) : null,
  ].filter((part) => part !== null);

  return (
    <div className="grid gap-3">
      <section
        aria-label={card.name}
        className="grid gap-5 rounded-card bg-hero p-5 text-hero-foreground md:p-6"
      >
        <div className="grid gap-4 md:grid-cols-3 md:gap-0 md:divide-x md:divide-current/15">
          <div className="flex min-w-0 items-center gap-4 md:pr-6">
            <CreditCard aria-hidden className="size-9 shrink-0" />
            <div className="grid min-w-0 gap-0.5">
              <p className="text-heading wrap-anywhere">{card.name}</p>
              <p className="text-small text-hero-muted">
                {plastic.length === 0 ? t('creditCard') : plastic.join(' ')}
              </p>
            </div>
          </div>
          {totalDebt === undefined ? null : (
            <dl className="grid min-w-0 content-center gap-0.5 md:px-6">
              <dt className="text-small text-hero-muted">{t('totalDebt')}</dt>
              <dd className="text-title wrap-anywhere tabular-nums">{amounts(totalDebt)}</dd>
            </dl>
          )}
          {next === null ? null : (
            <dl className="grid min-w-0 content-center gap-0.5 md:px-6">
              <dt className="flex items-center gap-2 text-small text-hero-muted">
                <CalendarDays aria-hidden className="size-4" />
                {t('nextStatement', { date: formatShortDate(next.dueDate, locale) })}
              </dt>
              <dd className="text-title wrap-anywhere tabular-nums">{amounts(next)}</dd>
            </dl>
          )}
        </div>
        <div className="grid gap-1.5">
          <div className="flex">
            <Meter
              tone="hero"
              percent={Math.round(progress.ratio * 100)}
              label={t('cycleDay', { day: progress.day, length: progress.length })}
            />
          </div>
          <div className="flex flex-wrap justify-between gap-x-4 text-caption text-hero-muted">
            <span>
              {formatPeriod(open.period, locale)} · {t('open')}
            </span>
            <span>{t('closes', { date: formatShortDate(open.closingDate, locale) })}</span>
            <span>{t('due', { date: formatShortDate(open.dueDate, locale) })}</span>
          </div>
        </div>
      </section>
      <StatTiles>
        <StatTile icon={<ReceiptText />} label={t('accumulated')} values={[accumulated]} />
        <StatTile
          icon={<Layers />}
          label={t('futureInstallments')}
          values={[amounts({ ARS: BigInt(pendingDebt.ARS), USD: BigInt(pendingDebt.USD) })]}
        />
        {previous === undefined ? null : (
          <StatTile
            icon={<CircleCheck />}
            label={formatPeriod(previous.period, locale)}
            values={[status === undefined ? t('closed') : t(`paymentStatus.${status}`)]}
          />
        )}
      </StatTiles>
    </div>
  );
}
