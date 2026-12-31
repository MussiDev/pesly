'use client';

import { ChartPie } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Panel } from '@/components/ui/panel';
import { CardPurchasesNote } from '@/components/card-purchases-note';
import { buttonVariants } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { formatPeriod } from '@/features/credit-cards/format-dates';
import { Link } from '@/i18n/navigation';
import { BudgetDeleteAction } from '../delete/budget-delete-action';
import type { BudgetView } from '../helpers/budget-view';
import { BudgetProgress } from '../list/budget-progress';
import { UnconvertedNotice } from '../list/unconverted-notice';
import { BudgetFacts } from './budget-facts';
import { BudgetCategories, type CoveredCategoryGroup } from './budget-categories';

interface BudgetDetailViewProps {
  view: BudgetView;
  groups: ReadonlyArray<CoveredCategoryGroup>;
  onDeleted: () => void;
  /** The day by day of the month and its last movements. */
  children?: ReactNode;
}

/** One budget for a month: its figures, covered categories, thresholds and the edit and delete actions. */
export function BudgetDetailView({ view, groups, onDeleted, children }: BudgetDetailViewProps) {
  const t = useTranslations('budgets.detail');
  const tCard = useTranslations('budgets.card');
  const locale = useLocale();
  const thresholds = [...view.markers].sort((a, b) => a.value - b.value);
  return (
    <div className="grid gap-6">
      <PageHeader
        variant="banner"
        icon={<ChartPie />}
        title={view.name}
        description={t('month', { month: formatPeriod(view.month, locale) })}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/budgets/${encodeURIComponent(view.id)}/edit`}
              className={buttonVariants({ variant: 'outline' })}
            >
              {t('edit')}
            </Link>
          </div>
        }
      />
      <div className="grid min-w-0 grid-cols-1 items-start gap-5 desk:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 gap-5">
          <div className="rounded-card bg-card p-4 md:p-5">
            <BudgetProgress view={view} />
          </div>
          {children}
        </div>
        <div className="grid min-w-0 gap-5">
          <BudgetFacts view={view} />
          <UnconvertedNotice
            shares={view.unconvertedShareCount}
            installments={view.unconvertedInstallmentCount}
          />
          <CardPurchasesNote />
          <BudgetCategories groups={groups} />
          <Panel title={t('thresholds')}>
            <ul aria-label={t('thresholds')} className="flex flex-wrap gap-2">
              {thresholds.map((marker) => (
                <li
                  key={marker.value}
                  className="rounded-pill bg-accent px-3 py-1 text-small text-accent-foreground"
                >
                  {tCard('marker', { percent: marker.value / 100 })}
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
      <BudgetDeleteAction budgetId={view.id} onDeleted={onDeleted} />
    </div>
  );
}
