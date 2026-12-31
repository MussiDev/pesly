'use client';

import {
  todayInTimeZone,
  type CategoryResponse,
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
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const timeZone = userTimeZone(useTimeZone());
  const [period, setPeriod] = useState<CardPeriod>('thisMonth');

  const loadShared = useCallback(async () => {
    const [bought, categories, archived] = await Promise.all([
      purchases ??
        api
          .listInstallmentPurchases(card.id)
          .then((result) => (result.ok ? result.data.items : null)),
      api.listCategories({ kind: 'expense', archived: false, limit: 100 }),
      api.listCategories({ kind: 'expense', archived: true, limit: 100 }),
    ]);
    if (bought === null || !categories.ok || !archived.ok) return null;
    const known = [...categories.data.items, ...archived.data.items];
    return {
      purchases: bought,
      categories: new Map<string, CategoryResponse>(known.map((item) => [item.id, item])),
    };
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
    const [shared, ...pages] = await Promise.all([
      loadShared(),
      ...cardAccountIds(card).map(({ accountId }) =>
        api.listMovements({ accountId, type: 'expense', limit: RECENT_PURCHASES }),
      ),
    ]);
    if (shared === null) return null;
    const read = pages.flatMap((result) => (result.ok ? [result.data.items] : []));
    if (read.length !== pages.length) return null;
    const [ars = [], usd = []] = read;
    const rows = (items: typeof ars, currency: 'ARS' | 'USD') =>
      items.map((movement) => ({
        id: movement.id,
        title: movement.note,
        categoryId: movement.categoryId,
        day: dayIn(timeZone, movement.occurredAt),
        currency,
        amount: BigInt(movement.amount),
      }));
    return {
      recent: recentPurchases([...rows(ars, 'ARS'), ...rows(usd, 'USD')], shared.purchases),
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
        {({ recent, categories }) => (
          <CardRecentPurchases
            purchases={recent}
            categories={categories}
            allHref={`/movements?accountId=${card.arsAccountId}`}
          />
        )}
      </Remote>
    </>
  );
}
