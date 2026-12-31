'use client';
import { useCallback } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { CategoryDetailItem } from '@pesly/shared';
import { Remote } from '@/components/ui/remote';
import { ColumnChart } from '@/components/ui/column-chart';
import { DataTable } from '@/components/ui/data-table';
import { Panel } from '@/components/ui/panel';
import { formatCalendarDate, formatShortDate } from '@/features/credit-cards/format-dates';
import { formatCompact } from '@/lib/chart-scale';
import { daysOfBudgetMonth } from '../helpers/budget-month';
import { useApiClient } from '@/lib/api-client-provider';
import { useAmountsHidden, useMoneyFormatter } from '@/lib/hidden-amounts';
import { categoryRowLabel } from '@/features/reports/category-names';
import type { BudgetView } from '../helpers/budget-view';
import type { CoveredCategoryGroup } from './budget-categories';

export function DailySpending({
  view,
  groups,
  selected,
}: {
  view: BudgetView;
  groups: readonly CoveredCategoryGroup[];
  selected: readonly string[];
}) {
  const api = useApiClient();
  const locale = useLocale();
  const t = useTranslations('fynix');
  const tMovements = useTranslations('movements.fields');
  const money = useMoneyFormatter();
  const load = useCallback(async () => {
    const details: CategoryDetailItem[] = [];
    for (const group of groups) {
      if (group.unavailable) return { items: [], verified: false };
      const result = await api.getCategoryDetail({ categoryId: group.id, month: view.month });
      if (!result.ok) return null;
      if (result.data.currency !== view.currency) return { items: [], verified: false };
      for (const item of result.data.items) {
        if (selected.includes(group.id) || (item.category && selected.includes(item.category.id)))
          details.push(item);
      }
    }
    const sum = details.reduce((total, item) => total + BigInt(item.amount ?? 0), 0n);
    return {
      items: details.sort((a, b) => b.day.localeCompare(a.day)),
      verified: sum === view.spent && details.every((item) => item.amount !== null),
    };
  }, [api, view.month, view.spent, view.currency, groups, selected]);
  const hidden = useAmountsHidden();
  const days = daysOfBudgetMonth(view.month);
  return (
    <Panel title={t('daily')}>
      <Remote load={load}>
        {({ items, verified }) => {
          if (!verified) return <p>{t('unreconciled')}</p>;
          if (items.length === 0) return <p>{t('empty')}</p>;
          const daily = Array.from({ length: days }, (_, i) =>
            items
              .filter((item) => Number.parseInt(item.day.slice(-2), 10) === i + 1)
              .reduce((a, b) => a + BigInt(b.amount ?? 0), 0n),
          );
          return (
            <>
              <ColumnChart
                label={t('daily')}
                formatTick={(value) => (hidden ? '' : formatCompact(value, locale))}
                columns={daily.map((value, index) => {
                  const day = `${view.month}-${String(index + 1).padStart(2, '0')}`;
                  return {
                    key: day,
                    label: String(index + 1),
                    up: value,
                    description: `${formatShortDate(day, locale)} · ${money(value, view.currency, locale)}`,
                  };
                })}
              />
              <h3 className="text-heading">{t('recent')}</h3>
              <DataTable
                label={t('recent')}
                rows={items.slice(0, 5)}
                rowKey={(item) => item.key}
                columns={[
                  {
                    key: 'day',
                    header: t('date'),
                    phone: 'detail',
                    cell: (item) => (
                      <time dateTime={item.day}>{formatCalendarDate(item.day, locale)}</time>
                    ),
                  },
                  {
                    key: 'label',
                    header: t('concept'),
                    phone: 'title',
                    cell: (item) => item.label,
                  },
                  {
                    key: 'category',
                    header: tMovements('category'),
                    phone: 'detail',
                    cell: (item) =>
                      item.category === null
                        ? ''
                        : categoryRowLabel(
                            { ...item.category, categoryId: item.category.id },
                            locale === 'en' ? 'en' : 'es',
                            { groupShares: t('uncategorized'), unnamed: t('uncategorized') },
                          ),
                  },
                  {
                    key: 'amount',
                    header: tMovements('amount'),
                    align: 'end',
                    phone: 'value',
                    cell: (item) => money(BigInt(item.amount ?? 0), view.currency, locale),
                  },
                ]}
              />
            </>
          );
        }}
      </Remote>
    </Panel>
  );
}
