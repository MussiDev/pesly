'use client';

import type { BalancesResponse, CategoryLanguage, GroupCategoryResponse } from '@pesly/shared';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApiClient } from '@/lib/api-client-provider';
import { GroupExpensesContainer } from '../expenses/list/group-expenses-container';
import { GroupNotFoundView } from '../components/group-not-found';
import { isGroupId } from '../group-id';
import { ActiveFilterChips } from './components/active-filter-chips';
import { ExpenseTiles } from './components/expense-tiles';
import { ownBalanceLines } from './own-balances';
import { CategoryFilter } from './components/category-filter';
import { MonthPicker } from './components/month-picker';
import { currentMonth, monthBounds, offeredMonths } from './months';
import { resolveCategory } from './resolve-category';
import { CategorySummaryContainer } from './summary-container';
import { filteredTotals } from './summary-view';
import type { CategoryDisplay, SummaryView } from './types';

/**
 * The expenses page: a month picker, the spending summary, the category filter and the list. The
 * month and the filter are state here, not in the URL (D5), and reset when the group changes.
 */
export function GroupExpensesPage({
  groupId,
  focusExpenseId,
}: {
  groupId: string;
  /** An expense to show highlighted, as a push notification links to it. */
  focusExpenseId?: string;
}) {
  if (!isGroupId(groupId)) return <GroupNotFoundView />;
  const focus =
    focusExpenseId !== undefined && isGroupId(focusExpenseId) ? focusExpenseId : undefined;
  return <GroupExpensesPageScreen key={groupId} groupId={groupId} focusExpenseId={focus} />;
}

function GroupExpensesPageScreen({
  groupId,
  focusExpenseId,
}: {
  groupId: string;
  focusExpenseId: string | undefined;
}) {
  const api = useApiClient();
  const t = useTranslations('groups.categoryViews.page');
  const tExpenses = useTranslations('groups.expenses');
  const locale = useLocale();
  const language: CategoryLanguage = locale === 'en' ? 'en' : 'es';
  const timeZone = useTimeZone() ?? 'UTC';
  const [now] = useState(() => new Date());
  const months = useMemo(() => offeredMonths(now, timeZone), [now, timeZone]);
  const [month, setMonth] = useState(() => currentMonth(now, timeZone));
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [payerMemberId, setPayerMemberId] = useState('');
  const [selfMemberId, setSelfMemberId] = useState<string>();
  const [balances, setBalances] = useState<BalancesResponse>();
  const [categories, setCategories] = useState<GroupCategoryResponse[]>([]);
  const [loaded, setLoaded] = useState<{ key: string; view: SummaryView }>();
  const range = useMemo(() => monthBounds(month, timeZone), [month, timeZone]);

  // A linked expense may belong to an earlier month: the picker moves there so the row is in view.
  useEffect(() => {
    if (focusExpenseId === undefined) return;
    let active = true;
    void api.getGroupExpense(groupId, focusExpenseId).then((result) => {
      if (!active || !result.ok) return;
      const target = currentMonth(new Date(result.data.occurredAt), timeZone);
      if (months.includes(target)) setMonth(target);
    });
    return () => {
      active = false;
    };
  }, [api, groupId, focusExpenseId, months, timeZone]);

  // Secondary: without it the tile of the balance stays out.
  useEffect(() => {
    let active = true;
    void api.getGroupBalances(groupId).then((result) => {
      if (!active || !result.ok) return;
      setBalances(result.data);
    });
    return () => {
      active = false;
    };
  }, [api, groupId]);

  const onLoadedOptions = useCallback((next: GroupCategoryResponse[], self: string) => {
    setCategories(next);
    setSelfMemberId(self);
  }, []);
  const summaryKey = `${month}|${payerMemberId}`;
  const onLoadedSummary = useCallback(
    (view: SummaryView) => {
      setLoaded({ key: summaryKey, view });
    },
    [summaryKey],
  );

  // The summary of another month says nothing about this one (D8, D10).
  const view = loaded?.key === summaryKey ? loaded.view : undefined;

  const displays = new Map<string, CategoryDisplay>();
  for (const category of categories) {
    displays.set(
      category.id,
      resolveCategory(category.id, categories, language, tExpenses('uncategorized')),
    );
  }
  const options: CategoryDisplay[] = categories
    .filter((category) => category.archivedAt === null)
    .map((category) => displays.get(category.id))
    .filter((display): display is CategoryDisplay => display !== undefined);
  for (const entry of view?.currencies ?? []) {
    for (const line of entry.lines) {
      const { display } = line;
      // A merged "No category" line stands for several ids; one chip represents them all.
      if (!display.known) {
        const [first] = line.categoryIds;
        if (first !== undefined) displays.set(first, { ...display, id: first });
        continue;
      }
      if (!display.archived) continue;
      if (!options.some((option) => option.id === display.id)) options.push(display);
      displays.set(display.id, display);
    }
  }
  const offered = new Set(options.map((option) => option.id));
  const selected: CategoryDisplay[] = categoryIds.flatMap((id) => {
    const display = displays.get(id);
    return display === undefined ? [] : [display];
  });

  const ownLines =
    balances === undefined || selfMemberId === undefined
      ? undefined
      : ownBalanceLines(balances, selfMemberId);

  function changeMonth(next: string) {
    if (!months.includes(next)) return;
    setMonth(next);
    // An archived category is only offered for months that have a line for it, so it cannot
    // follow the filter into a month whose summary is not known yet.
    setCategoryIds((current) =>
      current.filter((id) => categories.some((c) => c.id === id && c.archivedAt === null)),
    );
  }

  function toggle(id: string) {
    if (!offered.has(id) && !categoryIds.includes(id)) return;
    setCategoryIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  return (
    <GroupExpensesContainer
      groupId={groupId}
      focusExpenseId={focusExpenseId}
      range={range}
      categoryIds={categoryIds}
      filteredTotals={
        view === undefined
          ? undefined
          : categoryIds.length === 0
            ? view.currencies
            : filteredTotals(view, categoryIds)
      }
      payerMemberId={payerMemberId}
      onPayerChange={setPayerMemberId}
      onClearFilter={() => {
        setCategoryIds([]);
        setPayerMemberId('');
      }}
      onLoadedOptions={onLoadedOptions}
      knownCategories={displays}
      aside={
        <CategorySummaryContainer
          groupId={groupId}
          range={range}
          payerMemberId={payerMemberId}
          selectedCategoryIds={categoryIds}
          onSelectCategory={setCategoryIds}
          onLoaded={onLoadedSummary}
        />
      }
      controls={
        <section aria-label={t('filters')} className="grid grid-cols-1 gap-4">
          <MonthPicker months={months} value={month} onChange={changeMonth} />
          <ExpenseTiles view={view} balances={ownLines} />
          <CategoryFilter options={options} selected={categoryIds} onToggle={toggle} />
          <ActiveFilterChips
            selected={selected}
            onRemove={toggle}
            onClear={() => {
              setCategoryIds([]);
            }}
          />
        </section>
      }
    />
  );
}
