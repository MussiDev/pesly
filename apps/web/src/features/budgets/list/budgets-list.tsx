'use client';

import { sumExact } from '@pesly/shared';
import { FactList } from '@/components/ui/stat-tile';
import { DonutCentre, DonutChart } from '@/components/ui/donut-chart';
import { Panel } from '@/components/ui/panel';
import { formatRingPercent, ringShares } from '@/lib/ring-shares';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { ChartPie, CircleCheck, Layers, TrendingUp, TriangleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { CardPurchasesNote } from '@/components/card-purchases-note';
import { CreateLink } from '@/components/ui/create-link';
import { HeroCard } from '@/components/ui/hero-card';
import { PageHeader } from '@/components/ui/page-header';
import { budgetStanding, type BudgetView } from '../helpers/budget-view';
import { BudgetCard } from './budget-card';
import { BudgetsEmptyState } from './budgets-empty-state';

/** The page header with the create action. */
export function BudgetsHeader() {
  const t = useTranslations('budgets.list');
  return (
    <div className="grid gap-3">
      <PageHeader
        variant="banner"
        icon={<ChartPie />}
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
    return <HeroCard tone="plain" label={t('label')} header={header} />;
  }
  const over = budgets.filter((budget) => budget.overBudget).length;
  return (
    <HeroCard
      tone="plain"
      label={t('label')}
      header={header}
      title={t('title')}
      figures={[over === 0 ? t('onTrack') : t('over', { count: over })]}
      rows={[{ label: t('total'), values: [String(budgets.length)] }]}
    />
  );
}

/** How many budgets are within their limit, near it and over it. */
function BudgetsSummary({ budgets }: { budgets: readonly BudgetView[] }) {
  const t = useTranslations('budgets.list.summary');
  const count = (standing: 'within' | 'near' | 'over') =>
    String(budgets.filter((budget) => budgetStanding(budget) === standing).length);
  return (
    <Panel title={t('title')}>
      <FactList
        facts={[
          { icon: <Layers />, label: t('all'), value: String(budgets.length) },
          { icon: <CircleCheck />, label: t('within'), value: count('within') },
          { icon: <TrendingUp />, label: t('near'), value: count('near') },
          { icon: <TriangleAlert />, label: t('over'), value: count('over') },
        ]}
      />
    </Panel>
  );
}

/** The budgets of the month, or the empty state. */
export function BudgetsList({ budgets }: { budgets: readonly BudgetView[] }) {
  const t = useTranslations('fynix');
  const locale = useLocale();
  const money = useMoneyFormatter();
  if (budgets.length === 0) return <BudgetsEmptyState />;
  return (
    <>
      <ul className="grid gap-3 lg:grid-cols-2">
        {budgets.map((budget) => (
          <BudgetCard key={budget.id} budget={budget} />
        ))}
      </ul>
      <div className="grid min-w-0 grid-cols-1 items-start gap-5 desk:grid-cols-2">
        <BudgetsSummary budgets={budgets} />
        {(['ARS', 'USD'] as const).map((c) => {
          const rows = budgets.filter((b) => b.currency === c && b.spent > 0n);
          return rows.length > 1 ? (
            <Panel key={c} title={`${t('budgetSplit')} · ${c}`} description={t('budgetHint')}>
              <DonutChart
                label={t('budgetSplit')}
                segments={ringShares(
                  rows.map((b) => ({
                    key: b.id,
                    label: b.name,
                    amount: b.spent,
                    href: `/budgets/${b.id}`,
                  })),
                  t('other'),
                ).map((part) => ({ ...part, amount: money(part.amount, c, locale) }))}
                formatPercent={(share) => formatRingPercent(share, locale)}
                size="lg"
                centre={
                  <DonutCentre
                    label={t('total')}
                    value={money(sumExact(rows.map((b) => b.spent)), c, locale)}
                  />
                }
              />
            </Panel>
          ) : null;
        })}
      </div>
    </>
  );
}
