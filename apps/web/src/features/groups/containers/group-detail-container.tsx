'use client';

import { rateTypeSchema, type GroupDetailResponse } from '@pesly/shared';
import { History, Percent, Tags, Users } from 'lucide-react';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { FoldSection } from '@/components/ui/fold-section';
import { PillTabs } from '@/components/ui/pill-tabs';
import { Link, useRouter } from '@/i18n/navigation';
import { useApiClient } from '@/lib/api-client-provider';
import type { ApiFailure, ApiResult } from '@/lib/api-client';
import { GroupAdminActions } from '../components/group-admin-actions';
import { OwnBalanceSummary, type OwnBalanceLine } from '../components/own-balance-summary';
import { GroupRecentExpenses } from '../components/group-recent-expenses';
import { GroupLinks } from '../components/group-links';
import { GroupMembers } from '../components/group-members';
import { GroupSuggestedPaymentsSection } from '../components/group-suggested-payments-section';
import { GroupsLoadStateView, type GroupsLoadState } from '../components/groups-load-state';
import { LeaveGroupPanel } from '../components/leave-group-panel';
import { buildRecentExpenseItems } from '../detail/recent-expense-items';
import { currentMonth } from '../category-views/months';
import { GroupMonthSpending } from '../components/group-month-spending';
import { GroupMonthCard } from '../components/group-month-card';
import { buildGroupMonthView } from '../detail/group-month-view';
import { useGroupBalances } from '../detail/use-group-balances';
import { useGroupMonth } from '../detail/use-group-month';
import {
  RECENT_EXPENSES_LIMIT,
  useRecentExpenses,
  type FatalCode,
} from '../detail/use-recent-expenses';
import {
  SettlementFormContainer,
  type SettlementPrefill,
} from '../settlement-form/settlement-form-container';
import { ReceivedPaymentsPromptContainer } from '../received-payment/received-payments-prompt-container';
import { useUnplacedPayments } from '../received-payment/use-unplaced-payments';
import { buildBalanceView } from '../settlements/balance-view';
import { GroupGhostContainer } from './group-ghost-container';
import { GroupInviteContainer } from './group-invite-container';
import { cn } from '@/lib/utils';
import { useMoneyFormatter } from '@/lib/hidden-amounts';

const GROUP_TABS = ['expenses', 'month', 'group'] as const;
type GroupTab = (typeof GROUP_TABS)[number];

type ScreenState =
  GroupsLoadState | { kind: 'not-found' } | { kind: 'ready'; group: GroupDetailResponse };

/** What a panel mounted into the detail page (Block 4) needs from it. */
export interface GroupPanelsContext {
  group: GroupDetailResponse;
  isAdmin: boolean;
  /** Loads the group again, quietly, e.g. after a ghost member was added. */
  reload: () => void;
}

interface GroupDetailContainerProps {
  groupId: string;
  /**
   * Mount point for the invitation and ghost-member panels: rendered inside the
   * `data-slot="group-panels"` region of the page.
   */
  panels?: (context: GroupPanelsContext) => ReactNode;
}

