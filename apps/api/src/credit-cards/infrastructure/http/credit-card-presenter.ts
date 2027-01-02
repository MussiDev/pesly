import type {
  CardExpenseResponse,
  CreditCardResponse,
  InstallmentExpensesResponse,
  InstallmentPurchaseResponse,
  ListInstallmentPurchasesResponse,
  ListStatementExpensesResponse,
  StatementPaymentResponse,
  StatementResponse,
} from '@pesly/shared';
import type { CardGroupPart } from '../../application/ports/card-group-parts';
import type { InstallmentPurchaseList } from '../../application/list-installment-purchases';
import type { StatementExpenseView } from '../../application/list-statement-expenses';
import type { RecordedCardExpense } from '../../application/record-card-expense';
import type { RecordedStatementPayment } from '../../application/record-statement-payment';
import type { CreditCard, StatementView } from '../../domain/credit-card';
import type { InstallmentPurchaseView, MonthlyInstallmentExpense } from '../../domain/installment';

const presentPart = ({ groupId, groupName, expenseId, othersAmount }: CardGroupPart) => ({
  groupId,
  groupName,
  expenseId,
  othersAmount: othersAmount.toString(),
});

/** The group part of one installment; null while it is only the owner's. */
function partOfInstallment(parts: readonly CardGroupPart[], purchaseId: string, number: number) {
  const part = parts.find(
    ({ installment }) => installment?.purchaseId === purchaseId && installment.number === number,
  );
  return part === undefined ? null : presentPart(part);
}

export function presentCreditCard(card: CreditCard): CreditCardResponse {
  return {
    id: card.id,
    name: card.name,
    closingDay: card.closingDay,
    dueDay: card.dueDay,
    arsAccountId: card.arsAccountId,
    usdAccountId: card.usdAccountId,
    debitArsAccountId: card.debitAccounts.ARS?.accountId ?? null,
    debitUsdAccountId: card.debitAccounts.USD?.accountId ?? null,
    reminderDays: card.reminderDays,
    lastFour: card.lastFour,
    network: card.network,
    creditLimit: card.creditLimit?.toString() ?? null,
    createdAt: card.createdAt.toISOString(),
  };
}

export function presentStatement(
  statement: StatementView,
  parts?: readonly CardGroupPart[],
): StatementResponse {
  return {
    id: statement.id,
    cardId: statement.cardId,
    period: statement.period,
    closingDate: statement.closingDate,
    dueDate: statement.dueDate,
    status: statement.status,
    totals: {
      ARS: statement.totals.ARS.toString(),
      USD: statement.totals.USD.toString(),
    },
    installments: statement.installments.map((installment) => ({
      purchaseId: installment.purchaseId,
      number: installment.number,
      count: installment.count,
      amount: installment.amount.toString(),
      currency: installment.currency,
      categoryId: installment.categoryId,
      note: installment.note,
      purchasedOn: installment.purchasedOn,
      ...(parts === undefined
        ? {}
        : { groupPart: partOfInstallment(parts, installment.purchaseId, installment.number) }),
    })),
    payments: statement.payments && {
      ARS: {
        paid: statement.payments.ARS.paid.toString(),
        status: statement.payments.ARS.status,
      },
      USD: {
        paid: statement.payments.USD.paid.toString(),
        status: statement.payments.USD.status,
      },
    },
    ...(statement.appliedPayments?.length
      ? {
          appliedPayments: statement.appliedPayments.map((payment) => ({
            ...payment,
            amount: payment.amount.toString(),
            applied: payment.applied.toString(),
            sourceAmount: payment.sourceAmount?.toString() ?? null,
            occurredAt: payment.occurredAt.toISOString(),
          })),
        }
      : {}),
  };
}

export function presentStatementExpenses(
  items: readonly StatementExpenseView[],
  parts: readonly CardGroupPart[],
): ListStatementExpensesResponse {
  return {
    items: items.map((item) => ({
      groupPart: parts.filter((part) => part.movementId === item.id).map(presentPart)[0] ?? null,
      movementId: item.id,
      kind: item.kind,
      currency: item.currency,
      amount: item.amount.toString(),
      day: item.day,
      note: item.note,
      categoryId: item.categoryId,
      groupExpense: item.groupExpense,
    })),
  };
}

export function presentStatementPayment(
  payment: RecordedStatementPayment,
): StatementPaymentResponse {
  return {
    movementId: payment.movementId,
    sourceAccountId: payment.sourceAccountId,
    accountId: payment.accountId,
    currency: payment.currency,
    amount: payment.amount.toString(),
    exchange: payment.exchange && {
      pesosAmount: payment.exchange.pesosAmount.toString(),
      rate: payment.exchange.rate.toString(),
    },
    occurredAt: payment.occurredAt.toISOString(),
  };
}

export function presentCardExpense(expense: RecordedCardExpense): CardExpenseResponse {
  return {
    movementId: expense.movementId,
    accountId: expense.accountId,
    currency: expense.currency,
    amount: expense.amount.toString(),
    occurredAt: expense.occurredAt.toISOString(),
    statementId: expense.statementId,
  };
}

export function presentInstallmentPurchase(
  purchase: InstallmentPurchaseView,
  parts?: readonly CardGroupPart[],
): InstallmentPurchaseResponse {
  return {
    id: purchase.id,
    cardId: purchase.cardId,
    categoryId: purchase.categoryId,
    amount: purchase.totalAmount.toString(),
    currency: purchase.currency,
    installmentCount: purchase.installmentCount,
    purchasedOn: purchase.purchasedOn,
    note: purchase.note,
    createdAt: purchase.createdAt.toISOString(),
    installments: purchase.installments.map((installment) => ({
      number: installment.number,
      amount: installment.amount.toString(),
      period: installment.period,
      closingDate: installment.closingDate,
      dueDate: installment.dueDate,
      status: installment.status,
      ...(parts === undefined
        ? {}
        : { groupPart: partOfInstallment(parts, purchase.id, installment.number) }),
    })),
  };
}

export function presentInstallmentPurchaseList(
  list: InstallmentPurchaseList,
  parts: readonly CardGroupPart[],
): ListInstallmentPurchasesResponse {
  return {
    items: list.items.map((purchase) => presentInstallmentPurchase(purchase, parts)),
    pendingDebt: { ARS: list.pendingDebt.ARS.toString(), USD: list.pendingDebt.USD.toString() },
  };
}

export function presentInstallmentExpenses(
  items: MonthlyInstallmentExpense[],
): InstallmentExpensesResponse {
  return {
    items: items.map((item) => ({
      month: item.month,
      categoryId: item.categoryId,
      currency: item.currency,
      amount: item.amount.toString(),
    })),
  };
}
