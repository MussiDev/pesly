import { localDayBounds } from '@pesly/shared';
import type { AccessScope } from '../../shared/access';
import type { CreditCard, Statement } from '../domain/credit-card';
import {
  attributePayments,
  type CardReceipts,
  type Currency,
  type ReceivedPayment,
} from '../domain/statement-payment';
import { missingStatements } from '../domain/statement-schedule';
import type { CreditCardDependencies } from './dependencies';
import { buildStatementViews } from './statement-views';

/** A statement and, per currency, when its payment was completed; null while it is not paid. */
export interface PaidStatement {
  id: string;
  period: string;
  closingDate: string;
  paidAt: Record<Currency, Date | null>;
}

function receiptsOf(payments: readonly ReceivedPayment[]): CardReceipts {
  const unassigned = { ARS: 0n, USD: 0n };
  const byPeriod = new Map<string, { ARS: bigint; USD: bigint }>();
  for (const { period, currency, amount } of payments) {
    let totals = unassigned;
    if (period !== null) {
      totals = byPeriod.get(period) ?? { ARS: 0n, USD: 0n };
      byPeriod.set(period, totals);
    }
    totals[currency] += amount;
  }
  return { unassigned, byPeriod };
}

/**
 * When each statement of the card was paid, worked out from its payments and never stored, so
 * undoing a payment needs nothing else. An open statement has no payment status, and a closed one
 * with nothing to pay counts as paid since it closed. Cycles that are not stored yet take their
 * default dates, without creating them: this is a read.
 */
export async function paidStatements(
  deps: Pick<CreditCardDependencies, 'cards' | 'purchases' | 'installments' | 'cardPayments'>,
  scope: AccessScope,
  card: CreditCard,
  timeZone: string,
  today: string,
): Promise<PaidStatement[]> {
  const stored = await deps.cards.listStatements(scope, card.id);
  const latest = stored.at(-1);
  if (latest === undefined) return [];
  const statements: Statement[] = [
    ...stored,
    ...missingStatements(latest, card, today).map((draft) => ({
      ...draft,
      id: draft.period,
      cardId: card.id,
    })),
  ];
  const payments = await deps.cardPayments.listByCard(scope, card);
  const views = await buildStatementViews(
    {
      purchases: deps.purchases,
      installments: deps.installments,
      cardPayments: {
        receivedByCard: () => Promise.resolve(receiptsOf(payments)),
        listByCard: () => Promise.resolve(payments),
      },
    },
    scope,
    card,
    statements,
    timeZone,
    today,
  );
  const applied = attributePayments(
    views.filter((view) => view.status === 'closed'),
    payments,
  );
  return views.map((view) => {
    const paidAt = (currency: Currency): Date | null => {
      if (view.payments?.[currency].status !== 'paid') return null;
      const last = (applied.get(view.id) ?? [])
        .filter((payment) => payment.currency === currency && payment.applied > 0n)
        .at(-1);
      return last?.occurredAt ?? localDayBounds(view.closingDate, view.closingDate, timeZone).from;
    };
    return {
      id: view.id,
      period: view.period,
      closingDate: view.closingDate,
      paidAt: { ARS: paidAt('ARS'), USD: paidAt('USD') },
    };
  });
}
