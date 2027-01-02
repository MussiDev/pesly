'use client';

import type {
  AccountResponse,
  CategoryLanguage,
  ListedGroupPayment,
  ListedInstallmentPurchase,
  CategoryResponse,
  MovementGroupLink,
  MovementResponse,
  MovementSummaryResponse,
} from '@pesly/shared';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import type { ErrorMessageKey } from '@/features/auth/form-errors';
import { csv } from '@/features/data-export/table';
import { categoryLabel, compareCategories } from '@/features/categories/category-display';
import { useRouter } from '@/i18n/navigation';
import type { ApiResult } from '@/lib/api-client';
import { useApiClient } from '@/lib/api-client-provider';
import { isOffline, useOnlineStatus } from '@/lib/connectivity';
import { downloadFile } from '@/lib/download-file';
import {
  discardQueuedChange,
  readQueuedMovements,
  readRecentMovementsCopy,
  readReferenceCopy,
  retryQueuedChange,
  writeQueuedDelete,
  writeRecentMovementsCopy,
} from '@/lib/local-store/device-copy';
import type { QueuedMovement } from '@/lib/local-store/queue';
import { readSessionPointer } from '@/lib/local-store/session-pointer';
import { notifyMovementQueued, onQueueChanged, onSyncFinished } from '@/lib/sync/sync-events';
import {
  MovementFilters,
  type FilterAccountOption,
  type FilterCategoryOption,
} from '../components/movement-filters';
import { MovementList, type MovementListItem } from '../components/movement-list';
import {
  MovementSummary,
  MovementSummarySkeleton,
  type MovementSummaryState,
} from '../components/movement-summary';
import { Skeleton } from '@/components/ui/skeleton';
import { dayKey } from '../components/movement-row';
import type { MovementGroupAction } from '../components/movement-row';
import {
  MovementsLoadStateView,
  type MovementsLoadState,
} from '../components/movements-load-state';
import { movementExportRows } from '../movement-export';
import {
  filtersToListParams,
  ALL_PERIODS,
  hasActiveFilters,
  isOnlyPeriod,
  isRangeInvalid,
  parseFilters,
  PERIOD_PARAM,
  serializeFilters,
  type MovementFilterValues,
} from '../movement-filters-state';
import { periodOf, periodRange } from '../movement-period';
import { MovementPeriodPicker } from '../components/movement-period-picker';
import { movementSummaryView } from '../movement-summary-view';
import { canOfferSendToGroup } from '../send-to-group/eligibility';
import { overlayQueue } from '../sync-overlay';
import { TagInputContainer } from './tag-input-container';

/** The API's largest page; also the size of each "show more" step. */
const PAGE_SIZE = 100;

/** Days as `YYYY-MM-DD`, so the text order is the calendar order; an open side has no limit. */
function inRange(day: string, { from, to }: MovementFilterValues): boolean {
  return (from === undefined || day >= from) && (to === undefined || day <= to);
}

/** `focus` is only ever compared with loaded ids: anything that is not an id is ignored. */
const focusIdSchema = z.uuid();

/** Where the person's groups stand: asked once, and only when a loaded movement is linked. */
type GroupNames = ReadonlyMap<string, string>;

/** Profile, accounts and categories: loaded once, apart from the filtered list. */
interface ReferenceData {
  timeZone: string;
  accounts: AccountResponse[];
  categories: CategoryResponse[];
  /** Built from the copy kept on the device: only the active accounts and categories. */
  offline: boolean;
}

type ReferenceState = MovementsLoadState | { kind: 'ready'; data: ReferenceData };

interface ReadyList {
  kind: 'ready';
  movements: MovementResponse[];
  total: number;
  /** The group links of the loaded movements, by movement id; empty for the device copy. */
  groupLinks: Readonly<Record<string, MovementGroupLink>>;
  /** The installment purchases and card refunds among the loaded pages; none for the copy. */
  purchases: ListedInstallmentPurchase[];
  groupPayments: ListedGroupPayment[];
  refundIds: string[];
  /** The filters this page was loaded with: "show more" keeps asking with these. */
  filtersKey: string;
  /** The movements come from the copy kept on the device, not from the API. */
  fromCopy?: boolean;
}

type ListState = MovementsLoadState | ReadyList;

