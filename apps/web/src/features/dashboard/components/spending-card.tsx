'use client';

import { useTranslations } from 'next-intl';
import { DonutChart } from '@/components/ui/donut-chart';
import { CardPurchasesNote } from '@/components/card-purchases-note';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatShortDate } from '@/features/credit-cards/format-dates';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { ringShares } from '@/lib/ring-shares';
import type { CategoryView, Currency, MonthView } from '../dashboard-view';
import { formatWholePercent } from '../format';
import { DeltaChip } from './delta-chip';
import { MonthNotice } from './month-notice';

const TOP_CATEGORIES = 3;
/** The colours of the first parts of the ring beside them. */
const BARS = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3'] as const;

/** The month's spending, how it compares, and the three categories that took the most. */
export function SpendingCard({
  locale,
  currency,
  month,
  categories,
}: {
  locale: Locale;
  currency: Currency;
  month: MonthView;
  categories: CategoryView[];
}) {
  const t = useTranslations('dashboard');
  const formatMoney = useMoneyFormatter();
  const pending = month.pendingCard;
  return (
    <Card className="min-w-0 gap-4">
      <CardHeader>
        <CardTitle as="h2">{t('spending.title')}</CardTitle>
        <p className="text-title wrap-anywhere tabular-nums">
          {formatMoney(month.expenses.value, currency, locale)}
        </p>
        {/* Without a previous month there is nothing to compare: no chip rather than a dash. */}
        {month.expenses.change === null ? null : (
          <div>
            <DeltaChip change={month.expenses.change} kind="expense" locale={locale} />
          </div>
        )}
        {month.paidForOthers === 0n ? null : (
          <p className="text-small text-muted-foreground">
            {t('spending.paidForOthers', {
              amount: formatMoney(month.paidForOthers, currency, locale),
            })}
          </p>
        )}
      </CardHeader>
      <CardContent className="grid min-w-0 gap-4">
        {categories.length === 0 ? (
          <p className="text-small text-muted-foreground">{t('spending.empty')}</p>
        ) : (
          <div className="flex min-w-0 items-center gap-3">
            <DonutChart
              size="sm"
              legend={false}
              label={t('spending.title')}
              segments={ringShares(categories, t('categories.other')).map((part) => ({
                key: part.key,
                label: part.label,
                basisPoints: part.basisPoints,
              }))}
              formatPercent={String}
            />
            <ul aria-label={t('spending.topLabel')} className="grid min-w-0 flex-1 gap-1">
              {categories.slice(0, TOP_CATEGORIES).map((category, index) => (
                <li key={category.key} className="min-w-0">
                  <CategoryLine
                    locale={locale}
                    currency={currency}
                    category={category}
                    bar={BARS[index] ?? BARS[0]}
                  />
                </li>
              ))}
            </ul>
          </div>
        )}
        {pending.amounts.length > 0 ? (
          <div
            role="note"
            data-slot="pending-card-note"
            className="grid min-w-0 gap-0.5 rounded-lg bg-muted px-3 py-2.5 text-small text-muted-foreground"
          >
            <p className="font-medium text-foreground">
              {t('month.pendingCard.label')}{' '}
              <span className="font-semibold wrap-anywhere tabular-nums">
                {pending.amounts
                  .map((amount) => formatMoney(amount.value, amount.currency, locale))
                  .join(' + ')}
              </span>
            </p>
            {pending.nextDueDate === null ? null : (
              <p>
                {t('month.pendingCard.due', {
                  date: formatShortDate(pending.nextDueDate, locale),
                })}
              </p>
            )}
            <p>{t('month.pendingCard.reason')}</p>
          </div>
        ) : (
          <CardPurchasesNote />
        )}
        <MonthNotice count={month.leftOutCount} />
        <Link
          href="/reports/categories"
          className="inline-flex min-h-11 items-center justify-self-start text-small font-medium text-primary underline-offset-4 hover:underline"
        >
          {t('spending.viewReport')}
        </Link>
      </CardContent>
    </Card>
  );
}

function CategoryLine({
  locale,
  currency,
  category,
  bar,
}: {
  locale: Locale;
  currency: Currency;
  category: CategoryView;
  bar: string;
}) {
  const t = useTranslations('dashboard');
  const formatMoney = useMoneyFormatter();
  const label = category.label === '' ? t('categories.other') : category.label;
  const line = (
    <>
      <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 text-small">
        <span className="min-w-0 font-medium wrap-anywhere">{label}</span>
        <span className="text-muted-foreground tabular-nums">
          <span>{formatMoney(category.amount, currency, locale)}</span>
          {' · '}
          <span>
            {category.underOne === true
              ? `<${formatWholePercent(1, locale)}`
              : formatWholePercent(category.share, locale)}
          </span>
        </span>
      </span>
      <span aria-hidden="true" className="h-2 overflow-hidden rounded-pill bg-muted">
        <span
          data-slot="share-bar"
          className={`block h-full rounded-pill ${bar}`}
          style={{ width: `${Math.min(100, Math.max(1, category.share))}%` }}
        />
      </span>
    </>
  );
  const className = 'grid min-h-11 min-w-0 content-center gap-1.5 py-1';
  return category.href === undefined ? (
    <span className={className}>{line}</span>
  ) : (
    <Link
      href={category.href}
      className={`${className} rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring`}
    >
      <span className="sr-only">{t('spending.open', { name: label })}</span>
      {line}
    </Link>
  );
}
