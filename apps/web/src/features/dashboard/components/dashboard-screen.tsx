import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { QuickActions } from '@/features/home/components/quick-actions';
import type { Locale } from '@/i18n/routing';
import type { QueueItem } from '../attention/attention-items';
import type { DashboardView } from '../dashboard-view';
import { BudgetsCard } from './budgets-card';
import { FirstSteps } from './first-steps';
import { GroupsCard } from './groups-card';
import { HomeHero } from './home-hero';
import { InsightCard } from './insight-card';
import { SpendingCard } from './spending-card';
import { ToPayCard } from './to-pay-card';

export type SlotName =
  | 'goal'
  | 'flow'
  | 'recent'
  | 'exchange'
  | 'firstSteps'
  | 'hero'
  | 'quickActions'
  | 'toPay'
  | 'spending'
  | 'budgets'
  | 'groups'
  | 'insight';

/** Each slot reserves the height of its card, so the skeleton and the loaded cards do not move. */
export const SLOT_CLASS: Record<SlotName, string> = {
  firstSteps: 'grid min-w-0 min-h-40 md:col-span-full',
  hero: 'grid min-w-0 min-h-64 md:col-span-full xl:col-span-8',
  quickActions: 'grid min-w-0 min-h-24 md:col-span-full',
  goal: 'grid min-w-0 xl:col-span-4',
  toPay: 'grid min-w-0 min-h-40 xl:col-span-5',
  flow: 'grid min-w-0 md:col-span-full xl:col-span-7',
  recent: 'grid min-w-0 xl:col-span-4',
  spending: 'grid min-w-0 min-h-56 xl:col-span-4',
  exchange: 'grid min-w-0 xl:col-span-4',
  // These only show when there is something to say, so the skeleton does not announce them.
  budgets: 'grid min-w-0 xl:col-span-6',
  groups: 'grid min-w-0 xl:col-span-6',
  insight: 'grid min-w-0 md:col-span-full',
};

// On a phone the three blocks stack in this order: the balance and what is due come first; what
// explains the month comes after. On a wide screen the last block goes under the first one, so
// neither column ends in a void.
const MAIN_SLOTS: SlotName[] = ['firstSteps', 'hero', 'quickActions', 'goal'];
const SIDE_SLOTS: SlotName[] = ['toPay', 'flow'];
const DETAIL_SLOTS: SlotName[] = ['recent', 'spending', 'exchange', 'budgets', 'groups', 'insight'];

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
 * One stack on a phone, two columns from `md` and a twelve-column grid from `xl`. A slot that is absent from `slots` is not rendered;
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
    <div className="grid min-w-0 grid-flow-dense gap-4 md:grid-cols-2 xl:grid-cols-12">
      {column(MAIN_SLOTS)}
      {column(SIDE_SLOTS)}
      {column(DETAIL_SLOTS)}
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
  /** The changes of this device that need the person. */
  queue: QueueItem[];
  additions?: Partial<Record<SlotName, ReactNode>>;
  groupNames?: ReactNode;
}

export function DashboardScreen({
  locale,
  view,
  queue,
  additions,
  groupNames,
}: DashboardScreenProps) {
  const toPay = (
    <ToPayCard
      locale={locale}
      currency={view.currency}
      today={view.today}
      dueSoon={view.dueSoon}
      items={view.toPay}
      queue={queue}
    />
  );
  const slots: Partial<Record<SlotName, ReactNode>> = view.firstSteps.show
    ? {
        firstSteps: <FirstSteps firstSteps={view.firstSteps} />,
        quickActions: <QuickActions />,
        toPay: view.toPay.length > 0 || queue.length > 0 ? toPay : null,
      }
    : {
        ...additions,
        hero: <HomeHero locale={locale} view={view} />,
        toPay,
        spending: (
          <SpendingCard
            locale={locale}
            currency={view.currency}
            month={view.month}
            categories={view.categories}
          />
        ),
        // A budget or a debt that does not exist says nothing: those cards wait until there is one.
        budgets:
          view.budgets.length > 0 ? <BudgetsCard locale={locale} budgets={view.budgets} /> : null,
        groups: hasGroupBalance(view) ? (
          <GroupsCard locale={locale} groups={view.groups} names={groupNames} />
        ) : null,
        // The month's card already says each share: the sentence is for how it compares.
        insight:
          view.insight === null || view.insight.change === null ? null : (
            <InsightCard locale={locale} insight={view.insight} />
          ),
      };

  return (
    <DashboardFrame>
      <DashboardLayout slots={slots} />
    </DashboardFrame>
  );
}
