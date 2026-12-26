import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { addMonths } from '@pesly/shared';
import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { formatMonth } from '@/lib/format-month';
import type {
  GroupMonthView,
  MonthCurrencyView,
  MonthTransferRow,
} from '../detail/group-month-view';
import { CategoryChip } from '../category-views/components/category-chip';
import { MemberAvatar } from './member-avatar';
import { GroupSectionState, type SectionStatus } from './group-section-state';
import { useMoneyFormatter } from '@/lib/hidden-amounts';

interface GroupMonthCardProps {
  groupId: string;
  /** `YYYY-MM` shown, and the user's current one: the stepper never goes past it. */
  month: string;
  currentMonth: string;
  onMonthChange: (month: string) => void;
  status: SectionStatus;
  /** Present when `status` is ready. */
  view: GroupMonthView | undefined;
  onRetry: () => void;
}

/** A share in basis points as a CSS width; display only, never money. */
function widthOf(basisPoints: number): string {
  return `${String(Math.max(2, Math.round(basisPoints / 100)))}%`;
}

function CurrencyBlock({ entry, language }: { entry: MonthCurrencyView; language: 'en' | 'es' }) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('groups.detail.month');
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-1 gap-0.5">
        <p className="text-small text-muted-foreground">{t('spentTogether')}</p>
        <p className="text-title break-words tabular-nums">
          {formatMoney(entry.total, entry.currency, language)}
        </p>
        <p className="text-caption text-muted-foreground">
          {t('expenseCount', { count: entry.count })}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-2">
        <h3 className="text-small font-semibold">{t('whoPaid')}</h3>
        <ul role="list" className="grid grid-cols-1 gap-3">
          {entry.payers.map((payer) => (
            <li key={payer.memberId} className="flex items-center gap-3">
              <MemberAvatar id={payer.memberId} name={payer.name} size="sm" />
              <div className="grid min-w-0 flex-1 gap-1">
                <div className="flex min-w-0 items-baseline justify-between gap-3 text-small">
                  <span className="min-w-0 truncate font-medium">
                    {payer.isSelf ? t('you') : payer.name}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">
                    {formatMoney(payer.total, entry.currency, language)}
                  </span>
                </div>
                <div aria-hidden className="h-2 overflow-hidden rounded-pill bg-muted">
                  <div
                    className="h-full rounded-pill bg-primary"
                    style={{ width: widthOf(payer.shareBasisPoints) }}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {entry.topCategories.length === 0 ? null : (
        <div className="grid grid-cols-1 gap-2">
          <h3 className="text-small font-semibold">{t('where')}</h3>
          <ul role="list" className="grid grid-cols-1 gap-1.5">
            {entry.topCategories.map((line) => (
              <li
                key={line.key}
                className="flex min-w-0 items-center justify-between gap-3 text-small"
              >
                <CategoryChip display={line.display} size="sm" />
                <span className="shrink-0 tabular-nums">
                  {formatMoney(line.total, entry.currency, language)}
                </span>
              </li>
            ))}
          </ul>
          {entry.otherCategories > 0 ? (
            <p className="text-caption text-muted-foreground">
              {t('otherCategories', { count: entry.otherCategories })}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

function transferText(
  row: MonthTransferRow,
  t: ReturnType<typeof useTranslations<'groups.detail.month'>>,
): string {
  if (row.fromSelf) return t('transferFromYou', { to: row.toName });
  if (row.toSelf) return t('transferToYou', { from: row.fromName });
  return t('transfer', { from: row.fromName, to: row.toName });
}

/**
 * One month of the group at a glance: what was spent together, who put the money, where it went
 * and who passed money to whom. Pure: the container loads the month.
 */
export function GroupMonthCard({
  groupId,
  month,
  currentMonth,
  onMonthChange,
  status,
  view,
  onRetry,
}: GroupMonthCardProps) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('groups.detail.month');
  const language = useLocale() === 'en' ? 'en' : 'es';
  const expensesHref = `/groups/${encodeURIComponent(groupId)}/expenses`;
  // `YYYY-MM` strings compare in calendar order.
  const atLatest = month >= currentMonth;
  const empty = view !== undefined && view.currencies.length === 0 && view.transfers.length === 0;

  return (
    <section
      aria-labelledby="group-month-title"
      className="grid grid-cols-1 gap-4 rounded-card bg-card p-4 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="group-month-title" className="min-w-0 text-heading">
          <span className="sr-only">{t('title')}: </span>
          <span className="block truncate first-letter:uppercase">
            {formatMonth(month, language)}
          </span>
        </h2>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('previous')}
            onClick={() => {
              onMonthChange(addMonths(month, -1));
            }}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('next')}
            disabled={atLatest}
            onClick={() => {
              onMonthChange(addMonths(month, 1));
            }}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>

      <GroupSectionState status={status} onRetry={onRetry}>
        {view === undefined ? null : empty ? (
          <p className="text-small text-muted-foreground">{t('empty')}</p>
        ) : (
          <div className="grid grid-cols-1 gap-6">
            {view.currencies.map((entry) => (
              <CurrencyBlock key={entry.currency} entry={entry} language={language} />
            ))}

            <div className="grid grid-cols-1 gap-2">
              <h3 className="text-small font-semibold">{t('transfers')}</h3>
              {view.transfers.length === 0 ? (
                <p className="text-small text-muted-foreground">{t('noTransfers')}</p>
              ) : (
                <ul role="list" className="grid grid-cols-1 gap-1.5">
                  {view.transfers.map((row) => (
                    <li
                      key={row.id}
                      className="flex min-w-0 items-baseline justify-between gap-3 text-small"
                    >
                      <span className="min-w-0 break-words">{transferText(row, t)}</span>
                      <span className="shrink-0 font-semibold tabular-nums">
                        {formatMoney(row.amount, row.currency, language)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {view.transfersPartial ? (
                <p className="text-caption text-muted-foreground">{t('transfersPartial')}</p>
              ) : null}
            </div>

            <Link
              href={expensesHref}
              className={buttonVariants({ variant: 'outline', className: 'justify-self-start' })}
            >
              {t('seeExpenses')}
              <ArrowRight aria-hidden />
            </Link>
          </div>
        )}
      </GroupSectionState>
    </section>
  );
}
