'use client';

import type { GroupDetailResponse, SettlementPairTotal, SettlementResponse } from '@pesly/shared';
import { Users } from 'lucide-react';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Link, useRouter } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import type { ApiClient } from '@/lib/api-client';
import { useApiClient } from '@/lib/api-client-provider';
import { formatDateTime } from '@/lib/format-amount';
import { readSessionPointer } from '@/lib/local-store/session-pointer';
import { onSyncFinished } from '@/lib/sync/sync-events';
import { GroupsLoadStateView, type GroupsLoadState } from '../components/groups-load-state';
import { ALL_MONTHS, MonthPicker } from '../category-views/components/month-picker';
import { formatMonth } from '../category-views/format';
import { currentMonth, monthBounds, offeredMonths } from '../category-views/months';
import { canEditRecord, isConsolidatedSettlement, selfRole } from '../edit/permissions';
import { applyQueuedValues } from '../edit/queued-values';
import { useGroupChanges } from '../edit/use-group-changes';
import { dismissPayment, readDismissedPayments } from '../received-payment/dismissed-payments';
import { PaymentAccountContainer } from '../received-payment/payment-account-container';
import { askedSince } from '../received-payment/use-unplaced-payments';
import { useOwnAccounts } from '../received-payment/use-own-accounts';
import { overlayGroupRecords } from '../sync-overlay';
import type { SettlementRowData } from './settlement-row';
import { SettlementsEmptyState } from './settlements-empty-state';
import { SettlementsList } from './settlements-list';
import { SettlementsTotals, type SettlementTotalView } from './settlements-totals';
import { useMoneyFormatter } from '@/lib/hidden-amounts';

const PAGE_SIZE = 50;

type ScreenState =
  | GroupsLoadState
  | { kind: 'not-found' }
  | {
      kind: 'ready';
      group: GroupDetailResponse;
      items: SettlementResponse[];
      nextCursor: string | null;
      totals: SettlementPairTotal[];
      loadingMore: boolean;
      moreFailed: boolean;
      /** The month (or `ALL_MONTHS`) these items and totals belong to. */
      period: string;
      /** `false` when the API predates the period filter: only the whole history can be read. */
      filterable: boolean;
    };

/**
 * The first page of a period. An API that does not know `from` and `to` refuses them (the web app
 * is published on its own), so the whole history is read instead and said to be so.
 */
async function firstPage(api: ApiClient, groupId: string, period: string, timeZone: string) {
  if (period !== ALL_MONTHS) {
    const page = await api.listSettlements(groupId, {
      limit: PAGE_SIZE,
      ...monthBounds(period, timeZone),
    });
    if (page.ok || page.code !== 'VALIDATION_FAILED') return { page, filterable: true };
  }
  const page = await api.listSettlements(groupId, { limit: PAGE_SIZE });
  // Refused with a month and answered without it: this API has no period filter.
  return { page, filterable: period === ALL_MONTHS };
}

/** Appends a page, dropping any settlement whose id is already shown (D10). */
function appendPage(shown: SettlementResponse[], page: SettlementResponse[]): SettlementResponse[] {
  const seen = new Set(shown.map((item) => item.id));
  const fresh: SettlementResponse[] = [];
  for (const item of page) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    fresh.push(item);
  }
  return [...shown, ...fresh];
}

/**
 * The settlements of one group. The page makes two requests (NFR-02): the group, for the names,
 * and the first page; "load more" follows the cursor of the previous answer. Only when a received
 * payment entered an account are the accounts asked for, to name it.
 */
