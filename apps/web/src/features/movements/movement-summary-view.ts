import type {
  CategoryLanguage,
  CategoryResponse,
  CategorizedMovementType,
  MovementSummaryResponse,
  MovementSummaryRow,
} from '@pesly/shared';
import { toGroupAmounts, type GroupAmounts } from '@/lib/group-amounts';
import { categoryLabel } from '@/features/categories/category-display';

/** Pesos first: the currency most movements are in leads every figure. */
const CURRENCY_ORDER = ['ARS', 'USD'] as const;

export interface SummaryMoney {
  currency: string;
  amount: bigint;
}

export interface SummaryCategory {
  /** The category to filter by when the row is chosen; `null` for movements without one. */
  id: string | null;
  label: string | undefined;
  icon?: string | undefined;
  color?: string | undefined;
  /** One figure per currency, pesos first; never added across currencies. */
  amounts: SummaryMoney[];
  count: number;
  /** Share of the breakdown in the first currency, in basis points (0 to 10000). */
  basisPoints: number;
}

export interface MovementSummaryView {
  expense: SummaryMoney[];
  /** With what came back from the groups. */
  income: SummaryMoney[];
  /** The others' part of what the person paid; empty when there is none. */
  paidForOthers: SummaryMoney[];
  /** What the groups add, to explain the income; one entry per currency. */
  groups: { currency: 'ARS' | 'USD'; amounts: GroupAmounts }[];
  /** Which type the category breakdown adds up. */
  breakdown: CategorizedMovementType;
  /** The currency the shares are measured in: pesos when there are any. */
  leadCurrency: string | undefined;
  /** What the breakdown adds up to in that currency. */
  breakdownTotal: bigint;
  categories: SummaryCategory[];
}

function byCurrency(a: SummaryMoney, b: SummaryMoney): number {
  const order = (currency: string) => {
    const index = CURRENCY_ORDER.indexOf(currency as (typeof CURRENCY_ORDER)[number]);
    return index === -1 ? CURRENCY_ORDER.length : index;
  };
  return order(a.currency) - order(b.currency) || (a.currency < b.currency ? -1 : 1);
}

function addTo(totals: SummaryMoney[], currency: string, amount: bigint): void {
  const existing = totals.find((entry) => entry.currency === currency);
  if (existing === undefined) totals.push({ currency, amount });
  else existing.amount += amount;
}

function amountIn(amounts: readonly SummaryMoney[], currency: string): bigint {
  return amounts.find((entry) => entry.currency === currency)?.amount ?? 0n;
}

/**
 * The totals of the filtered movements and where they went. Subcategories add up into their parent,
 * unless that parent is the chosen category: then each subcategory shows on its own.
 */
export function movementSummaryView(
  rows: readonly MovementSummaryRow[],
  categories: readonly CategoryResponse[],
  options: {
    language: CategoryLanguage;
    selectedCategoryId: string | undefined;
    breakdown: CategorizedMovementType;
    /** What the groups add, when there is any. */
    fromGroups?: MovementSummaryResponse['groups'];
  },
): MovementSummaryView {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const expense: SummaryMoney[] = [];
  const income: SummaryMoney[] = [];
  const groups = new Map<string | null, { amounts: SummaryMoney[]; count: number }>();

  for (const row of rows) {
    const amount = BigInt(row.amount);
    addTo(row.type === 'expense' ? expense : income, row.currency, amount);
    if (row.type !== options.breakdown) continue;
    const own = row.categoryId === null ? undefined : byId.get(row.categoryId);
    const parent = own === undefined || own.parentId === null ? undefined : byId.get(own.parentId);
    const keepOwn =
      parent === undefined ||
      parent.id === options.selectedCategoryId ||
      own?.id === options.selectedCategoryId;
    const key = own === undefined ? row.categoryId : keepOwn ? own.id : parent.id;
    const group = groups.get(key) ?? { amounts: [], count: 0 };
    addTo(group.amounts, row.currency, amount);
    group.count += row.count;
    groups.set(key, group);
  }

  const byGroups = (options.fromGroups ?? []).map(({ currency, ...amounts }) => ({
    currency,
    amounts: toGroupAmounts(amounts),
  }));
  const paidForOthers: SummaryMoney[] = [];
  for (const { currency, amounts } of byGroups) {
    if (amounts.received !== 0n) addTo(income, currency, amounts.received);
    if (amounts.paidForOthers !== 0n) addTo(paidForOthers, currency, amounts.paidForOthers);
  }

  const entries = [...groups].map(([id, group]) => ({ id, ...group }));
  entries.forEach((entry) => entry.amounts.sort(byCurrency));
  const lead = [...entries.flatMap((entry) => entry.amounts)].sort(byCurrency)[0]?.currency;
  entries.sort((a, b) => {
    for (const currency of CURRENCY_ORDER) {
      const difference = amountIn(b.amounts, currency) - amountIn(a.amounts, currency);
      if (difference !== 0n) return difference > 0n ? 1 : -1;
    }
    return b.count - a.count;
  });
  const breakdownTotal =
    lead === undefined
      ? 0n
      : entries.reduce((sum, entry) => sum + amountIn(entry.amounts, lead), 0n);

  // Card refunds can leave a row negative: shares are of what was spent, so they stay 0 to 100%.
  const drawnTotal =
    lead === undefined
      ? 0n
      : entries.reduce((sum, entry) => {
          const own = amountIn(entry.amounts, lead);
          return own > 0n ? sum + own : sum;
        }, 0n);

  return {
    expense: expense.sort(byCurrency),
    income: income.sort(byCurrency),
    paidForOthers: paidForOthers.sort(byCurrency),
    groups: byGroups,
    breakdown: options.breakdown,
    leadCurrency: lead,
    breakdownTotal,
    categories: entries.map((entry) => {
      const category = entry.id === null ? undefined : byId.get(entry.id);
      const own = lead === undefined ? 0n : amountIn(entry.amounts, lead);
      return {
        id: entry.id,
        label: category === undefined ? undefined : categoryLabel(category, options.language),
        icon: category?.icon,
        color: category?.color,
        amounts: entry.amounts,
        count: entry.count,
        // An integer share for drawing; the money itself never leaves bigint.
        basisPoints: own > 0n ? Number((own * 10000n) / drawnTotal) : 0,
      };
    }),
  };
}
