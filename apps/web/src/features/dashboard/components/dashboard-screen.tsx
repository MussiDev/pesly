import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { QuickActions } from '@/features/home/components/quick-actions';
import type { Locale } from '@/i18n/routing';
import type { AttentionItem } from '../attention/attention-items';
import type { DashboardView } from '../dashboard-view';
import { BudgetsCard } from './budgets-card';
import { CategoriesCard } from './categories-card';
import { DoTheseFirst } from './do-these-first';
import { FirstSteps } from './first-steps';
import { GroupsCard } from './groups-card';
import { InsightCard } from './insight-card';
import { CardPurchasesNote } from '@/components/card-purchases-note';
import { MonthNotice } from './month-notice';
import { NetWorthCard, type SeriesState } from './net-worth-card';
import { PendingCardNote } from './pending-card-note';
import { UpcomingCard } from './upcoming-card';

export type SlotName =
  | 'firstSteps'
  | 'netWorth'
  | 'kpis'
  | 'quickActions'
  | 'categories'
  | 'attention'
  | 'budgets'
  | 'upcoming'
  | 'groups'
  | 'insight';

/** Each slot reserves the height of its card, so the skeleton and the loaded cards do not move. */
export const SLOT_CLASS: Record<SlotName, string> = {
  firstSteps: 'grid min-w-0 min-h-40',
  netWorth: 'grid min-w-0 min-h-88',
  // Only the month's notes, often none: no height is reserved for them.
  kpis: 'grid min-w-0',
  quickActions: 'grid min-w-0 min-h-24',
  categories: 'grid min-w-0 min-h-56',
  attention: 'grid min-w-0 min-h-40',
  budgets: 'grid min-w-0 min-h-40',
  upcoming: 'grid min-w-0 min-h-40',
  groups: 'grid min-w-0 min-h-32',
  insight: 'grid min-w-0 min-h-20',
};

// On a phone the three blocks stack in this order: the balance, what needs doing now and what is due
// come first; what explains the month comes after. On a wide screen the last block goes under the
// first one, so neither column ends in a void. Recording a movement lives in the bar's add action.
const MAIN_SLOTS: SlotName[] = ['firstSteps', 'netWorth', 'quickActions', 'kpis'];
const SIDE_SLOTS: SlotName[] = ['attention', 'upcoming', 'groups'];
const DETAIL_SLOTS: SlotName[] = ['categories', 'budgets', 'insight'];

/** The header and spacing every dashboard state shares, so no state moves the page around. */
export function DashboardFrame({ children }: { children: ReactNode }) {
  const t = useTranslations('dashboard');

  return (
    <div className="grid min-w-0 gap-6">
      <h1 className="sr-only">{t('title')}</h1>
      {children}
    </div>
  );
}

/**
 * One stack below `desk`, two columns from it. A slot that is absent from `slots` is not rendered;
 * the loaded screen and the skeleton fill the same slots, so both share this one layout.
 */
export function DashboardLayout({ slots }: { slots: Partial<Record<SlotName, ReactNode>> }) {
  const column = (names: SlotName[]) =>
    names.flatMap((name) => {
      const node = slots[name];
      return node === undefined || node === null
        ? []
        : [
            <div key={name} data-dashboard-slot={name} className={SLOT_CLASS[name]}>
              {node}
            </div>,
          ];
    });

  return (
    <div className="grid min-w-0 items-start gap-6 desk:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] desk:grid-rows-[auto_1fr]">
      <div className="grid min-w-0 gap-6">{column(MAIN_SLOTS)}</div>
      <div className="grid min-w-0 gap-6 empty:hidden desk:col-start-2 desk:row-span-2 desk:row-start-1">
        {column(SIDE_SLOTS)}
      </div>
      <div className="grid min-w-0 gap-6 empty:hidden desk:col-start-1">{column(DETAIL_SLOTS)}</div>
    </div>
  );
}

function hasGroupBalance(view: DashboardView): boolean {
  const { owedToYou, youOwe } = view.groups;
  return [owedToYou.ARS, owedToYou.USD, youOwe.ARS, youOwe.USD].some((amount) => amount !== 0n);
}

export interface DashboardScreenProps {
  locale: Locale;
  view: DashboardView;
  series: SeriesState;
  attention: AttentionItem[];
}

export function DashboardScreen({ locale, view, series, attention }: DashboardScreenProps) {
  const showGuide = view.firstSteps.show;
  const slots: Partial<Record<SlotName, ReactNode>> = showGuide
    ? {
        firstSteps: <FirstSteps firstSteps={view.firstSteps} />,
        quickActions: <QuickActions />,
        attention: attention.length > 0 ? <DoTheseFirst locale={locale} items={attention} /> : null,
      }
    : {
        netWorth: (
          <NetWorthCard
            locale={locale}
            currency={view.currency}
            netWorth={view.netWorth}
            available={view.available}
            month={view.month}
            series={series}
          />
        ),
        kpis: (
          <div className="grid min-w-0 content-start gap-3">
            <MonthNotice count={view.month.leftOutCount} />
            <PendingCardNote
              locale={locale}
              currency={view.currency}
              pending={view.month.pendingCard}
            />
            <CardPurchasesNote rule="paid" />
          </div>
        ),
        categories: (
          <CategoriesCard
            locale={locale}
            currency={view.currency}
            categories={view.categories}
            total={view.month.expenses.value}
          />
        ),
        attention: attention.length > 0 ? <DoTheseFirst locale={locale} items={attention} /> : null,
        budgets: <BudgetsCard locale={locale} budgets={view.budgets} />,
        upcoming: <UpcomingCard locale={locale} upcoming={view.upcoming} />,
        // Nothing owed either way says nothing: the card only shows when there is a balance.
        groups: hasGroupBalance(view) ? <GroupsCard locale={locale} groups={view.groups} /> : null,
        insight:
          view.insight === null ? null : <InsightCard locale={locale} insight={view.insight} />,
      };

  return (
    <DashboardFrame>
      <DashboardLayout slots={slots} />
    </DashboardFrame>
  );
}