/** One group: members, admin actions, links and leaving. Online only: nothing is kept offline. */
export function GroupDetailContainer({ groupId, panels }: GroupDetailContainerProps) {
  const formatMoney = useMoneyFormatter();
  const api = useApiClient();
  const router = useRouter();
  const t = useTranslations('groups.detail');
  const tRate = useTranslations('profile.rateTypes');
  const [state, setState] = useState<ScreenState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [memberIssue, setMemberIssue] = useState<{
    memberId: string;
    failure: ApiFailure;
  }>();
  const [rateIssue, setRateIssue] = useState<ApiFailure>();
  const [rateSaved, setRateSaved] = useState(false);
  const [leaveIssue, setLeaveIssue] = useState<ApiFailure>();
  /** A 404 from a secondary call: sticky, so a later answer of the group call cannot undo it. */
  const [gone, setGone] = useState(false);
  const [form, setForm] = useState<{ key: number; initial: SettlementPrefill } | null>(null);
  // In the address, so coming back from a screen of the group lands on the tab it was opened from.
  const requestedTab = useSearchParams().get('tab');
  const [tab, setTab] = useState<GroupTab>(
    () => GROUP_TABS.find((value) => value === requestedTab) ?? 'expenses',
  );
  const tExpenses = useTranslations('groups.expenses');
  const language = useLocale() === 'en' ? 'en' : 'es';
  const timeZone = useTimeZone() ?? 'UTC';

  // A 401 or 404 on a secondary call is decided here, like on the group call (AC-12).
  const onFatal = (code: FatalCode) => {
    if (code === 'UNAUTHENTICATED') router.replace('/sign-in');
    else setGone(true);
  };
  const balances = useGroupBalances(groupId, onFatal);
  const recent = useRecentExpenses(groupId, onFatal);
  const unplaced = useUnplacedPayments(groupId);
  const thisMonth = currentMonth(new Date(), timeZone);
  const [month, setMonth] = useState(thisMonth);
  const monthData = useGroupMonth(groupId, month, timeZone, onFatal);

  const balanceViews = useMemo(
    () =>
      state.kind === 'ready' && balances.state.kind === 'ready'
        ? buildBalanceView(balances.state.balances, state.group, state.group.selfMemberId)
        : [],
    [state, balances.state],
  );
  /** Undefined while loading, null when the balances could not be loaded (secondary information). */
  const ownBalance: OwnBalanceLine[] | null | undefined =
    balances.state.kind === 'ready'
      ? balanceViews.map((view) => ({
          currency: view.currency,
          balance: view.rows.find((row) => row.isSelf)?.balance ?? 0n,
        }))
      : balances.state.kind === 'failed'
        ? null
        : undefined;
  const monthView = useMemo(
    () =>
      state.kind === 'ready' && monthData.state.kind === 'ready'
        ? buildGroupMonthView(
            monthData.state.summary,
            monthData.state.settlements,
            monthData.state.settlementsPartial,
            state.group,
            {
              language,
              uncategorizedLabel: tExpenses('uncategorized'),
              unnamedLabel: tExpenses('unnamedMember'),
            },
          )
        : undefined,
    [state, monthData.state, language, tExpenses],
  );
  const recentItems = useMemo(
    () =>
      recent.state.kind === 'ready'
        ? buildRecentExpenseItems(
            // The API honours the limit; the cap keeps the section at 5 even if it did not.
            recent.state.expenses.slice(0, RECENT_EXPENSES_LIMIT),
            recent.state.options,
            {
              formatMoney,
              language,
              timeZone,
              uncategorizedLabel: tExpenses('uncategorized'),
              unnamedLabel: tExpenses('unnamedMember'),
            },
          )
        : [],
    [recent.state, formatMoney, language, timeZone, tExpenses],
  );

  useEffect(() => {
    let active = true;
    void api.getGroup(groupId).then((result) => {
      if (!active) return;
      if (result.ok) setState({ kind: 'ready', group: result.data });
      else if (result.code === 'UNAUTHENTICATED') router.replace('/sign-in');
      else if (result.code === 'NOT_FOUND') setState({ kind: 'not-found' });
      else setState({ kind: 'failed', error: result.messageKey });
    });
    return () => {
      active = false;
    };
  }, [api, groupId, router, attempt]);

  if (gone || state.kind === 'not-found') {
    return (
      <EmptyState
        icon={<Users aria-hidden="true" />}
        title={t('notFound.title')}
        description={t('notFound.description')}
        action={
          <Link href="/groups" className={buttonVariants()}>
            {t('notFound.back')}
          </Link>
        }
      />
    );
  }

  if (state.kind !== 'ready') {
    return (
      <GroupsLoadStateView
        state={state}
        onRetry={() => {
          setState({ kind: 'loading' });
          setAttempt((current) => current + 1);
        }}
      />
    );
  }

  const { group } = state;
  const isAdmin = group.role === 'admin';

  function changeTab(next: GroupTab) {
    setTab(next);
    const query = next === 'expenses' ? '' : `?tab=${next}`;
    window.history.replaceState(null, '', `${window.location.pathname}${query}`);
  }

  /** Runs one action; a 401 that could not be refreshed goes to sign-in. */
  async function run<T>(
    action: () => Promise<ApiResult<T>>,
    onResult: (result: ApiResult<T>) => void,
  ) {
    setBusy(true);
    const result = await action();
    setBusy(false);
    if (!result.ok && result.code === 'UNAUTHENTICATED') router.replace('/sign-in');
    else onResult(result);
  }

  async function reload() {
    const result = await api.getGroup(groupId);
    if (result.ok) setState({ kind: 'ready', group: result.data });
  }

  function promote(memberId: string) {
    setMemberIssue(undefined);
    void run(
      () => api.promoteMember(groupId, memberId),
      (result) => {
        if (!result.ok) {
          setMemberIssue({ memberId, failure: result });
          return;
        }
        const promoted = result.data;
        setState({
          kind: 'ready',
          group: {
            ...group,
            members: group.members.map((member) => (member.id === memberId ? promoted : member)),
          },
        });
      },
    );
  }

  function remove(memberId: string) {
    setMemberIssue(undefined);
    void run(
      () => api.removeMember(groupId, memberId),
      (result) => {
        if (result.ok) void reload();
        else setMemberIssue({ memberId, failure: result });
      },
    );
  }

  function changeRateType(value: string) {
    const rateType = rateTypeSchema.safeParse(value);
    if (!rateType.success) return;
    setRateIssue(undefined);
    setRateSaved(false);
    void run(
      () => api.updateGroupRateType(groupId, { defaultRateType: rateType.data }),
      (result) => {
        if (!result.ok) {
          setRateIssue(result);
          return;
        }
        setRateSaved(true);
        setState({
          kind: 'ready',
          group: { ...group, defaultRateType: result.data.defaultRateType },
        });
      },
    );
  }

  function leave() {
    setLeaveIssue(undefined);
    void run(
      () => api.leaveGroup(groupId),
      (result) => {
        if (result.ok) router.push('/groups');
        else setLeaveIssue(result);
      },
    );
  }

  const monthSpending = monthView !== undefined && monthView.currencies.length > 0;
  const base = `/groups/${encodeURIComponent(group.id)}`;
  const names = group.members.map((member) =>
    member.id === group.selfMemberId ? t('you') : (member.displayName ?? t('unnamed')),
  );

  return (
    <div className="grid grid-cols-1 gap-6">
      <OwnBalanceSummary groupId={group.id} name={group.name} members={names} lines={ownBalance} />
      <div
        className={cn(
          'grid min-w-0 grid-cols-1 items-start gap-5',
          monthSpending && 'desk:grid-cols-[minmax(0,1fr)_22rem]',
        )}
      >
        <div className="grid min-w-0 grid-cols-1 gap-6">
          <ReceivedPaymentsPromptContainer group={group} unplaced={unplaced} />
          <GroupSuggestedPaymentsSection
            status={balances.state.kind}
            views={balanceViews}
            onRetry={() => void balances.retry()}
            onRecord={(currency, payment) => {
              setForm((current) => ({
                key: (current?.key ?? 0) + 1,
                initial: {
                  fromMemberId: payment.fromMemberId,
                  toMemberId: payment.toMemberId,
                  amount: payment.amount,
                  currency,
                },
              }));
            }}
          />
          {form === null ? null : (
            <SettlementFormContainer
              key={form.key}
              groupId={group.id}
              selfMemberId={group.selfMemberId}
              members={group.members}
              initial={form.initial}
              onRecorded={() => {
                setForm(null);
                void balances.reload();
              }}
              onCancel={() => {
                setForm(null);
              }}
            />
          )}
          <PillTabs
            label={t('tabs.label')}
            options={GROUP_TABS.map((value) => ({ value, label: t(`tabs.${value}`) }))}
            value={tab}
            onChange={changeTab}
            className="w-full [&>button]:flex-1"
          />
          {/* Every panel stays mounted: a form half filled in one survives a look at another. */}
          <div data-tab="expenses" hidden={tab !== 'expenses'}>
            <GroupRecentExpenses
              groupId={group.id}
              status={recent.state.kind}
              items={recentItems}
              onRetry={recent.retry}
            />
          </div>
          <div data-tab="month" hidden={tab !== 'month'}>
            <GroupMonthCard
              groupId={group.id}
              month={month}
              currentMonth={thisMonth}
              onMonthChange={setMonth}
              status={monthData.state.kind}
              view={monthView}
              onRetry={monthData.retry}
            />
          </div>
          <div data-tab="group" hidden={tab !== 'group'}>
            <div className="grid grid-cols-1 gap-6">
              <GroupMembers
                members={group.members}
                selfMemberId={group.selfMemberId}
                formerMembers={group.formerMembers}
                canAdmin={isAdmin}
                busy={busy}
                issue={memberIssue}
                onPromote={promote}
                onRemove={remove}
              />
              <GroupLinks
                items={[
                  { href: `${base}/activity`, label: t('activityLink'), icon: History },
                  { href: `${base}/categories`, label: t('categoriesLink'), icon: Tags },
                  { href: `${base}/default-split`, label: t('defaultSplitLink'), icon: Percent },
                ]}
              />
              <FoldSection title={t('addPeople.title')} hint={t('addPeople.hint')}>
                <div
                  data-slot="group-panels"
                  className="grid divide-y divide-border/70 empty:hidden"
                >
                  <GroupInviteContainer groupId={group.id} />
                  <GroupGhostContainer
                    groupId={group.id}
                    members={group.members}
                    reload={() => void reload()}
                  />
                  {panels?.({ group, isAdmin, reload: () => void reload() })}
                </div>
              </FoldSection>
              <FoldSection title={t('settings.title')} hint={t('settings.hint')}>
                {isAdmin ? (
                  <GroupAdminActions
                    defaultRateType={group.defaultRateType}
                    pending={busy}
                    saved={rateSaved}
                    issue={rateIssue}
                    onChangeRateType={changeRateType}
                  />
                ) : (
                  <p className="px-4 text-small text-muted-foreground">
                    {t('defaultRate', { rateType: tRate(group.defaultRateType) })}
                  </p>
                )}
                <LeaveGroupPanel pending={busy} issue={leaveIssue} onLeave={leave} />
              </FoldSection>
            </div>
          </div>
        </div>
        {monthSpending ? (
          <GroupMonthSpending
            groupId={group.id}
            month={month}
            currencies={monthView.currencies}
            balance={ownBalance ?? undefined}
          />
        ) : null}
      </div>
    </div>
  );
}
