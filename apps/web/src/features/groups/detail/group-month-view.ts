import type {
  AccountCurrency,
  CategoryLanguage,
  GroupDetailResponse,
  GroupExpenseSummaryResponse,
  SettlementResponse,
} from '@pesly/shared';
import { shareOf } from '../category-views/format';
import { buildSummaryView } from '../category-views/summary-view';
import type { SummaryLine } from '../category-views/types';

/** How many categories the month card lists per currency; the expenses page has the rest. */
export const MONTH_TOP_CATEGORIES = 3;

export interface MonthPayerRow {
  memberId: string;
  name: string;
  isSelf: boolean;
  total: bigint;
  count: number;
  /** Integer basis points of the currency total, 0 to 10000. */
  shareBasisPoints: number;
}

export interface MonthCurrencyView {
  currency: AccountCurrency;
  total: bigint;
  count: number;
  payers: MonthPayerRow[];
  /** The caller's own part of the total; absent when the API does not send it. */
  ownShare?: bigint | undefined;
  /** Every category, most first. */
  categories: SummaryLine[];
  topCategories: SummaryLine[];
  /** Categories past the top ones. */
  otherCategories: number;
}

export interface MonthTransferRow {
  id: string;
  currency: AccountCurrency;
  amount: bigint;
  fromName: string;
  toName: string;
  fromSelf: boolean;
  toSelf: boolean;
  occurredAt: string;
}

export interface GroupMonthView {
  currencies: MonthCurrencyView[];
  transfers: MonthTransferRow[];
  transfersPartial: boolean;
}

export interface GroupMonthLabels {
  language: CategoryLanguage;
  uncategorizedLabel: string;
  unnamedLabel: string;
}

/** The month card's figures: per currency, never mixed, with the names of the members. */
export function buildGroupMonthView(
  summary: GroupExpenseSummaryResponse,
  settlements: readonly SettlementResponse[],
  settlementsPartial: boolean,
  group: Pick<GroupDetailResponse, 'members' | 'formerMembers' | 'selfMemberId'>,
  labels: GroupMonthLabels,
): GroupMonthView {
  const names = new Map<string, string>();
  for (const member of [...group.formerMembers, ...group.members]) {
    names.set(member.id, member.displayName ?? labels.unnamedLabel);
  }
  const nameOf = (id: string) => names.get(id) ?? labels.unnamedLabel;
  const categories = buildSummaryView(summary, labels.language, labels.uncategorizedLabel);

  const currencies = summary.currencies.map((entry): MonthCurrencyView => {
    const total = BigInt(entry.total);
    const lines =
      categories.currencies.find((view) => view.currency === entry.currency)?.lines ?? [];
    return {
      currency: entry.currency,
      total,
      count: entry.count,
      payers: entry.payers.map((payer) => ({
        memberId: payer.memberId,
        name: nameOf(payer.memberId),
        isSelf: payer.memberId === group.selfMemberId,
        total: BigInt(payer.total),
        count: payer.count,
        shareBasisPoints: shareOf(BigInt(payer.total), total),
      })),
      ownShare: entry.ownShare === undefined ? undefined : BigInt(entry.ownShare),
      categories: lines,
      topCategories: lines.slice(0, MONTH_TOP_CATEGORIES),
      otherCategories: Math.max(0, lines.length - MONTH_TOP_CATEGORIES),
    };
  });

  const transfers = settlements.map((item): MonthTransferRow => ({
    id: item.id,
    currency: item.currency,
    amount: BigInt(item.amount),
    fromName: nameOf(item.fromMemberId),
    toName: nameOf(item.toMemberId),
    fromSelf: item.fromMemberId === group.selfMemberId,
    toSelf: item.toMemberId === group.selfMemberId,
    occurredAt: item.occurredAt,
  }));

  return { currencies, transfers, transfersPartial: settlementsPartial };
}
