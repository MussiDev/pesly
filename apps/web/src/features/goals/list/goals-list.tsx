'use client';

import { ACCOUNT_CURRENCIES, sumExact } from '@pesly/shared';
import type { GoalTotal } from '@pesly/shared';
import { Target } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { CreateLink } from '@/components/ui/create-link';
import { HeroCard } from '@/components/ui/hero-card';
import { PageHeader } from '@/components/ui/page-header';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import type { GoalView } from '../helpers/goal-view';
import { GoalsTotal } from './goals-total';
import { NextContributions } from './next-contributions';
import { GoalCard } from './goal-card';
import { GoalsEmptyState } from './goals-empty-state';

/** The page header with the create action. */
export function GoalsHeader() {
  const t = useTranslations('goals.list');
  return (
    <PageHeader
      variant="banner"
      icon={<Target />}
      title={t('title')}
      description={t('description')}
      actions={<CreateLink href="/goals/new">{t('create')}</CreateLink>}
    />
  );
}

/**
 * What the goals hold per currency. Goals that follow the same account share its money, so that
 * account counts once.
 */
function GoalsHero({ goals }: { goals: readonly GoalView[] }) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('goals.list.hero');
  const locale = useLocale() === 'en' ? 'en' : 'es';
  const counted = goals.filter(
    (goal, index) =>
      goal.accountId === null ||
      goals.findIndex((other) => other.accountId === goal.accountId) === index,
  );
  const totals = ACCOUNT_CURRENCIES.flatMap((currency) => {
    const saved = counted.filter((goal) => goal.currency === currency);
    return saved.length === 0
      ? []
      : [{ currency, amount: sumExact(saved.map((goal) => goal.progress)) }];
  });
  // A currency with nothing saved yet does not lead over one that has money.
  const figures = [
    ...totals.filter(({ amount }) => amount !== 0n),
    ...totals.filter(({ amount }) => amount === 0n),
  ].map(({ currency, amount }) => formatMoney(amount, currency, locale));
  const reached = goals.filter((goal) => goal.state === 'reached').length;
  return (
    <HeroCard
      tone="plain"
      label={t('label')}
      title={t('saved')}
      figures={figures}
      rows={[{ label: t('reached'), values: [t('reachedOf', { reached, total: goals.length })] }]}
    />
  );
}

/** The header, then the goals or the empty state. */
export function GoalsList({
  goals,
  totals = [],
}: {
  goals: readonly GoalView[];
  totals?: readonly GoalTotal[] | undefined;
}) {
  return (
    <div className="grid gap-6">
      <GoalsHeader />
      {goals.length === 0 ? (
        <GoalsEmptyState />
      ) : (
        <>
          <GoalsHero goals={goals} />
          <ul className="grid gap-3 lg:grid-cols-2">
            {goals.map((goal) => (
              <GoalCard key={goal.id} goal={goal} />
            ))}
          </ul>
          <div className="grid min-w-0 grid-cols-1 items-start gap-5 desk:grid-cols-2">
            {totals.length > 0 ? <GoalsTotal totals={totals} /> : null}
            <NextContributions goals={goals} />
          </div>
        </>
      )}
    </div>
  );
}
