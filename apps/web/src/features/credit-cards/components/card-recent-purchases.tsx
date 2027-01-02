'use client';

import { useTranslations } from 'next-intl';
import { Panel, PanelLink } from '@/components/ui/panel';
import type { CardPurchase } from '../card-spending';
import { CardExpenseList, type CardExpenseListProps } from './card-expense-list';

/** The last things bought with the card, with the way to all of them. */
export function CardRecentPurchases({
  purchases,
  allHref,
  ...list
}: {
  purchases: readonly CardPurchase[];
  allHref: string;
} & Omit<CardExpenseListProps, 'label' | 'expenses'>) {
  const t = useTranslations('creditCards.recent');
  return (
    <Panel title={t('title')} actions={<PanelLink href={allHref}>{t('all')}</PanelLink>}>
      {purchases.length === 0 ? (
        <p className="text-small text-muted-foreground">{t('empty')}</p>
      ) : (
        <CardExpenseList label={t('title')} expenses={purchases} {...list} />
      )}
    </Panel>
  );
}
