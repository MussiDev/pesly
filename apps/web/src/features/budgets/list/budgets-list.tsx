'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { CardPurchasesNote } from '@/components/card-purchases-note';
import { CreateLink } from '@/components/ui/create-link';
import { HeroCard } from '@/components/ui/hero-card';
import { PageHeader } from '@/components/ui/page-header';
import type { BudgetView } from '../helpers/budget-view';
import { BudgetCard } from './budget-card';
import { BudgetsEmptyState } from './budgets-empty-state';

/** The page header with the create action. */
export function BudgetsHeader() {
  const t = useTranslations('budgets.list');
  return (
    <div className="grid gap-3">
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={<CreateLink href="/budgets/new">{t('create')}</CreateLink>}
      />
      <CardPurchasesNote />
    </div>
  );
}

/**
 * How the month is going: the navy card counts budgets instead of adding their money, because two
 * budgets may share a category and a sum would count that spending twice.
 */
export function BudgetsHero({
  budgets,
  header,
}: {
  /** Undefined while they load or when they could not be read. */
  budgets: readonly BudgetView[] | undefined;
  header: ReactNode;
}) {
  const t = useTranslations('budgets.list.hero');
  // The same card with no figures, so the month control keeps the focus while the next month loads.
  if (budgets === undefined || budgets.length === 0) {
    return <HeroCard label={t('label')} header={header} />;
  }
  const over = budgets.filter((budget) => budget.overBudget).length;
  return (
    <HeroCard
      label={t('label')}
      header={header}
      title={t('title')}
      figures={[over === 0 ? t('onTrack') : t('over', { count: over })]}
      rows={[{ label: t('total'), values: [String(budgets.length)] }]}
    />
  );
}

/** The budgets of the month, or the empty state. */
export function BudgetsList({ budgets }: { budgets: readonly BudgetView[] }) {
  if (budgets.length === 0) return <BudgetsEmptyState />;
  return (
    <ul className="grid gap-3">
      {budgets.map((budget) => (
        <BudgetCard key={budget.id} budget={budget} />
      ))}
    </ul>
  );
}
