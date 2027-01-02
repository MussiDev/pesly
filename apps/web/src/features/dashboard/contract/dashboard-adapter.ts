import {
  DEFAULT_CATEGORIES,
  defaultCategoryName,
  type DashboardAction,
  type DashboardResponse,
  type DashboardUpcoming,
} from '@pesly/shared';
import { computeShares, type ShareView } from '@/features/reports/shares';
import { toGroupAmounts } from '@/lib/group-amounts';
import type { Locale } from '@/i18n/routing';
import type { CategoryView, ConvertedView, DashboardView, DueItemView } from '../dashboard-view';

// The only reader of raw 09b fields (spec D1). Every amount string was already proven to be an
// integer string by the parser, so `BigInt(text)` cannot throw here.

export interface AdapterOptions {
  locale: Locale;
  /** The catalog's generic category label, used when a row has neither a known key nor a name. */
  otherLabel: string;
  /** The label of the row with no category at all: unmatched shares and card refunds. */
  uncategorizedLabel: string;
}

function resolveLabel(
  defaultKey: string | null,
  name: string | null,
  { locale, otherLabel }: AdapterOptions,
): string {
  if (defaultKey !== null && DEFAULT_CATEGORIES.some((entry) => entry.key === defaultKey)) {
    return defaultCategoryName(defaultKey, locale);
  }
  const trimmed = name?.trim();
  return trimmed ? trimmed : otherLabel;
}

const CURRENCIES = ['ARS', 'USD'] as const;

function owedAmounts(owed: { ars: string; usd: string }): DueItemView['amounts'] {
  const values = { ARS: BigInt(owed.ars), USD: BigInt(owed.usd) };
  return CURRENCIES.filter((currency) => values[currency] > 0n).map((currency) => ({
    currency,
    value: values[currency],
  }));
}

// The web has no statement route and no occurrence route: a statement links to its card and an
// occurrence to the recurring list; only a recurring payment has its own page.
function statementItem(
  entry: { cardId: string; statementId: string; name: string; fromAvailable: boolean },
  date: string,
  today: string,
  amounts: DueItemView['amounts'],
): DueItemView {
  return {
    key: `statement:${entry.statementId}`,
    kind: 'statement',
    href: `/cards/${entry.cardId}`,
    action: 'record',
    // Ids are validated UUIDs: no escaping.
    actionHref: `/cards/${entry.cardId}/payments/new?statement=${entry.statementId}`,
    // ISO calendar dates compare as text.
    overdue: date < today,
    name: entry.name,
    date,
    amounts,
    fromAvailable: entry.fromAvailable,
  };
}

function toActionItem(entry: DashboardAction, today: string): DueItemView {
  const amounts = owedAmounts(entry.owed);
  if (entry.kind === 'unpaid_statement') {
    return statementItem(entry, entry.dueDate, today, amounts);
  }
  return {
    key: `occurrence:${entry.occurrenceId}`,
    kind: 'payment',
    href: '/recurring',
    action: 'confirm',
    actionHref: '/recurring',
    overdue: entry.kind === 'overdue_occurrence',
    name: entry.name,
    date: entry.dueDate,
    amounts,
    fromAvailable: entry.fromAvailable,
  };
}

function toUpcomingItem(entry: DashboardUpcoming, today: string): DueItemView {
  const amounts = [{ currency: entry.currency, value: BigInt(entry.amount) }];
  if (entry.kind === 'card_statement') return statementItem(entry, entry.date, today, amounts);
  return {
    key: `payment:${entry.paymentId}:${entry.date}`,
    kind: 'payment',
    href: `/recurring/${entry.paymentId}`,
    action: entry.automatic ? 'automatic' : 'none',
    actionHref: null,
    overdue: false,
    name: entry.name,
    date: entry.date,
    amounts,
    fromAvailable: entry.fromAvailable,
  };
}

/** Both server lists as one, by date with the overdue first; a statement is one row, not one per currency. */
function toPayItems(raw: DashboardResponse): DueItemView[] {
  const byKey = new Map<string, DueItemView>();
  for (const item of [
    ...raw.actions.map((action) => toActionItem(action, raw.today)),
    ...raw.upcoming.map((entry) => toUpcomingItem(entry, raw.today)),
  ]) {
    const known = byKey.get(item.key);
    byKey.set(
      item.key,
      known === undefined ? item : { ...known, amounts: [...known.amounts, ...item.amounts] },
    );
  }
  return [...byKey.values()].sort((a, b) =>
    a.overdue === b.overdue ? a.date.localeCompare(b.date) : a.overdue ? -1 : 1,
  );
}

