'use client';

import {
  todayInTimeZone,
  type CreditCardResponse,
  type InstallmentPurchaseResponse,
} from '@pesly/shared';
import { useLocale, useTimeZone } from 'next-intl';
import { useCallback, useState } from 'react';
import { Remote } from '@/components/ui/remote';
import { categoryLabel } from '@/features/categories/category-display';
import { userTimeZone } from '@/features/home/time-zone';
import type { Locale } from '@/i18n/routing';
import { useApiClient } from '@/lib/api-client-provider';
import { useOnlineStatus } from '@/lib/connectivity';
import {
  cardAccountIds,
  cardPeriodRange,
  cardSpending,
  RECENT_PURCHASES,
  recentPurchases,
  type CardPeriod,
} from '../card-spending';
import { CardRecentPurchases } from '../components/card-recent-purchases';
import { CardSpendingPanel } from '../components/card-spending-panel';
import { loadExpenseCategories, loadGroupNames, queuedMovementIds } from '../load-card-reference';

interface CardActivityProps {
  card: CreditCardResponse;
  /** Already read by the page; absent, this reads them. */
  purchases?: readonly InstallmentPurchaseResponse[] | undefined;
}

function dayIn(timeZone: string, instant: string): string {
  return todayInTimeZone(new Date(instant), timeZone);
}

/** What the card was used for and its last purchases, read once they are in view. */
export function CardActivityContainer({ card, purchases }: CardActivityProps) {
  const api = useApiClient();
  const online = useOnlineStatus();
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const timeZone = userTimeZone(useTimeZone());
  const [period, setPeriod] = useState<CardPeriod>('thisMonth');

  const loadShared = useCallback(async () => {
    const [bought, categories] = await Promise.all([
      purchases ??
        api
          .listInstallmentPurchases(card.id)
          .then((result) => (result.ok ? result.data.items : null)),
      loadExpenseCategories(api),
    ]);
    return bought === null || categories === null ? null : { purchases: bought, categories };
  }, [api, card.id, purchases]);

  const loadSpending = useCallback(async () => {
    const range = cardPeriodRange(period, todayInTimeZone(new Date(), timeZone).slice(0, 7));
    const [shared, ...summaries] = await Promise.all([
      loadShared(),
      ...cardAccountIds(card).map(({ accountId }) =>
        api.getMovementSummary({ accountId, type: 'expense', ...range }),
      ),
    ]);
    if (shared === null) return null;
    const read = summaries.flatMap((result) => (result.ok ? [result.data] : []));
    if (read.length !== summaries.length) return null;
    return {
      spending: cardSpending(read, shared.purchases, range),
      names: new Map(
        [...shared.categories].map(([id, category]) => [id, categoryLabel(category, locale)]),
      ),
    };
  }, [api, card, loadShared, locale, period, timeZone]);

  const loadRecent = useCallback(async () => {
    const [shared, queued, ...pages] = await Promise.all([
      loadShared(),
      queuedMovementIds(),
      ...cardAccountIds(card).map(({ accountId }) =>
        api.listMovements({ accountId, type: 'expense', limit: RECENT_PURCHASES }),
      ),
    ]);
    if (shared === null) return null;
    const read = pages.flatMap((result) => (result.ok ? [result.data] : []));
    if (read.length !== pages.length) return null;
    const [ars, usd] = read;
    const rows = (page: typeof ars, currency: 'ARS' | 'USD') =>
      (page?.items ?? []).map((movement) => ({
        id: movement.id,
        title: movement.note,
        categoryId: movement.categoryId,
        day: dayIn(timeZone, movement.occurredAt),
        currency,
        amount: BigInt(movement.amount),
        // The API lists the card refunds among the expenses, as what they lower.
        refund: movement.type !== 'expense',
        groupExpense: page?.groupLinks[movement.id] ?? null,
        queued: queued.has(movement.id),
      }));
    const recent = recentPurchases([...rows(ars, 'ARS'), ...rows(usd, 'USD')], shared.purchases);
    return {
      recent,
      groupNames: await loadGroupNames(
        api,
        recent.map((item) => item.groupExpense ?? null),
      ),
      categories: shared.categories,
    };
  }, [api, card, loadShared, timeZone]);

  return (
    <>
      <Remote load={loadSpending}>
        {({ spending, names }) => (
          <CardSpendingPanel
            spending={spending}
            categoryNames={names}
            period={period}
            onPeriod={setPeriod}
          />
        )}
      </Remote>
      <Remote load={loadRecent}>
        {({ recent, categories, groupNames }) => (
          <CardRecentPurchases
            purchases={recent}
            cardId={card.id}
            categories={categories}
            groupNames={groupNames}
            online={online}
            allHref={`/movements?accountId=${card.arsAccountId}`}
          />
        )}
      </Remote>
    </>
  );
}
