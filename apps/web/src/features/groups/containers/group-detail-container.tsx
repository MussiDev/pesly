'use client';

import { rateTypeSchema, type GroupDetailResponse } from '@pesly/shared';
import { ChevronDown, Users } from 'lucide-react';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Link, useRouter } from '@/i18n/navigation';
import { useApiClient } from '@/lib/api-client-provider';
import type { ApiFailure, ApiResult } from '@/lib/api-client';
import { GroupAdminActions } from '../components/group-admin-actions';
import { OwnBalanceSummary, type OwnBalanceLine } from '../components/own-balance-summary';
import { GroupRecentExpenses } from '../components/group-recent-expenses';
import { GroupShortcuts } from '../components/group-shortcuts';
import { GroupMembers } from '../components/group-members';
import { GroupSuggestedPaymentsSection } from '../components/group-suggested-payments-section';
import { GroupsLoadStateView, type GroupsLoadState } from '../components/groups-load-state';
import { LeaveGroupPanel } from '../components/leave-group-panel';
import { buildRecentExpenseItems } from '../detail/recent-expense-items';
import { currentMonth } from '../category-views/months';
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
import { buildBalanceView } from '../settlements/balance-view';
import { GroupGhostContainer } from './group-ghost-container';
import { GroupInviteContainer } from './group-invite-container';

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
    selfRemoval?: boolean;
  }>();
  const [rateIssue, setRateIssue] = useState<ApiFailure>();
  const [rateSaved, setRateSaved] = useState(false);
  const [leaveIssue, setLeaveIssue] = useState<ApiFailure>();
  /** A 404 from a secondary call: sticky, so a later answer of the group call cannot undo it. */
  const [gone, setGone] = useState(false);
  const [form, setForm] = useState<{ key: number; initial: SettlementPrefill } | null>(null);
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
              language,
              timeZone,
              uncategorizedLabel: tExpenses('uncategorized'),
              unnamedLabel: tExpenses('unnamedMember'),
            },
          )
        : [],
    [recent.state, language, timeZone, tExpenses],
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
        else {
          // The caller's own member id is not in the response, so the API's refusal (CannotRemoveSelf
          // on params.memberId) is the only signal that the admin pressed Remove on their own row.
          setMemberIssue({
            memberId,
            failure: result,
            selfRemoval: result.code === 'VALIDATION_FAILED',
          });
        }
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

  return (
    <div className="grid gap-6">
      <PageHeader
        title={group.name}
        description={t('defaultRate', { rateType: tRate(group.defaultRateType) })}
      />
      <OwnBalanceSummary groupId={group.id} lines={ownBalance} />
      <GroupMonthCard
        groupId={group.id}
        month={month}
        currentMonth={thisMonth}
        onMonthChange={setMonth}
        status={monthData.state.kind}
        view={monthView}
        onRetry={monthData.retry}
      />
      <GroupShortcuts groupId={group.id} />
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
      <GroupRecentExpenses
        groupId={group.id}
        status={recent.state.kind}
        items={recentItems}
        onRetry={recent.retry}
      />
      {/* Who is in the group and how it is run: kept out of the way of the day-to-day figures. */}
      <details className="group/manage rounded-card bg-card">
        <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-4 py-3">
          <span className="grid gap-0.5">
            <span className="text-body font-semibold">{t('manageTitle')}</span>
            <span className="text-caption text-muted-foreground">
              {t('manageHint', { count: group.members.length })}
            </span>
          </span>
          <ChevronDown
            aria-hidden
            className="size-5 shrink-0 text-muted-foreground transition-transform group-open/manage:rotate-180 motion-reduce:transition-none"
          />
        </summary>
        <div className="grid gap-6 px-4 pb-4">
          <GroupMembers
            members={group.members}
            formerMembers={group.formerMembers}
            canAdmin={isAdmin}
            busy={busy}
            issue={memberIssue}
            onPromote={promote}
            onRemove={remove}
          />
          <div data-slot="group-panels" className="grid gap-6 empty:hidden">
            <GroupInviteContainer groupId={group.id} />
            <GroupGhostContainer
              groupId={group.id}
              members={group.members}
              reload={() => void reload()}
            />
            {panels?.({ group, isAdmin, reload: () => void reload() })}
          </div>
          {isAdmin ? (
            <GroupAdminActions
              defaultRateType={group.defaultRateType}
              pending={busy}
              saved={rateSaved}
              issue={rateIssue}
              onChangeRateType={changeRateType}
            />
          ) : null}
          <LeaveGroupPanel pending={busy} issue={leaveIssue} onLeave={leave} />
        </div>
      </details>
    </div>
  );
}