export function SettlementsHistoryContainer({ groupId }: { groupId: string }) {
  const formatMoney = useMoneyFormatter();
  const api = useApiClient();
  const router = useRouter();
  const t = useTranslations('groups.settlements');
  const tDetail = useTranslations('groups.detail');
  const tEdit = useTranslations('groups.edit.common');
  const locale = useLocale();
  const language: Locale = locale === 'en' ? 'en' : 'es';
  const timeZone = useTimeZone() ?? 'UTC';
  const [state, setState] = useState<ScreenState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const changes = useGroupChanges(groupId);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionFailed, setActionFailed] = useState(false);
  const reloadGeneration = useRef(0);
  const [now] = useState(() => new Date());
  const months = useMemo(() => offeredMonths(now, timeZone), [now, timeZone]);
  // A payment opened from the movements brings its month.
  const asked = useSearchParams().get('month');
  const [period, setPeriod] = useState(
    () => months.find((month) => month === asked) ?? currentMonth(now, timeZone),
  );
  const accounts = useOwnAccounts();
  const loadAccounts = accounts.load;
  const [dismissed, setDismissed] = useState(() =>
    readDismissedPayments(readSessionPointer()?.userId),
  );
  const named =
    state.kind === 'ready' &&
    state.items.some((item) => typeof item.receiverAccountId === 'string');
  useEffect(() => {
    if (named) loadAccounts();
  }, [named, loadAccounts]);
  const periodRef = useRef(period);
  periodRef.current = period;

  useEffect(() => {
    let active = true;
    void Promise.all([api.getGroup(groupId), firstPage(api, groupId, period, timeZone)]).then(
      ([group, result]) => {
        if (!active) return;
        const { page } = result;
        if (
          (!group.ok && group.code === 'UNAUTHENTICATED') ||
          (!page.ok && page.code === 'UNAUTHENTICATED')
        ) {
          router.replace('/sign-in');
        } else if (!group.ok) {
          setState(
            group.code === 'NOT_FOUND'
              ? { kind: 'not-found' }
              : { kind: 'failed', error: group.messageKey },
          );
        } else if (!page.ok) {
          setState(
            page.code === 'NOT_FOUND'
              ? { kind: 'not-found' }
              : { kind: 'failed', error: page.messageKey },
          );
        } else {
          setState({
            kind: 'ready',
            group: group.data,
            items: appendPage([], page.data.items),
            nextCursor: page.data.nextCursor,
            totals: page.data.totals,
            loadingMore: false,
            moreFailed: false,
            period,
            filterable: result.filterable,
          });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [api, groupId, router, attempt, period, timeZone]);

  useEffect(
    () =>
      // An applied change shows the server's values: the first page is read again (D13).
      onSyncFinished(() => {
        const generation = ++reloadGeneration.current;
        const shown = periodRef.current;
        void firstPage(api, groupId, shown, timeZone).then(({ page }) => {
          if (generation !== reloadGeneration.current || !page.ok) return;
          setState((current) =>
            current.kind === 'ready' && current.period === shown
              ? {
                  ...current,
                  items: appendPage([], page.data.items),
                  nextCursor: page.data.nextCursor,
                  totals: page.data.totals,
                  moreFailed: false,
                }
              : current,
          );
        });
      }),
    [api, groupId, timeZone],
  );

  if (state.kind === 'not-found') {
    return (
      <EmptyState
        icon={<Users aria-hidden="true" />}
        title={tDetail('notFound.title')}
        description={tDetail('notFound.description')}
        action={
          <Link href="/groups" className={buttonVariants()}>
            {tDetail('notFound.back')}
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

  const { group, items, nextCursor, totals, loadingMore, moreFailed, filterable } = state;
  // Another period was picked and its page has not arrived: nothing old may stand under its name.
  const switching = state.period !== period;
  const whole = !filterable || state.period === ALL_MONTHS;
  const periodLabel = whole ? t('period.all') : formatMonth(state.period, language);
  const names = new Map<string, string>(
    [...group.members, ...group.formerMembers].map((member) => [
      member.id,
      member.displayName ?? tDetail('unnamed'),
    ]),
  );
  const nameOf = (id: string): string => names.get(id) ?? tDetail('unnamed');
  const role = selfRole(group.members, group.selfMemberId);
  const queueUsable = changes.ready && changes.available;
  const rows: SettlementRowData[] = overlayGroupRecords(
    'settlement',
    items,
    queueUsable ? changes.changes : [],
  ).map(({ record, syncState, failure, change }) => {
    const shown = applyQueuedValues(record, change);
    const payer = nameOf(shown.fromMemberId);
    const amount = formatMoney(BigInt(shown.amount), shown.currency, language);
    return {
      id: record.id,
      payer,
      payee: nameOf(shown.toMemberId),
      self:
        shown.fromMemberId === group.selfMemberId
          ? 'payer'
          : shown.toMemberId === group.selfMemberId
            ? 'payee'
            : undefined,
      amount,
      date: formatDateTime(shown.occurredAt, timeZone, language),
      consolidated: isConsolidatedSettlement(record),
      syncState,
      ...(failure === undefined ? {} : { failureCode: failure.code }),
      allowed: queueUsable && canEditRecord(record.createdByMemberId, group.selfMemberId, role),
      editHref: `/groups/${encodeURIComponent(groupId)}/settlements/${encodeURIComponent(record.id)}/edit`,
      confirmingDelete: confirmingId === record.id,
      deleting: confirmingId === record.id && deleting,
      // Absent for everybody but the receiver, and from an API that cannot change it.
      ...(record.receiverAccountId === undefined ||
      syncState !== 'synced' ||
      confirmingId === record.id
        ? {}
        : {
            account: (
              <PaymentAccountContainer
                settlement={record}
                subject={`${t('partiesToYou', { payer, payee: '' })} ${amount}`}
                accounts={accounts}
                asking={
                  record.receiverAccountId === null &&
                  record.createdByMemberId !== group.selfMemberId &&
                  record.occurredAt >= askedSince(now) &&
                  !dismissed.includes(record.id)
                }
                explain
                onSaved={(saved) => {
                  setState((current) =>
                    current.kind === 'ready'
                      ? {
                          ...current,
                          items: current.items.map((item) => (item.id === saved.id ? saved : item)),
                        }
                      : current,
                  );
                }}
                onDismiss={() => {
                  dismissPayment(readSessionPointer()?.userId, record.id);
                  setDismissed((current) => [...current, record.id]);
                }}
              />
            ),
          }),
    };
  });
  const totalRows: SettlementTotalView[] = totals.map((total) => ({
    key: `${total.fromMemberId}|${total.toMemberId}|${total.currency}`,
    payer: nameOf(total.fromMemberId),
    payee: nameOf(total.toMemberId),
    amount: formatMoney(BigInt(total.amount), total.currency, language),
    count: total.count,
  }));
  const showUnavailable = (changes.ready && !changes.available) || actionFailed;

  function confirmDelete(id: string) {
    const record = items.find((item) => item.id === id);
    if (record === undefined || deleting) return;
    setDeleting(true);
    void changes.queueDelete({ kind: 'settlement', base: record }).then((stored) => {
      setDeleting(false);
      setConfirmingId(null);
      setActionFailed(!stored);
    });
  }

  function settle(work: Promise<boolean>) {
    void work.then((done) => {
      setActionFailed(!done);
    });
  }

  function loadMore() {
    // The cursor is the one the previous answer carried; it is never typed by the user.
    if (nextCursor === null || loadingMore) return;
    setState((current) =>
      current.kind === 'ready' ? { ...current, loadingMore: true, moreFailed: false } : current,
    );
    const shown = period;
    const bounds = whole ? {} : monthBounds(shown, timeZone);
    const query = { limit: PAGE_SIZE, cursor: nextCursor, ...bounds };
    void api.listSettlements(groupId, query).then((page) => {
      if (!page.ok && page.code === 'UNAUTHENTICATED') {
        router.replace('/sign-in');
        return;
      }
      setState((current) => {
        if (current.kind !== 'ready' || current.period !== shown) return current;
        if (!page.ok) return { ...current, loadingMore: false, moreFailed: true };
        return {
          ...current,
          items: appendPage(current.items, page.data.items),
          nextCursor: page.data.nextCursor,
          totals: page.data.totals,
          loadingMore: false,
          moreFailed: false,
        };
      });
    });
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title={t('title')} description={group.name} />
      {showUnavailable ? (
        <p role="alert" className="text-small text-destructive">
          {tEdit('unavailable')}
        </p>
      ) : null}
      {filterable ? (
        <MonthPicker
          months={months}
          value={period}
          allLabel={t('period.all')}
          onChange={(next) => {
            setConfirmingId(null);
            setPeriod(next);
          }}
        />
      ) : null}
      {!switching && rows.length > 0 && totalRows.length > 0 ? (
        <SettlementsTotals period={periodLabel} totals={totalRows} />
      ) : null}
      {switching ? (
        <GroupsLoadStateView state={{ kind: 'loading' }} onRetry={() => undefined} />
      ) : rows.length === 0 && !whole ? (
        <EmptyState
          title={t('period.emptyTitle')}
          description={t('period.emptyDescription', { period: periodLabel })}
          action={
            <Button
              onClick={() => {
                setPeriod(ALL_MONTHS);
              }}
            >
              {t('period.showAll')}
            </Button>
          }
        />
      ) : rows.length === 0 ? (
        <SettlementsEmptyState groupId={groupId} />
      ) : (
        <SettlementsList
          rows={rows}
          hasMore={nextCursor !== null}
          loadingMore={loadingMore}
          moreFailed={moreFailed}
          onLoadMore={loadMore}
          onDelete={(id) => {
            setActionFailed(false);
            setConfirmingId(id);
          }}
          onConfirmDelete={confirmDelete}
          onCancelDelete={() => {
            setConfirmingId(null);
          }}
          onRetry={(id) => {
            settle(changes.retry('settlement', id));
          }}
          onDiscard={(id) => {
            settle(changes.discard('settlement', id));
          }}
        />
      )}
    </div>
  );
}
