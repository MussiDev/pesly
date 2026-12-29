'use client';

import type { ListedInstallmentPurchase } from '@pesly/shared';
import { ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Amount } from '@/components/ui/amount';
import { CategoryVisual } from '@/features/categories/components/category-visual';
import { ListRow } from '@/components/ui/list-row';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';

/** A purchase with the name of its category already resolved. */
export interface InstallmentPurchaseItem {
  purchase: ListedInstallmentPurchase;
  categoryName: string | undefined;
  categoryIcon?: string;
  categoryColor?: string;
}

/**
 * A purchase in installments among the movements: read only, and the whole row opens it on its
 * card. It has a day and no time, and says in words that it is one.
 */
export function InstallmentPurchaseRow({
  purchase,
  categoryName,
  categoryIcon,
  categoryColor,
}: InstallmentPurchaseItem) {
  const t = useTranslations('movements.list');
  const tTypes = useTranslations('movements.types');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const category = categoryName ?? t('unknownCategory');
  const title = purchase.note ?? category;

  return (
    <li className="grid text-card-foreground">
      <Link
        href={`/cards/${purchase.cardId}#purchase-${purchase.id}`}
        className="rounded-xl transition-colors outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
      >
        <ListRow
          wrapDescription
          className="py-2.5"
          leading={
            <CategoryVisual icon={categoryIcon ?? ''} color={categoryColor ?? ''} name={category} />
          }
          title={title}
          description={
            <span>
              {purchase.note === null ? null : (
                <>
                  <span>{category}</span>
                  <span aria-hidden="true"> · </span>
                </>
              )}
              <span>{purchase.cardName}</span>
              <span aria-hidden="true"> · </span>
              <span>{t('installments', { count: purchase.installmentCount })}</span>
            </span>
          }
          trailing={
            <span className="flex items-center gap-1">
              <Amount
                value={BigInt(purchase.amount)}
                currency={purchase.currency}
                locale={locale}
                kind="expense"
                directionLabel={tTypes('expense')}
                className="text-small font-bold"
              />
              <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
            </span>
          }
        />
      </Link>
    </li>
  );
}
