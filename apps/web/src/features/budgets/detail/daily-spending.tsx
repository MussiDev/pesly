'use client';
import { useCallback } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { CategoryDetailItem } from '@pesly/shared';
import { Remote } from '@/components/ui/remote';
import { monthRange } from '@/features/category-spending/category-spending-month';
import { useApiClient } from '@/lib/api-client-provider';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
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
  const days = Number.parseInt(monthRange(view.month).to.slice(-2), 10);
  return (
    <section className="grid min-w-0 gap-4 rounded-card bg-card p-4">
      <h2 className="text-heading">{t('daily')}</h2>
      <Remote load={load}>
        {({ items, verified }) => {
          if (!verified) return <p>{t('unreconciled')}</p>;
          if (items.length === 0) return <p>{t('empty')}</p>;
          const daily = Array.from({ length: days }, (_, i) =>
            items
              .filter((item) => Number.parseInt(item.day.slice(-2), 10) === i + 1)
              .reduce((a, b) => a + BigInt(b.amount ?? 0), 0n),
          );
          const max = daily.reduce((a, b) => (a > b ? a : b), 1n);
          return (
            <>
              <ol className="flex min-w-0 gap-2 overflow-x-auto [contain:inline-size]">
                {daily.map((value, index) => {
                  const text = money(value, view.currency, locale);
                  return (
                    <li
                      key={index}
                      className="grid min-w-5 flex-1 gap-1 text-center text-caption"
                      title={text}
                    >
                      <span className="flex h-28 items-end justify-center border-b">
                        <span
                          className="w-3/4 rounded-t-sm bg-chart-1"
                          style={{ height: String(value > 0n ? (value * 100n) / max : 0n) + '%' }}
                        />
                      </span>
                      <span>
                        {index + 1}
                        <span className="sr-only"> · {text}</span>
                      </span>
                    </li>
                  );
                })}
              </ol>
              <p className="text-small">
                {t('average')} · {money(view.spent / BigInt(days), view.currency, locale)}
              </p>
              <h3>{t('recent')}</h3>
              <ul className="divide-y">
                {items.slice(0, 5).map((item) => (
                  <li key={item.key} className="flex flex-wrap gap-3 py-3 text-small">
                    <span>{item.day}</span>
                    <span>{item.label}</span>
                    <span className="ml-auto">
                      {money(BigInt(item.amount ?? 0), view.currency, locale)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          );
        }}
      </Remote>
    </section>
  );
}
