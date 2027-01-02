import type { MovementType } from '@pesly/shared';
import { plainDecimal } from '@/lib/plain-decimal';
import type { GroupPaymentItem } from './components/group-payment-row';
import type { InstallmentPurchaseItem } from './components/installment-purchase-row';
import type { MovementListItem } from './components/movement-list';
import { dayKey } from './components/movement-row';

export const EXPORT_COLUMNS = [
  'date',
  'type',
  'description',
  'category',
  'account',
  'amount',
  'currency',
  'destinationAccount',
  'destinationAmount',
  'destinationCurrency',
  'tags',
] as const;
export type ExportColumn = (typeof EXPORT_COLUMNS)[number];

export interface MovementExportTexts {
  header: (column: ExportColumn) => string;
  type: (type: MovementType) => string;
  installments: (count: number) => string;
  groupPayment: string;
}

/** What leaves the account is negative, as the list shows it; an adjustment keeps its own sign. */
function signedAmount({ movement }: MovementListItem): string {
  const amount = BigInt(movement.amount);
  return plainDecimal(
    movement.type === 'income' || movement.type === 'adjustment' ? amount : -amount,
  );
}

/** The movements as the rows of a spreadsheet, newest first, with amounts as plain decimals. */
export function movementExportRows(
  items: readonly MovementListItem[],
  purchases: readonly InstallmentPurchaseItem[],
  payments: readonly GroupPaymentItem[],
  timeZone: string,
  texts: MovementExportTexts,
): string[][] {
  const rows = [
    ...items.map((item) => [
      dayKey(item.movement.occurredAt, timeZone),
      texts.type(item.movement.type),
      item.movement.note ?? '',
      item.categoryName ?? '',
      item.accountName ?? '',
      signedAmount(item),
      item.currency ?? '',
      item.destinationAccountName ?? '',
      item.movement.destinationAmount === null
        ? ''
        : plainDecimal(BigInt(item.movement.destinationAmount)),
      item.destinationCurrency ?? '',
      item.movement.tags.join(' '),
    ]),
    ...purchases.map(({ purchase, categoryName }) => [
      purchase.purchasedOn,
      texts.installments(purchase.installmentCount),
      purchase.note ?? '',
      categoryName ?? '',
      purchase.cardName,
      plainDecimal(-BigInt(purchase.amount)),
      purchase.currency,
      '',
      '',
      '',
      '',
    ]),
    ...payments.map(({ payment, accountName }) => [
      dayKey(payment.occurredAt, timeZone),
      texts.groupPayment,
      [payment.payerName, payment.groupName].filter((name) => name !== null).join(' · '),
      '',
      accountName ?? '',
      plainDecimal(BigInt(payment.amount)),
      payment.currency,
      '',
      '',
      '',
      '',
    ]),
  ];
  rows.sort((a, b) => (b[0] ?? '').localeCompare(a[0] ?? ''));
  return [EXPORT_COLUMNS.map(texts.header), ...rows];
}
