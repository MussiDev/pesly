import {
  formatMinorUnitsString,
  type ListMovementsResponse,
  type MovementDetailResponse,
  type MovementGroupLink,
  type MovementResponse,
  type MovementSummaryResponse,
} from '@pesly/shared';
import type { MovementSummaryRow } from '../../application/ports/movement-summary-reader';
import { presentGroupAmounts } from '../../../reports';
import type { GroupPaymentRow } from '../../application/ports/received-group-payments';
import type {
  GroupSummaryRow,
  InstallmentPurchaseRow,
} from '../../application/ports/spending-outside-list';
import type { Movement } from '../../domain/movement';

/** The only place where `bigint` becomes a decimal string and an instant an ISO 8601 UTC string. */
export function presentMovement(movement: Movement): MovementResponse {
  const base = {
    id: movement.id,
    type: movement.type,
    accountId: movement.accountId,
    amount: formatMinorUnitsString(movement.amount),
    occurredAt: movement.occurredAt.toISOString(),
    note: movement.note,
    tags: movement.tags,
    createdAt: movement.createdAt.toISOString(),
  };
  switch (movement.type) {
    case 'expense':
    case 'income':
      return {
        ...base,
        categoryId: movement.categoryId,
        destinationAccountId: null,
        destinationAmount: null,
        // The rate is a scaled integer: its plain decimal digits are the wire form.
        rate: movement.rate.toString(),
        rateSource: movement.rateSource,
        rateType: movement.rateType,
      };
    case 'transfer':
      return {
        ...base,
        categoryId: null,
        destinationAccountId: movement.destinationAccountId,
        destinationAmount: formatMinorUnitsString(movement.destinationAmount),
        rate: null,
        rateSource: null,
        rateType: null,
      };
    case 'exchange':
      return {
        ...base,
        categoryId: null,
        destinationAccountId: movement.destinationAccountId,
        destinationAmount: formatMinorUnitsString(movement.destinationAmount),
        rate: movement.rate.toString(),
        rateSource: movement.rateSource,
        rateType: null,
      };
    case 'adjustment':
      return {
        ...base,
        categoryId: null,
        destinationAccountId: null,
        destinationAmount: null,
        rate: null,
        rateSource: null,
        rateType: null,
      };
  }
}

export function presentMovementList(
  list: {
    items: Movement[];
    total: number;
    groupLinks: Record<string, MovementGroupLink>;
    installmentPurchases: InstallmentPurchaseRow[];
    groupPayments: GroupPaymentRow[];
    cardRefundIds: string[];
  },
  page: { limit: number; offset: number },
): ListMovementsResponse {
  return {
    items: list.items.map(presentMovement),
    total: list.total,
    limit: page.limit,
    offset: page.offset,
    groupLinks: list.groupLinks,
    installmentPurchases: list.installmentPurchases.map((purchase) => ({
      ...purchase,
      amount: formatMinorUnitsString(purchase.amount),
    })),
    groupPayments: list.groupPayments.map(({ returned, ...payment }) => ({
      ...payment,
      ...(returned === undefined ? {} : { returned: formatMinorUnitsString(returned) }),
      amount: formatMinorUnitsString(payment.amount),
      occurredAt: payment.occurredAt.toISOString(),
    })),
    cardRefundIds: list.cardRefundIds,
  };
}

export function presentMovementDetail(detail: {
  movement: Movement;
  groupExpense: MovementGroupLink | null;
}): MovementDetailResponse {
  return { ...presentMovement(detail.movement), groupExpense: detail.groupExpense };
}

export function presentMovementSummary(
  rows: readonly MovementSummaryRow[],
  groups: readonly GroupSummaryRow[],
): MovementSummaryResponse {
  return {
    rows: rows.map((row) => ({
      categoryId: row.categoryId,
      currency: row.currency,
      type: row.type,
      amount: formatMinorUnitsString(row.amount),
      count: row.count,
    })),
    ...(groups.length === 0
      ? {}
      : {
          groups: groups.map(({ currency, ...amounts }) => ({
            currency,
            ...presentGroupAmounts(amounts),
          })),
        }),
  };
}
