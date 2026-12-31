'use client';

import type { CategoryResponse } from '@pesly/shared';
import { useLocale, useTranslations } from 'next-intl';
import { DataTable } from '@/components/ui/data-table';
import { Panel, PanelLink } from '@/components/ui/panel';
import { categoryLabel } from '@/features/categories/category-display';
import { MovementAvatar } from '@/features/movements/components/movement-avatar';
import type { Locale } from '@/i18n/routing';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import type { CardPurchase } from '../card-spending';
import { formatShortDate } from '../format-dates';

/** The last things bought with the card, with the way to all of them. */
export function CardRecentPurchases({
  purchases,
  categories,
  allHref,
}: {
  purchases: readonly CardPurchase[];
  categories: ReadonlyMap<string, CategoryResponse>;
  allHref: string;
}) {
  const t = useTranslations('creditCards.recent');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const formatMoney = useMoneyFormatter();
  const categoryOf = (purchase: CardPurchase) =>
    purchase.categoryId === null ? undefined : categories.get(purchase.categoryId);
  const nameOf = (purchase: CardPurchase) => {
    const category = categoryOf(purchase);
    return category === undefined ? undefined : categoryLabel(category, locale);
  };
  return (
    <Panel title={t('title')} actions={<PanelLink href={allHref}>{t('all')}</PanelLink>}>
      {purchases.length === 0 ? (
        <p className="text-small text-muted-foreground">{t('empty')}</p>
      ) : (
        <DataTable
          label={t('title')}
          rows={purchases}
          rowKey={(purchase) => purchase.id}
          columns={[
            {
              key: 'purchase',
              header: t('purchase'),
              phone: 'title',
              cell: (purchase) => (
                <span className="flex min-w-0 items-center gap-3">
                  <MovementAvatar
                    type="expense"
                    note={purchase.title}
                    categoryName={nameOf(purchase)}
                    categoryIcon={categoryOf(purchase)?.icon}
                    categoryColor={categoryOf(purchase)?.color}
                  />
                  <span className="grid min-w-0">
                    <span className="wrap-anywhere">
                      {purchase.title ?? nameOf(purchase) ?? t('untitled')}
                    </span>
                    {purchase.installments === null ? null : (
                      <span className="text-caption text-muted-foreground">
                        {t('installments', { count: purchase.installments })}
                      </span>
                    )}
                  </span>
                </span>
              ),
            },
            {
              key: 'day',
              header: t('date'),
              cell: (purchase) => formatShortDate(purchase.day, locale),
            },
            {
              key: 'amount',
              header: t('amount'),
              align: 'end',
              phone: 'value',
              cell: (purchase) => formatMoney(purchase.amount, purchase.currency, locale),
            },
          ]}
        />
      )}
    </Panel>
  );
}
