'use client';

import { CloudOff, CreditCard, Repeat } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { IconTile } from '@/components/ui/icon-tile';
import { formatShortDate } from '@/features/credit-cards/format-dates';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { cn } from '@/lib/utils';
import type { QueueItem } from '../attention/attention-items';
import type { ConvertedView, Currency, DueItemView } from '../dashboard-view';

/** What fits at a glance; the rest waits behind a button. */
const SHOWN_AT_FIRST = 5;

interface ToPayCardProps {
  locale: Locale;
  currency: Currency;
  /** The dashboard's own day, `YYYY-MM-DD`. */
  today: string;
  dueSoon: ConvertedView;
  items: DueItemView[];
  queue: QueueItem[];
}

/**
 * Everything to pay within the week in one list, overdue first, each with the one thing the person
 * can do about it; and the changes of this device that could not be sent, at the foot.
 */
export function ToPayCard({ locale, currency, today, dueSoon, items, queue }: ToPayCardProps) {
  const t = useTranslations('dashboard');
  const formatMoney = useMoneyFormatter();
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, SHOWN_AT_FIRST);

  return (
    <Card className="min-w-0 gap-2">
      <CardHeader>
        <CardTitle as="h2">{t('toPay.title')}</CardTitle>
        {dueSoon.total !== null && dueSoon.total > 0n ? (
          <p className="text-small text-muted-foreground tabular-nums">
            {t('toPay.total', { amount: formatMoney(dueSoon.total, currency, locale) })}
          </p>
        ) : null}
      </CardHeader>
      <CardContent className="grid min-w-0 gap-2">
        {items.length === 0 ? (
          <p className="text-small text-muted-foreground">{t('toPay.empty')}</p>
        ) : (
          <ul aria-label={t('toPay.title')} className="grid min-w-0 divide-y divide-border/70">
            {shown.map((item) => (
              <DueRow key={item.key} item={item} locale={locale} today={today} />
            ))}
          </ul>
        )}
        {shown.length < items.length ? (
          <Button
            variant="ghost"
            onClick={() => {
              setAll(true);
            }}
          >
            {t('toPay.showAll', { count: items.length })}
          </Button>
        ) : null}
        {items.length === 0 ? null : (
          <Link
            href="/recurring"
            className="inline-flex min-h-11 items-center justify-self-start text-small font-medium text-primary underline-offset-4 hover:underline"
          >
            {t('toPay.seeAll')}
          </Link>
        )}
        {queue.length === 0 ? null : (
          <ul className="grid min-w-0 gap-2">
            {queue.map((item) => (
              <li key={item.kind}>
                <Link
                  href={item.href}
                  className="flex min-h-11 items-center gap-2 rounded-lg bg-warning/10 px-3 py-2 text-small font-semibold text-warning outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <CloudOff aria-hidden className="size-4 shrink-0" />
                  {t(`queue.${item.kind}`, { count: item.count })}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function DueRow({ item, locale, today }: { item: DueItemView; locale: Locale; today: string }) {
  const t = useTranslations('dashboard.toPay');
  const formatMoney = useMoneyFormatter();
  const name = item.name === null || item.name === '' ? t(item.kind) : item.name;
  const date = formatShortDate(item.date, locale);
  const when = item.overdue
    ? t('overdue', { date })
    : item.date === today
      ? t('today')
      : t('due', { date });
  return (
    <li className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
      <IconTile>{item.kind === 'statement' ? <CreditCard /> : <Repeat />}</IconTile>
      <Link
        href={item.href}
        className="flex min-h-11 min-w-0 flex-1 basis-28 flex-wrap content-center items-center gap-x-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="grid min-w-0 flex-1 basis-24">
          <span className="text-small font-medium wrap-anywhere">{name}</span>
          <span
            className={cn(
              'text-caption',
              item.overdue ? 'font-semibold text-destructive' : 'text-muted-foreground',
            )}
          >
            {when}
          </span>
          {item.fromAvailable ? null : (
            <span className="text-caption text-muted-foreground">{t('notFromAvailable')}</span>
          )}
        </span>
        {/* Beside the name when both fit, under it when they do not: it never squeezes the name. */}
        <span className="max-w-full text-small font-medium wrap-anywhere tabular-nums">
          {item.amounts
            .map(({ currency, value }) => formatMoney(value, currency, locale))
            .join(' + ')}
        </span>
      </Link>
      {item.action === 'automatic' ? (
        <span className="ml-auto shrink-0 text-caption text-muted-foreground">
          {t('automatic')}
        </span>
      ) : item.actionHref !== null && item.action !== 'none' ? (
        <Link
          href={item.actionHref}
          aria-label={t(`${item.action}Label`, { name })}
          className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'ml-auto')}
        >
          {t(item.action)}
        </Link>
      ) : null}
    </li>
  );
}
