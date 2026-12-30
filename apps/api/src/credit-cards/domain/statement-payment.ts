import { RATE_SCALE, type PaymentStatus } from '@pesly/shared';
import type { StatementTotals } from './statement-assignment';

export type Currency = 'ARS' | 'USD';

export interface CurrencyPaymentView {
  paid: bigint;
  status: PaymentStatus;
}

/** Paid amount and status per currency of a closed statement (spec D1, D3). */
export interface StatementPaymentView {
  ARS: CurrencyPaymentView;
  USD: CurrencyPaymentView;
}

/** What a card received: the payments of a known statement, by its period, and the rest. */
export interface CardReceipts {
  unassigned: StatementTotals;
  byPeriod: ReadonlyMap<string, StatementTotals>;
}

interface ClosedStatement {
  id: string;
  period: string;
  totals: StatementTotals;
}

/**
 * `paid` when the payments cover the total (a total of 0 is covered), `partially_paid` when they
 * cover part of it, `unpaid` when there are none (spec D3).
 */
export function paymentStatus(total: bigint, paid: bigint): PaymentStatus {
  if (paid >= total) return 'paid';
  return paid > 0n ? 'partially_paid' : 'unpaid';
}

/** The paid part of each statement in one currency, in the order given. */
function allocate(
  statements: readonly { total: bigint; own: bigint }[],
  unassigned: bigint,
): bigint[] {
  let left = unassigned;
  const paid = statements.map(({ total, own }) => {
    // Refunds can take a total below zero: it needs no payment.
    const due = total > 0n ? total : 0n;
    const covered = own < due ? own : due;
    left += own - covered;
    return { due, covered };
  });
  return paid.map(({ due, covered }) => {
    const missing = due - covered;
    const extra = left < missing ? left : missing;
    left -= extra;
    return covered + extra;
  });
}

/**
 * Allocates what the card received to its closed statements, per currency, each taking at most its
 * total. A payment of a known statement covers that one; what is left of it and the payments of no
 * statement in particular cover the oldest debt first (spec D1). An amount beyond every total is a
 * credit and is not allocated; the caller passes the statements already ordered by closing date.
 */
export function allocatePayments(
  closedStatements: readonly ClosedStatement[],
  received: CardReceipts,
): Map<string, StatementPaymentView> {
  const paidIn = (currency: Currency): bigint[] =>
    allocate(
      closedStatements.map((statement) => ({
        total: statement.totals[currency],
        own: received.byPeriod.get(statement.period)?.[currency] ?? 0n,
      })),
      received.unassigned[currency],
    );
  const ars = paidIn('ARS');
  const usd = paidIn('USD');
  return new Map(
    closedStatements.map((statement, index) => {
      const view = (currency: Currency, paid: bigint): CurrencyPaymentView => ({
        paid,
        status: paymentStatus(statement.totals[currency], paid),
      });
      return [
        statement.id,
        { ARS: view('ARS', ars[index] ?? 0n), USD: view('USD', usd[index] ?? 0n) },
      ];
    }),
  );
}

/** One movement the card received, as the person can undo it. */
export interface ReceivedPayment {
  movementId: string;
  kind: 'transfer' | 'exchange' | 'settled';
  currency: Currency;
  amount: bigint;
  /** The statement it was recorded for, when it is known. */
  period: string | null;
  sourceAccountId: string | null;
  sourceAmount: bigint | null;
  occurredAt: Date;
}

export interface AppliedPaymentView extends Omit<ReceivedPayment, 'period'> {
  applied: bigint;
  alsoCovers: string[];
}

interface Fragment {
  payment: ReceivedPayment;
  left: bigint;
}

/**
 * Which movements pay each closed statement, in the order of `allocatePayments`, so the amounts of
 * a statement add up to its paid figure: its own payments first, then what is left over, oldest
 * first. A payment of this statement is listed even when it adds nothing to it.
 */
export function attributePayments(
  closedStatements: readonly ClosedStatement[],
  payments: readonly ReceivedPayment[],
): Map<string, AppliedPaymentView[]> {
  const ordered = [...payments].sort(
    (a, b) =>
      a.occurredAt.getTime() - b.occurredAt.getTime() || a.movementId.localeCompare(b.movementId),
  );
  const parts = new Map(closedStatements.map((s) => [s.id, new Map<ReceivedPayment, bigint>()]));
  for (const currency of ['ARS', 'USD'] as const) {
    const mine = ordered.filter((payment) => payment.currency === currency);
    const pool: Fragment[] = [];
    const missing = closedStatements.map((statement) => {
      // Refunds can take a total below zero: it needs no payment.
      let due = statement.totals[currency] > 0n ? statement.totals[currency] : 0n;
      for (const payment of mine.filter((p) => p.period === statement.period)) {
        const covered = payment.amount < due ? payment.amount : due;
        due -= covered;
        parts.get(statement.id)?.set(payment, covered);
        if (payment.amount > covered) pool.push({ payment, left: payment.amount - covered });
      }
      return due;
    });
    for (const payment of mine.filter((p) => p.period === null)) {
      pool.push({ payment, left: payment.amount });
    }
    pool.sort((a, b) => mine.indexOf(a.payment) - mine.indexOf(b.payment));
    closedStatements.forEach((statement, index) => {
      let due = missing[index] ?? 0n;
      const own = parts.get(statement.id);
      for (const fragment of pool) {
        if (due === 0n) break;
        const covered = fragment.left < due ? fragment.left : due;
        if (covered === 0n) continue;
        fragment.left -= covered;
        due -= covered;
        own?.set(fragment.payment, (own.get(fragment.payment) ?? 0n) + covered);
      }
    });
  }
  return new Map(
    closedStatements.map((statement) => [
      statement.id,
      [...(parts.get(statement.id) ?? [])]
        // ARS before USD, then oldest first.
        .sort(
          ([a], [b]) =>
            a.currency.localeCompare(b.currency) || ordered.indexOf(a) - ordered.indexOf(b),
        )
        .map(([{ movementId, kind, currency, amount, ...source }, applied]) => ({
          movementId,
          kind,
          currency,
          amount,
          sourceAccountId: source.sourceAccountId,
          sourceAmount: source.sourceAmount,
          occurredAt: source.occurredAt,
          applied,
          alsoCovers: closedStatements
            .filter(
              (other) =>
                other.id !== statement.id &&
                [...(parts.get(other.id) ?? [])].some(
                  ([p, part]) => p.movementId === movementId && part > 0n,
                ),
            )
            .map((other) => other.period),
        })),
    ]),
  );
}

/**
 * Pesos debited for a USD amount at a rate scaled by 10,000, in minor units, rounded half-up. Both
 * amounts have two decimals, so the scale of the rate is the only one to remove.
 */
export function pesosForRate(usdMinor: bigint, rate: bigint): bigint {
  return (usdMinor * rate + RATE_SCALE / 2n) / RATE_SCALE;
}