/** Reads every page of a list, 100 at a time; an empty page ends the loop even on a stale total. */
async function loadAll<T>(
  fetchPage: (offset: number) => Promise<ApiResult<{ items: T[]; total: number }>>,
): Promise<ApiResult<T[]>> {
  const items: T[] = [];
  for (;;) {
    const page = await fetchPage(items.length);
    if (!page.ok) return page;
    items.push(...page.data.items);
    if (page.data.items.length === 0 || items.length >= page.data.total) {
      return { ok: true, data: items };
    }
  }
}

function indexById<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}

/** Every account, active ones first: an archived one still names old movements and filters them. */
function accountOptions(
  accounts: readonly AccountResponse[],
  archivedLabel: (name: string) => string,
): FilterAccountOption[] {
  return [...accounts]
    .sort((a, b) => Number(a.archived) - Number(b.archived))
    .map((account) => ({
      id: account.id,
      label: account.archived ? archivedLabel(account.name) : account.name,
    }));
}

/** Parents in catalog order, each followed by its subcategories; an orphan counts as a parent. */
function categoryOptions(
  categories: readonly CategoryResponse[],
  language: CategoryLanguage,
  archivedLabel: (name: string) => string,
): FilterCategoryOption[] {
  const ids = new Set(categories.map((category) => category.id));
  const sorted = [...categories].sort(compareCategories);
  const label = (category: CategoryResponse) => {
    const name = categoryLabel(category, language);
    return category.archived ? archivedLabel(name) : name;
  };
  return sorted
    .filter((category) => category.parentId === null || !ids.has(category.parentId))
    .flatMap((parent) => [
      { id: parent.id, label: label(parent), indent: false },
      ...sorted
        .filter((child) => child.parentId === parent.id)
        .map((child) => ({ id: child.id, label: label(child), indent: true })),
    ]);
}

function filtersFromKey(key: string): MovementFilterValues {
  return parseFilters(new URLSearchParams(key));
}

/**
 * The filters an address asks for. One without any opens on the current month, the period people
 * come for; the whole history is `period=all`, and a link to one movement never hides it.
 */
function filtersFromUrl(key: string, currentMonth: string): MovementFilterValues {
  const params = new URLSearchParams(key);
  const filters = parseFilters(params);
  if (hasActiveFilters(filters) || params.get(PERIOD_PARAM) === ALL_PERIODS || params.has('focus'))
    return filters;
  return periodRange({ kind: 'month', month: currentMonth });
}

function addressOf(filters: MovementFilterValues): string {
  const query = serializeFilters(filters).toString();
  return `/movements?${query === '' ? `${PERIOD_PARAM}=${ALL_PERIODS}` : query}`;
}