function toConverted(part: { ars: string; usd: string; total: string | null }): ConvertedView {
  return {
    total: part.total === null ? null : BigInt(part.total),
    ars: BigInt(part.ars),
    usd: BigInt(part.usd),
  };
}

/**
 * The shares the report shows for the same rows and total, so one category never reads 15% here and
 * 16% there.
 */
function categoryShares(raw: DashboardResponse): ShareView[] {
  return computeShares(
    raw.categories.map((row) => ({ amount: BigInt(row.amount) })),
    BigInt(raw.month.expenses),
  );
}

function toCategoryViews(
  raw: DashboardResponse,
  shares: readonly ShareView[],
  options: AdapterOptions,
): CategoryView[] {
  return raw.categories.map((row, index) => {
    const color = DEFAULT_CATEGORIES.find((entry) => entry.key === row.defaultKey)?.color;
    return {
      key: `${index}:${row.categoryId ?? row.defaultKey ?? 'row'}`,
      label: resolveLabel(row.defaultKey, row.name, {
        ...options,
        otherLabel: row.categoryId === null ? options.uncategorizedLabel : options.otherLabel,
      }),
      amount: BigInt(row.amount),
      share: shares[index]?.percent ?? 0,
      underOne: shares[index]?.underOne ?? false,
      ...(color === undefined ? {} : { color }),
      // The detail counts like the ring (whole installment purchases, group shares), which the
      // movement list cannot. Ids are validated UUIDs and the month is YYYY-MM: no escaping.
      ...(row.categoryId === null
        ? {}
        : {
            href: `/categories/spending?id=${row.categoryId}&month=${raw.month.from.slice(0, 7)}`,
          }),
    };
  });
}

export function toDashboardView(raw: DashboardResponse, options: AdapterOptions): DashboardView {
  const { netWorth, available, month, groups, insight } = raw;
  const fromGroups = toGroupAmounts(month.groups);
  const shares = categoryShares(raw);
  const insightIndex = raw.categories.findIndex((row) => row.categoryId === insight?.categoryId);
  return {
    today: raw.today,
    currency: raw.currency,
    available: toConverted(available),
    dueSoon: toConverted(raw.dueSoon),
    investments: {
      ...toConverted(raw.investments),
      holdingsWithoutPrice: netWorth.holdingsWithoutPrice,
    },
    rate: raw.rate === null ? null : { type: raw.rate.type, value: BigInt(raw.rate.value) },
    month: {
      expenses: { value: BigInt(month.expenses), change: month.change.expenses },
      income: {
        value: BigInt(month.income) + fromGroups.received,
        change: month.groups === undefined ? month.change.income : month.groups.change.income,
      },
      net: {
        value:
          BigInt(month.net) +
          fromGroups.received +
          fromGroups.compensated -
          fromGroups.paidForOthers,
        change: month.groups === undefined ? month.change.net : month.groups.change.net,
      },
      paidForOthers: fromGroups.paidForOthers,
      leftOutCount:
        month.unconvertedShareCount +
        month.unconvertedInstallmentCount +
        month.unconvertedRefundCount +
        (month.groups?.unconvertedCount ?? 0),
      pendingCard: {
        // Unknown in an answer of the previous release, so nothing is shown as due.
        amounts: month.pendingCard.amounts === null ? [] : owedAmounts(month.pendingCard.amounts),
        nextDueDate: month.pendingCard.nextDueDate,
      },
    },
    categories: toCategoryViews(raw, shares, options),
    budgets: raw.budgets.map((budget) => ({
      id: budget.budgetId,
      name: budget.name,
      currency: budget.currency,
      percent: budget.percentUsed,
      status: budget.status,
      href: `/budgets/${budget.budgetId}`,
    })),
    toPay: toPayItems(raw),
    groups: {
      owedToYou: { ARS: BigInt(groups.owedToYou.ars), USD: BigInt(groups.owedToYou.usd) },
      youOwe: { ARS: BigInt(groups.youOwe.ars), USD: BigInt(groups.youOwe.usd) },
    },
    insight:
      insight === null
        ? null
        : {
            label: resolveLabel(insight.defaultKey, insight.name, options),
            share: shares[insightIndex]?.percent ?? insight.sharePercent,
            change: insight.changePercent,
          },
    firstSteps: raw.firstSteps,
  };
}
