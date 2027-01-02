'use client';

import type { MovementResponse } from '@pesly/shared';
import { Download, Plus, Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { exactIntegerStringSchema, formatMoney as formatPlainMoney } from '@pesly/shared';
import { Button, buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { LedgerHead } from '@/components/ui/ledger-row';
import { Panel } from '@/components/ui/panel';
import { FormAlert } from '@/features/auth/components/form-alert';
import type { ErrorMessageKey } from '@/features/auth/form-errors';
import { Link } from '@/i18n/navigation';
import type { SyncFailure, SyncState } from '../sync-overlay';
import { GroupPaymentRow, type GroupPaymentItem } from './group-payment-row';
import { InstallmentPurchaseRow, type InstallmentPurchaseItem } from './installment-purchase-row';
import { dayKey, formatDay, MovementRow, type MovementGroupAction } from './movement-row';
import { MovementsLoadStateView, type MovementsLoadState } from './movements-load-state';
import { useMoneyFormatter } from '@/lib/hidden-amounts';

/** One movement with the names of the account and category already resolved. */
export interface MovementListItem {
  movement: MovementResponse;
  accountName: string | undefined;
  currency: string | undefined;
  categoryName: string | undefined;
  categoryIcon?: string;
  categoryColor?: string;
  destinationAccountName: string | undefined;
  destinationCurrency: string | undefined;
  /** Where the movement stands against the server; absent, the row shows no sync marker. */
  syncState?: SyncState;
  /** Why the server refused its change; present only when `syncState` is `failed`. */
  failure?: SyncFailure;
  /** The send-to-group action, or the group the movement is already in; absent, neither shows. */
  groupAction?: MovementGroupAction | undefined;
  /** A card refund: stored as an adjustment, subtracted by the total. */
  cardRefund?: boolean;
  /** How the row counts in the total when it is not by its amount. */
  totalNote?: 'onlyShare' | 'notInTotal' | undefined;
}

export interface MovementListProps {
  /** The movement to mark and bring into view (a validated id); absent or unmatched, nothing. */
  focusId?: string | undefined;
  items: readonly MovementListItem[];
  /** The installment purchases among these days, newest first; absent, none. */
  purchases?: readonly InstallmentPurchaseItem[];
  /** The payments of groups that entered an account these days, newest first; absent, none. */
  groupPayments?: readonly GroupPaymentItem[];
  timeZone: string;
  hasMore: boolean;
  loadingMore: boolean;
  /** Why the last "show more" failed; the rows already shown stay. */
  moreError: ErrorMessageKey | undefined;
  /** Edit and delete on every row, with the inline delete confirmation; absent, rows are read-only. */
  rowActions?: MovementListRowActions;
  onShowMore: () => void;
  /** The filter bar; it stays mounted while the rows below reload. */
  filterBar?: ReactNode;
  preview?: string;
  /** The totals of the filtered movements, between the bar and the rows. */
  summary?: ReactNode;
  /** The month stepper; it heads the page, above the search. */
  periodBar?: ReactNode;
  /** Whether any filter is on: an empty list then means "no matches", not "no history". */
  filtersActive?: boolean;
  /** Clears every filter; offered with the no-matches message. */
  onClearFilters?: (() => void) | undefined;
  /** The rows come from the copy kept on the device: say so, because the filters are off. */
  offlineNotice?: boolean;
  /** While the rows (re)load or fail to load, this replaces them and the bar stays. */
  loadState?: MovementsLoadState | undefined;
  onRetry?: (() => void) | undefined;
  /** How many movements match in all, not only the ones loaded so far. */
  total?: number | undefined;
  /** Saves every match as a file; absent, there is nothing to export. */
  exporting?: { pending: boolean; error: ErrorMessageKey | undefined; onExport: () => void };
}

export interface MovementListRowActions {
  /** The movement whose delete confirmation is open. */
  confirmingDeleteId: string | undefined;
  /** A delete is in flight. */
  pending: boolean;
  /** Why the last delete failed; the row stays. */
  error: ErrorMessageKey | undefined;
  onAskDelete: (id: string) => void;
  onConfirmDelete: (id: string) => void;
  onCancelDelete: () => void;
  /** Sends a failed change again. */
  onRetry: (id: string) => void;
  /** Drops a failed change from the device. */
  onDiscard: (id: string) => void;
}

interface DayGroup {
  key: string;
  /** The instant and zone the heading is written with. */
  occurredAt: string;
  zone: string;
  items: MovementListItem[];
  purchases: InstallmentPurchaseItem[];
  payments: GroupPaymentItem[];
}

/**
 * Consecutive items of the same day (in the user's zone) share a group; the order is kept. The
 * purchases, which have a day and no time, close the group of their day or make one of their own.
 * A group payment has a time: `entriesOf` puts it between the movements of its day.
 */
function groupByDay(
  items: readonly MovementListItem[],
  purchases: readonly InstallmentPurchaseItem[],
  payments: readonly GroupPaymentItem[],
  timeZone: string,
): DayGroup[] {
  const groups: DayGroup[] = [];
  const groupOf = (key: string): DayGroup => {
    const found = groups.find((candidate) => candidate.key === key);
    if (found !== undefined) return found;
    const created: DayGroup = {
      key,
      occurredAt: `${key}T12:00:00Z`,
      zone: 'UTC',
      items: [],
      purchases: [],
      payments: [],
    };
    const older = groups.findIndex((candidate) => candidate.key < key);
    groups.splice(older < 0 ? groups.length : older, 0, created);
    return created;
  };
  for (const item of items) {
    const key = dayKey(item.movement.occurredAt, timeZone);
    const last = groups.at(-1);
    if (last?.key === key) last.items.push(item);
    else {
      const occurredAt = item.movement.occurredAt;
      groups.push({ key, occurredAt, zone: timeZone, items: [item], purchases: [], payments: [] });
    }
  }
  for (const entry of purchases) {
    groupOf(entry.purchase.purchasedOn).purchases.push(entry);
  }
  for (const entry of payments) {
    groupOf(dayKey(entry.payment.occurredAt, timeZone)).payments.push(entry);
  }
  return groups;
}

/** The movements and group payments of a day, newest first; the movements keep their order. */
function entriesOf({ items, payments }: DayGroup): (MovementListItem | GroupPaymentItem)[] {
  const entries: (MovementListItem | GroupPaymentItem)[] = [...items];
  for (const payment of payments) {
    const time = Date.parse(payment.payment.occurredAt);
    const after = entries.findIndex(
      (entry) =>
        Date.parse('payment' in entry ? entry.payment.occurredAt : entry.movement.occurredAt) <
        time,
    );
    entries.splice(after < 0 ? entries.length : after, 0, payment);
  }
  return entries;
}

/**
 * The day's net figure (income, group payments and card refunds minus expenses) in the currency every one of those
 * shares; transfers and exchanges are not spending, and mixed currencies are never added up.
 */
export function dayTotal(
  items: readonly MovementListItem[],
  locale: string,
  format: (value: bigint, currency: string, locale: string) => string = formatPlainMoney,
  purchases: readonly InstallmentPurchaseItem[] = [],
  payments: readonly GroupPaymentItem[] = [],
): string | undefined {
  const counted = items.filter(
    (item) =>
      item.movement.type === 'income' || item.movement.type === 'expense' || item.cardRefund,
  );
  const currency =
    counted[0]?.currency ?? purchases[0]?.purchase.currency ?? payments[0]?.payment.currency;
  if (
    currency === undefined ||
    counted.some((item) => item.currency !== currency) ||
    purchases.some(({ purchase }) => purchase.currency !== currency) ||
    payments.some(({ payment }) => payment.currency !== currency)
  ) {
    return undefined;
  }
  let total = purchases.reduce((sum, { purchase }) => sum - BigInt(purchase.amount), 0n);
  for (const { payment } of payments) total += BigInt(payment.amount);
  for (const item of counted) {
    // A malformed amount is shown as a dash on its row; it makes the day's figure unknowable.
    const parsed = exactIntegerStringSchema.safeParse(item.movement.amount);
    if (!parsed.success) return undefined;
    const amount = BigInt(parsed.data);
    // A refund is stored as an adjustment with the amount that came back.
    total += item.movement.type === 'expense' ? -amount : amount;
  }
  return format(total, currency, locale);
}

/** Whether a loaded movement matches what was typed in the search box. */
function matchesQuery(item: MovementListItem, query: string): boolean {
  const haystack = [
    item.categoryName,
    item.accountName,
    item.destinationAccountName,
    item.movement.note,
    ...item.movement.tags,
  ]
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toLowerCase();
  return haystack.includes(query.trim().toLowerCase());
}

export function MovementList({
  focusId,
  items,
  purchases = [],
  groupPayments = [],
  timeZone,
  hasMore,
  loadingMore,
  moreError,
  rowActions,
  onShowMore,
  filterBar,
  preview,
  summary,
  periodBar,
  filtersActive = false,
  onClearFilters,
  offlineNotice = false,
  loadState,
  onRetry,
  total,
  exporting,
}: MovementListProps) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('movements.list');
  const tMovements = useTranslations('movements');
  const tFilters = useTranslations('movements.filters');
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const needle = (offlineNotice ? query : (preview ?? query)).trim().toLowerCase();
  const shown = needle === '' ? items : items.filter((item) => matchesQuery(item, needle));
  const shownPurchases =
    needle === ''
      ? purchases
      : purchases.filter(({ purchase, categoryName }) =>
          [
            categoryName,
            purchase.cardName,
            purchase.note,
            t('installments', { count: purchase.installmentCount }),
          ]
            .join(' ')
            .toLowerCase()
            .includes(needle),
        );
  const shownPayments =
    needle === ''
      ? groupPayments
      : groupPayments.filter(({ payment, accountName }) =>
          [payment.payerName, payment.groupName, accountName, t('groupPayment')]
            .join(' ')
            .toLowerCase()
            .includes(needle),
        );
  const empty = items.length === 0 && purchases.length === 0 && groupPayments.length === 0;
  const days = groupByDay(shown, shownPurchases, shownPayments, timeZone);
  // The purchases and group payments come with the page of their day, so their number is only known at the end.
  const count =
    needle !== '' || total === undefined
      ? String(shown.length + shownPurchases.length + shownPayments.length)
      : hasMore
        ? `${String(total)}+`
        : String(Math.max(total, items.length) + purchases.length + groupPayments.length);

  return (
    <section className="grid gap-4">
      {filterBar}
      {periodBar}
      {summary}
      {(!offlineNotice && filterBar !== undefined) || empty || loadState !== undefined ? null : (
        <label className="flex h-12 items-center gap-2.5 rounded-pill bg-card px-4 text-muted-foreground">
          <Search aria-hidden className="size-4.5 shrink-0" />
          <span className="sr-only">{t('searchLabel')}</span>
          <input
            type="search"
            value={query}
            placeholder={t('searchPlaceholder')}
            onChange={(event) => {
              setQuery(event.currentTarget.value);
            }}
            enterKeyHint="search"
            className="h-11 min-w-0 flex-1 bg-transparent text-body text-foreground outline-none placeholder:text-muted-foreground pointer-fine:text-small"
          />
        </label>
      )}
      {offlineNotice ? (
        <p role="status" className="text-small text-muted-foreground">
          {t('offlineNotice')}
        </p>
      ) : null}
      {loadState !== undefined ? (
        <MovementsLoadStateView state={loadState} onRetry={onRetry ?? (() => undefined)} />
      ) : empty ? (
        filtersActive ? (
          <div className="grid gap-3">
            <p className="text-body text-muted-foreground">{tFilters('noMatch')}</p>
            {onClearFilters === undefined ? null : (
              <Button variant="outline" onClick={onClearFilters}>
                {tFilters('showAll')}
              </Button>
            )}
          </div>
        ) : (
          <EmptyState
            headingAs="h2"
            title={t('emptyTitle')}
            description={t('empty')}
            action={
              <Link href="/movements/new" className={buttonVariants()}>
                <Plus aria-hidden />
                {t('newMovement')}
              </Link>
            }
          />
        )
      ) : (
        <Panel
          title={t('heading', { count })}
          actions={
            exporting === undefined ? null : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={exporting.pending}
                aria-busy={exporting.pending}
                onClick={exporting.onExport}
              >
                <Download aria-hidden />
                {t(exporting.pending ? 'exporting' : 'export')}
              </Button>
            )
          }
        >
          <FormAlert error={exporting?.error} />
          {days.length === 0 ? (
            <p className="px-4 py-8 text-center text-small text-muted-foreground">
              {tFilters('noMatch')}
            </p>
          ) : (
            <LedgerHead
              labels={[
                t('columns.description'),
                tMovements('fields.category'),
                tMovements('fields.account'),
                t('columns.time'),
                tMovements('fields.amount'),
              ]}
            />
          )}
          {days.map((group) => (
            <section key={group.key} className="grid gap-1">
              <div className="flex flex-wrap items-center justify-between gap-x-2 px-1 text-small text-muted-foreground">
                <h3>
                  <time dateTime={group.key}>
                    {formatDay(group.occurredAt, locale, group.zone)}
                  </time>
                </h3>
                {/* A day with one movement already shows its amount on the row: no repeated figure. */}
                {group.items.length + group.purchases.length + group.payments.length > 1 ? (
                  <span className="ml-auto tabular-nums">
                    {dayTotal(group.items, locale, formatMoney, group.purchases, group.payments)}
                  </span>
                ) : null}
              </div>
              {/* An explicit role: list-style reset classes can drop the implicit one in Safari. */}
              <ul role="list" className="divide-y divide-border/70 border-t border-border/70">
                {entriesOf(group).map((item) =>
                  'payment' in item ? (
                    <GroupPaymentRow key={item.payment.id} {...item} timeZone={timeZone} />
                  ) : (
                    <MovementRow
                      key={item.movement.id}
                      movement={item.movement}
                      accountName={item.accountName}
                      currency={item.currency}
                      categoryName={item.categoryName}
                      categoryIcon={item.categoryIcon}
                      categoryColor={item.categoryColor}
                      destinationAccountName={item.destinationAccountName}
                      destinationCurrency={item.destinationCurrency}
                      timeZone={timeZone}
                      syncState={item.syncState}
                      failure={item.failure}
                      groupAction={item.groupAction}
                      cardRefund={item.cardRefund}
                      totalNote={item.totalNote}
                      highlighted={focusId !== undefined && item.movement.id === focusId}
                      actions={
                        rowActions === undefined
                          ? undefined
                          : {
                              pending: rowActions.pending,
                              confirmingDelete: rowActions.confirmingDeleteId === item.movement.id,
                              onAskDelete: () => {
                                rowActions.onAskDelete(item.movement.id);
                              },
                              onConfirmDelete: () => {
                                rowActions.onConfirmDelete(item.movement.id);
                              },
                              onCancelDelete: rowActions.onCancelDelete,
                              onRetry: () => {
                                rowActions.onRetry(item.movement.id);
                              },
                              onDiscard: () => {
                                rowActions.onDiscard(item.movement.id);
                              },
                            }
                      }
                    />
                  ),
                )}
                {group.purchases.map((entry) => (
                  <InstallmentPurchaseRow key={entry.purchase.id} {...entry} />
                ))}
              </ul>
            </section>
          ))}
        </Panel>
      )}
      <FormAlert error={moreError} />
      <FormAlert error={rowActions?.error} />
      {hasMore && loadState === undefined ? (
        <Button
          variant="outline"
          disabled={loadingMore}
          aria-busy={loadingMore}
          onClick={onShowMore}
        >
          {t('showMore')}
        </Button>
      ) : null}
    </section>
  );
}