export function MovementsContainer() {
  const api = useApiClient();
  const router = useRouter();
  const online = useOnlineStatus();
  const locale = useLocale();
  const tFilters = useTranslations('movements.filters');
  const language: CategoryLanguage = locale === 'en' ? 'en' : 'es';
  const searchParams = useSearchParams();
  const urlKey = searchParams.toString();
  const userZone = useTimeZone() ?? 'UTC';
  const currentMonth = dayKey(new Date().toISOString(), userZone).slice(0, 7);

  const tList = useTranslations('movements.list');
  const tTypes = useTranslations('movements.types');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<ErrorMessageKey | undefined>();
  const [preview, setPreview] = useState('');
  const [reference, setReference] = useState<ReferenceState>({ kind: 'loading' });
  const [referenceAttempt, setReferenceAttempt] = useState(0);
  // A malformed value in the URL is dropped here, once, by the shared schemas.
  const [filters, setFilters] = useState<MovementFilterValues>(() =>
    filtersFromUrl(urlKey, currentMonth),
  );
  const filtersKey = serializeFilters(filters).toString();
  const rangeInvalid = isRangeInvalid(filters);
  const [list, setList] = useState<ListState>({ kind: 'loading' });
  const [listAttempt, setListAttempt] = useState(0);
  // The changes kept on this device that the server does not have yet (DISC-001-04c).
  const [queue, setQueue] = useState<QueuedMovement[]>([]);
  // Bumped whenever the queue changes, so it is read again.
  const [queueVersion, setQueueVersion] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<ErrorMessageKey | undefined>();
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | undefined>();
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<ErrorMessageKey | undefined>();
  // Bumped on every (re)load, so a "show more" answer from before it is discarded.
  const generation = useRef(0);
  // Both clear actions unmount the control that had focus; this moves it to the bar's first control.
  const firstFilterRef = useRef<HTMLElement>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  // URLs this screen wrote that the router has not reported back yet.
  const pendingWrites = useRef<string[]>([]);

  // The address bar changed on its own (back button): follow it. Our own writes are skipped.
  useEffect(() => {
    const fromUrl = filtersFromUrl(urlKey, currentMonth);
    const key = serializeFilters(fromUrl).toString();
    const written = pendingWrites.current.indexOf(key);
    if (written >= 0) {
      pendingWrites.current.splice(0, written + 1);
      return;
    }
    pendingWrites.current = [];
    setFilters((current) => (serializeFilters(current).toString() === key ? current : fromUrl));
  }, [urlKey, currentMonth]);

  useEffect(() => {
    if (focusRequest > 0) firstFilterRef.current?.focus();
  }, [focusRequest]);

  // A pass that sent movements changed the list on the server: load it again.
  useEffect(
    () =>
      onSyncFinished(() => {
        setListAttempt((value) => value + 1);
      }),
    [],
  );

  useEffect(
    () =>
      onQueueChanged(() => {
        setQueueVersion((value) => value + 1);
      }),
    [],
  );

  // The queue is read every time the list settles or the queue changes; one that cannot be read is
  // an empty one.
  useEffect(() => {
    if (list.kind !== 'ready') return;
    let live = true;
    void readQueuedMovements(readSessionPointer()?.userId).then((items) => {
      if (live) setQueue(items);
    });
    return () => {
      live = false;
    };
  }, [list, queueVersion]);

  /** Takes the filters off and stays on the month in view, which is not one of them. */
  function clearFilters() {
    applyFilters(periodOf(filters).kind === 'month' ? { from: filters.from, to: filters.to } : {});
    setFocusRequest((value) => value + 1);
  }

  function showAll() {
    applyFilters({});
    setFocusRequest((value) => value + 1);
  }

  function applyFilters(next: MovementFilterValues) {
    pendingWrites.current.push(serializeFilters(next).toString());
    setFilters(next);
    router.replace(addressOf(next), { scroll: false });
  }

  useEffect(() => {
    let active = true;
    // A function, not the variable: TypeScript would narrow `active` to `true` across the awaits.
    const isActive = () => active;
    void (async () => {
      const copyUser = readSessionPointer()?.userId;
      const showCopy = async (): Promise<boolean> => {
        const copy = await readReferenceCopy(copyUser);
        if (!isActive()) return true;
        if (copy === null) return false;
        setReference({
          kind: 'ready',
          data: {
            timeZone: copy.preferences.timeZone,
            accounts: copy.accounts,
            categories: copy.categories,
            offline: true,
          },
        });
        return true;
      };
      if (!online) {
        // No request while offline: the copy of the last online visit is the only source.
        if (!(await showCopy()) && isActive()) {
          setReference({ kind: 'failed', error: 'offlineNoCopy' });
        }
        return;
      }
      const [profile, activeAccounts, archivedAccounts, activeCategories, archivedCategories] =
        await Promise.all([
          api.getProfile(),
          loadAll((offset) =>
            api.listAccounts({
              archived: false,
              limit: PAGE_SIZE,
              ...(offset > 0 ? { offset } : {}),
            }),
          ),
          loadAll((offset) =>
            api.listAccounts({
              archived: true,
              limit: PAGE_SIZE,
              ...(offset > 0 ? { offset } : {}),
            }),
          ),
          loadAll((offset) =>
            api.listCategories({
              archived: false,
              limit: PAGE_SIZE,
              ...(offset > 0 ? { offset } : {}),
            }),
          ),
          loadAll((offset) =>
            api.listCategories({
              archived: true,
              limit: PAGE_SIZE,
              ...(offset > 0 ? { offset } : {}),
            }),
          ),
        ]);
      if (!isActive()) return;
      const results = [
        profile,
        activeAccounts,
        archivedAccounts,
        activeCategories,
        archivedCategories,
      ];
      for (const result of results) {
        if (!result.ok && result.code === 'UNAUTHENTICATED') {
          router.replace('/sign-in');
          return;
        }
      }
      const networkFailed = results.some((result) => !result.ok && result.code === 'NETWORK');
      if (networkFailed && (await showCopy())) return;
      if (!isActive()) return;
      for (const result of results) {
        if (!result.ok) {
          setReference({ kind: 'failed', error: result.messageKey });
          return;
        }
      }
      if (
        !profile.ok ||
        !activeAccounts.ok ||
        !archivedAccounts.ok ||
        !activeCategories.ok ||
        !archivedCategories.ok
      ) {
        return; // Unreachable: every failure returned above; this narrows the types.
      }
      setReference({
        kind: 'ready',
        data: {
          timeZone: profile.data.preferences.timeZone,
          accounts: [...activeAccounts.data, ...archivedAccounts.data],
          categories: [...activeCategories.data, ...archivedCategories.data],
          offline: false,
        },
      });
    })();
    return () => {
      active = false;
    };
  }, [api, router, referenceAttempt, online]);

  // Only the list reloads when a filter changes; the bar and the reference data stay as they are.
  useEffect(() => {
    generation.current += 1;
    setLoadingMore(false);
    setMoreError(undefined);
    const active = filtersFromKey(filtersKey);
    if (isRangeInvalid(active)) {
      // No request. The cleanup of the previous run already discarded any answer in flight, so a
      // list that was still loading settles on "no matches" instead of waiting forever.
      setList((current) =>
        current.kind === 'ready'
          ? current
          : {
              kind: 'ready',
              movements: [],
              total: 0,
              groupLinks: {},
              purchases: [],
              groupPayments: [],
              refundIds: [],
              filtersKey,
            },
      );
      return;
    }
    setList({ kind: 'loading' });
    let live = true;
    // A function, not the variable: TypeScript would narrow `live` to `true` across the await.
    const isLive = () => live;
    void (async () => {
      const copyUser = readSessionPointer()?.userId;
      const showSaved = async (): Promise<boolean> => {
        const saved = await readRecentMovementsCopy(copyUser);
        if (!isLive()) return true;
        if (saved === null) return false;
        setList({
          kind: 'ready',
          movements: saved,
          total: saved.length,
          groupLinks: {},
          purchases: [],
          groupPayments: [],
          refundIds: [],
          filtersKey,
          fromCopy: true,
        });
        return true;
      };
      if (!online) {
        // No request while offline: the saved movements are shown, whatever the filters say.
        if (!(await showSaved()) && isLive()) {
          setList({ kind: 'failed', error: 'offlineNoCopy' });
        }
        return;
      }
      const first = await api.listMovements({ limit: PAGE_SIZE, ...filtersToListParams(active) });
      if (!isLive()) return;
      if (first.ok) {
        setList({
          kind: 'ready',
          movements: first.data.items,
          total: first.data.total,
          groupLinks: first.data.groupLinks,
          purchases: first.data.installmentPurchases,
          groupPayments: first.data.groupPayments,
          refundIds: first.data.cardRefundIds,
          filtersKey,
        });
        // Only the newest page of an unfiltered list is the copy to keep.
        if (filtersKey === '' && copyUser !== undefined) {
          void writeRecentMovementsCopy(copyUser, first.data.items);
        }
      } else if (first.code === 'UNAUTHENTICATED') {
        router.replace('/sign-in');
      } else if (first.code === 'NETWORK' && (await showSaved())) {
        // The saved movements are on screen.
      } else {
        setList({ kind: 'failed', error: first.messageKey });
      }
    })();
    return () => {
      live = false;
    };
  }, [api, router, filtersKey, listAttempt, online]);

  // The copy for offline use is the newest page of the whole history, which a list opened on one
  // month never loads: it is asked for apart. The same answer tells a new account from a quiet month.
  const [historyEmpty, setHistoryEmpty] = useState(false);
  const unfiltered = filtersKey === '';
  useEffect(() => {
    if (!online || unfiltered) return;
    let live = true;
    void api.listMovements({ limit: PAGE_SIZE }).then((result) => {
      // A failure changes nothing: the list above reports its own.
      if (!live || !result.ok) return;
      setHistoryEmpty(
        result.data.total === 0 &&
          result.data.installmentPurchases.length === 0 &&
          result.data.groupPayments.length === 0,
      );
      const copyUser = readSessionPointer()?.userId;
      if (copyUser !== undefined) void writeRecentMovementsCopy(copyUser, result.data.items);
    });
    return () => {
      live = false;
    };
  }, [api, online, listAttempt, unfiltered]);

  // The totals follow the same filters as the list; offline, or with a reversed range, there are none.
  const [summary, setSummary] = useState<
    { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; data: MovementSummaryResponse }
  >({ kind: 'loading' });
  const [summaryAttempt, setSummaryAttempt] = useState(0);
  useEffect(() => {
    const active = filtersFromKey(filtersKey);
    if (!online || isRangeInvalid(active)) return;
    setSummary({ kind: 'loading' });
    let live = true;
    void api.getMovementSummary(filtersToListParams(active)).then((result) => {
      if (!live) return;
      if (result.ok) setSummary({ kind: 'ready', data: result.data });
      else if (result.code === 'UNAUTHENTICATED') router.replace('/sign-in');
      // The list still shows: a failed total offers its own retry.
      else setSummary({ kind: 'failed' });
    });
    return () => {
      live = false;
    };
  }, [api, router, filtersKey, listAttempt, summaryAttempt, online]);

  /**
   * Keeps the delete on this device until it can be sent; the queue-changed event then hides the
   * row. When it cannot be stored the row stays and the person is told.
   */
  async function keepDeleteOnDevice(movement: MovementResponse): Promise<void> {
    const stored = await writeQueuedDelete(readSessionPointer()?.userId, movement);
    if (!stored) {
      setDeleteError('offlineSaveFailed');
      return;
    }
    // Online, the shell sends it right away; offline it waits for the connection.
    notifyMovementQueued();
  }

  async function remove(movement: MovementResponse) {
    if (deleting) return;
    setDeleting(true);
    setDeleteError(undefined);
    // A movement with a change already waiting goes through the queue, so its changes keep order.
    if (isOffline() || queue.some((item) => item.id === movement.id)) {
      await keepDeleteOnDevice(movement);
      setDeleting(false);
      setConfirmingDeleteId(undefined);
      return;
    }
    const result = await api.deleteMovement(movement.id);
    if (!result.ok && result.code === 'NETWORK') await keepDeleteOnDevice(movement);
    setDeleting(false);
    setConfirmingDeleteId(undefined);
    if (!result.ok && result.code === 'NETWORK') return;
    // Already gone elsewhere (404) is what the user wanted: the reload drops the stale row.
    if (result.ok || result.code === 'NOT_FOUND') setListAttempt((value) => value + 1);
    else if (result.code === 'UNAUTHENTICATED') router.replace('/sign-in');
    else setDeleteError(result.messageKey);
  }

  async function retry(id: string) {
    if (await retryQueuedChange(readSessionPointer()?.userId, id)) notifyMovementQueued();
  }

  async function discard(id: string) {
    if (await discardQueuedChange(readSessionPointer()?.userId, id)) {
      setListAttempt((value) => value + 1);
    }
  }

  async function showMore(current: ReadyList) {
    if (loadingMore) return;
    const requestGeneration = generation.current;
    setLoadingMore(true);
    setMoreError(undefined);
    const result = await api.listMovements({
      limit: PAGE_SIZE,
      offset: current.movements.length,
      ...filtersToListParams(filtersFromKey(current.filtersKey)),
    });
    // A reload replaced the list while this page was in flight: its offset no longer applies.
    if (requestGeneration !== generation.current) return;
    setLoadingMore(false);
    if (result.ok) {
      const next = result.data;
      setList((latest) =>
        latest.kind === 'ready'
          ? {
              ...latest,
              // A movement created between pages shifts the offsets and repeats a boundary row.
              movements: [
                ...latest.movements,
                ...next.items.filter(
                  (item) => !latest.movements.some((shown) => shown.id === item.id),
                ),
              ],
              groupLinks: { ...latest.groupLinks, ...next.groupLinks },
              purchases: [
                ...latest.purchases,
                ...next.installmentPurchases.filter(
                  (item) => !latest.purchases.some((shown) => shown.id === item.id),
                ),
              ],
              groupPayments: [
                ...latest.groupPayments,
                ...next.groupPayments.filter(
                  (item) => !latest.groupPayments.some((shown) => shown.id === item.id),
                ),
              ],
              refundIds: [...latest.refundIds, ...next.cardRefundIds],
              // An empty page on a stale total ends the paging instead of looping on it.
              total: next.items.length === 0 ? latest.movements.length : next.total,
            }
          : latest,
      );
    } else if (result.code === 'UNAUTHENTICATED') {
      router.replace('/sign-in');
    } else {
      setMoreError(result.messageKey);
    }
  }

  // The person's groups name the markers; one request, online, and only when a row is linked.
  const [groupNames, setGroupNames] = useState<GroupNames>(new Map());
  const groupsRequested = useRef(false);
  const hasLinks =
    online &&
    list.kind === 'ready' &&
    list.fromCopy !== true &&
    Object.keys(list.groupLinks).length > 0;
  useEffect(() => {
    if (!hasLinks || groupsRequested.current) return;
    groupsRequested.current = true;
    void api.listGroups().then((result) => {
      // A failure leaves the markers neutral; the list is never blocked by it.
      if (result.ok) setGroupNames(new Map(result.data.map((group) => [group.id, group.name])));
    });
  }, [api, hasLinks]);

  // A link from the home screen brings its movement into view, once per movement id.
  const focusParam = searchParams.get('focus');
  const focusId =
    focusParam !== null && focusIdSchema.safeParse(focusParam).success ? focusParam : undefined;
  const focusedId = useRef<string | undefined>(undefined);
  const listSettled = list.kind === 'ready' && reference.kind === 'ready';
  useEffect(() => {
    if (focusId === undefined || !listSettled || focusedId.current === focusId) return;
    const row = document.getElementById(`movement-row-${focusId}`);
    if (row === null) return;
    focusedId.current = focusId;
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    row.focus({ preventScroll: true });
  }, [focusId, listSettled, list]);

  const referenceData = reference.kind === 'ready' ? reference.data : undefined;
  const accountChoices = useMemo(
    () =>
      referenceData === undefined
        ? []
        : accountOptions(referenceData.accounts, (name) => tFilters('archived', { name })),
    [referenceData, tFilters],
  );
  const categoryChoices = useMemo(
    () =>
      referenceData === undefined
        ? []
        : categoryOptions(referenceData.categories, language, (name) =>
            tFilters('archived', { name }),
          ),
    [referenceData, language, tFilters],
  );

  if (reference.kind !== 'ready') {
    const loadState = (
      <MovementsLoadStateView
        state={reference}
        onRetry={() => {
          setReference({ kind: 'loading' });
          setReferenceAttempt((value) => value + 1);
        }}
      />
    );
    if (reference.kind === 'failed') return loadState;
    // The period, summary and filters come above the list: their room is kept from the start.
    return (
      <div className="grid gap-4">
        <MovementSummarySkeleton />
        <Skeleton className="h-11 rounded-pill" />
        {loadState}
      </div>
    );
  }

  const viewingCopy = list.kind === 'ready' && list.fromCopy === true;
  const groupLinks = list.kind === 'ready' ? list.groupLinks : {};
  const lookups = {
    accounts: indexById(reference.data.accounts),
    categories: indexById(reference.data.categories),
  };
  const refundIds = new Set(list.kind === 'ready' ? list.refundIds : []);
  // As the total: an account or a tag filter leaves every group share out of it.
  const sharesLeftOut =
    filters.q !== undefined || filters.accountId !== undefined || filters.tag !== undefined;
  // Queued changes of movements outside the page go in by date; with any filter but the period on
  // they stay out, since they were never matched against it.
  const shownMovements =
    list.kind === 'ready'
      ? overlayQueue(list.movements, queue, {
          includeUnlisted: viewingCopy
            ? true
            : isOnlyPeriod(filters)
              ? (movement) => inRange(dayKey(movement.occurredAt, reference.data.timeZone), filters)
              : false,
          currencies: new Map(reference.data.accounts.map((entry) => [entry.id, entry.currency])),
        })
      : [];
  /** The movement with the names its row and the exported file show. */
  const named = (movement: MovementResponse) => {
    const account = lookups.accounts.get(movement.accountId);
    const category =
      movement.categoryId === null ? undefined : lookups.categories.get(movement.categoryId);
    const destination =
      movement.destinationAccountId === null
        ? undefined
        : lookups.accounts.get(movement.destinationAccountId);
    return {
      movement,
      destinationAccountName: destination?.name,
      destinationCurrency: destination?.currency,
      accountName: account?.name,
      currency: account?.currency,
      categoryName: category === undefined ? undefined : categoryLabel(category, language),
      categoryIcon: category?.icon,
      categoryColor: category?.color,
    };
  };
  const items: MovementListItem[] =
    list.kind === 'ready'
      ? shownMovements.map(({ movement, syncState, failure }) => {
          const link = viewingCopy ? undefined : (groupLinks[movement.id] ?? undefined);
          const groupAction: MovementGroupAction | undefined =
            link !== undefined
              ? { kind: 'linked', groupName: groupNames.get(link.groupId) }
              : canOfferSendToGroup({
                    movement,
                    groupExpense: null,
                    queued: syncState === 'pending' || syncState === 'failed',
                    online,
                    deviceCopy: viewingCopy,
                  })
                ? { kind: 'send' }
                : undefined;
          return {
            ...named(movement),
            ...(groupAction === undefined ? {} : { groupAction }),
            ...(refundIds.has(movement.id) ? { cardRefund: true } : {}),
            ...(link !== undefined && movement.type === 'expense'
              ? { totalNote: sharesLeftOut ? ('notInTotal' as const) : ('onlyShare' as const) }
              : {}),
            syncState,
            ...(failure === undefined ? {} : { failure }),
          };
        })
      : [];

  const namedPurchase = (purchase: ListedInstallmentPurchase) => {
    const category = lookups.categories.get(purchase.categoryId);
    return {
      purchase,
      categoryName: category === undefined ? undefined : categoryLabel(category, language),
      ...(category === undefined
        ? {}
        : { categoryIcon: category.icon, categoryColor: category.color }),
    };
  };
  const purchases = list.kind === 'ready' ? list.purchases.map(namedPurchase) : [];
  const namedPayment = (payment: ListedGroupPayment) => ({
    payment,
    accountName: lookups.accounts.get(payment.accountId)?.name,
  });
  const groupPayments = list.kind === 'ready' ? list.groupPayments.map(namedPayment) : [];

  /** Saves every movement the filters match, not only the rows loaded so far. */
  async function exportAll(current: ReadyList, timeZone: string) {
    if (exporting) return;
    setExporting(true);
    setExportError(undefined);
    const movements: MovementResponse[] = [];
    const listed: ListedInstallmentPurchase[] = [];
    const paid: ListedGroupPayment[] = [];
    for (;;) {
      const page = await api.listMovements({
        limit: PAGE_SIZE,
        ...(movements.length > 0 ? { offset: movements.length } : {}),
        ...filtersToListParams(filtersFromKey(current.filtersKey)),
      });
      if (!page.ok) {
        setExporting(false);
        if (page.code === 'UNAUTHENTICATED') router.replace('/sign-in');
        else setExportError(page.messageKey);
        return;
      }
      movements.push(...page.data.items);
      listed.push(...page.data.installmentPurchases);
      paid.push(...page.data.groupPayments);
      if (page.data.items.length === 0 || movements.length >= page.data.total) break;
    }
    const rows = movementExportRows(
      movements.map(named),
      listed.map(namedPurchase),
      paid.map(namedPayment),
      timeZone,
      {
        header: (column) => tList(`exportColumns.${column}`),
        type: (type) => tTypes(type),
        installments: (count) => tList('installments', { count }),
        groupPayment: tList('groupPayment'),
      },
    );
    downloadFile(csv(rows), `${tList('exportFile')}.csv`, 'text/csv;charset=utf-8');
    setExporting(false);
  }

  const today = dayKey(new Date().toISOString(), reference.data.timeZone);
  const breakdown = filters.type === 'income' ? 'income' : 'expense';
  const chosen =
    filters.categoryId === undefined ? undefined : lookups.categories.get(filters.categoryId);
  const selectedCategory =
    filters.categoryId === undefined
      ? undefined
      : {
          id: filters.categoryId,
          label: chosen === undefined ? tFilters('category') : categoryLabel(chosen, language),
        };
  const summaryState: MovementSummaryState =
    summary.kind === 'ready'
      ? {
          kind: 'ready',
          view: movementSummaryView(summary.data.rows, reference.data.categories, {
            language,
            selectedCategoryId: filters.categoryId,
            breakdown,
            fromGroups: summary.data.groups,
          }),
        }
      : summary;
  // Totals need the server: the device copy and an invalid range show none.
  const showSummary = online && !viewingCopy && !rangeInvalid;

  const period = periodOf(filters);
  // On the navy card with the totals; on its own when there are none to show.
  const periodPicker = (
    <MovementPeriodPicker
      locale={language}
      period={period}
      currentMonth={today.slice(0, 7)}
      onHero={showSummary}
      onPeriodChange={(next) => {
        applyFilters({ ...filters, ...periodRange(next) });
      }}
    />
  );

  return (
    <MovementList
      total={list.kind === 'ready' && !viewingCopy ? list.total : undefined}
      {...(list.kind === 'ready' && !viewingCopy
        ? {
            exporting: {
              pending: exporting,
              error: exportError,
              onExport: () => {
                void exportAll(list, reference.data.timeZone);
              },
            },
          }
        : {})}
      preview={preview}
      focusId={focusId}
      periodBar={viewingCopy || rangeInvalid || showSummary ? undefined : periodPicker}
      summary={
        showSummary ? (
          <MovementSummary
            locale={language}
            state={summaryState}
            periodBar={periodPicker}
            selectedCategory={selectedCategory}
            onSelectCategory={(categoryId) => {
              // A category of the breakdown narrows the list to the same kind of movement.
              applyFilters({ ...filters, categoryId, type: filters.type ?? breakdown });
            }}
            onClearCategory={() => {
              applyFilters({ ...filters, categoryId: undefined });
            }}
            // No expense/income switch on the totals: the type filter already is that control, and
            // two controls for one filter is one too many (Hick's law).
            onBreakdownChange={undefined}
            onRetry={() => {
              setSummaryAttempt((value) => value + 1);
            }}
          />
        ) : undefined
      }
      items={items}
      purchases={purchases}
      groupPayments={groupPayments}
      timeZone={reference.data.timeZone}
      hasMore={list.kind === 'ready' && list.movements.length < list.total}
      loadingMore={loadingMore}
      moreError={moreError}
      rowActions={{
        confirmingDeleteId,
        pending: deleting,
        error: deleteError,
        onAskDelete: (id) => {
          setDeleteError(undefined);
          setConfirmingDeleteId(id);
        },
        onConfirmDelete: (id) => {
          const shown = items.find((item) => item.movement.id === id);
          if (shown !== undefined) void remove(shown.movement);
        },
        onCancelDelete: () => {
          setConfirmingDeleteId(undefined);
        },
        onRetry: (id) => {
          void retry(id);
        },
        onDiscard: (id) => {
          void discard(id);
        },
      }}
      onShowMore={() => {
        if (list.kind === 'ready') void showMore(list);
      }}
      filterBar={
        <MovementFilters
          onPreview={setPreview}
          filters={filters}
          accounts={accountChoices}
          categories={categoryChoices}
          rangeInvalid={rangeInvalid}
          rangeShownElsewhere={period.kind === 'month'}
          onChange={(next) => {
            // A category belongs to one kind: a type it cannot have lets it go.
            const kind = reference.data.categories.find(
              (category) => category.id === next.categoryId,
            )?.kind;
            const fits = next.type === undefined || next.type === kind;
            applyFilters(fits ? next : { ...next, categoryId: undefined });
          }}
          onClear={clearFilters}
          disabled={viewingCopy}
          firstControlRef={firstFilterRef}
          renderTagField={({ value, onChange }) => (
            <TagInputContainer value={value} onChange={onChange} />
          )}
        />
      }
      // With only the period on, an account with no movements at all gets the first-time message.
      filtersActive={
        !viewingCopy && hasActiveFilters(filters) && !(historyEmpty && isOnlyPeriod(filters))
      }
      offlineNotice={viewingCopy}
      onClearFilters={showAll}
      loadState={list.kind === 'ready' ? undefined : list}
      onRetry={() => {
        setListAttempt((value) => value + 1);
      }}
    />
  );
}
