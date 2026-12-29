import { AppError, MOVEMENT_AMOUNT_MAX_MINOR_UNITS } from '@pesly/shared';
import { notFoundUnlessAllowed, type AccessScope } from '../../shared/access';
import { pesosForRate } from '../domain/statement-payment';
import type { CreditCardDependencies } from './dependencies';
import type {
  PaymentToRecord,
  RecordedPaymentMovement,
  StoredPaymentMovement,
} from './ports/statement-payment-recorder';

export interface StatementPaymentInput {
  currency: 'ARS' | 'USD';
  sourceAccountId: string;
  /** What the card receives. */
  amount: bigint;
  /** A USD payment from an ARS account: the pesos debited, or the rate to derive them. */
  pesosAmount?: bigint;
  rate?: bigint;
  occurredAt: Date;
  note?: string;
  /** The statement it pays; without it the payment covers the oldest debt first. */
  statementId?: string;
  /** Chosen by the client; a repeated one answers the stored payment instead of recording it. */
  id?: string;
}

export interface RecordedStatementPayment {
  movementId: string;
  sourceAccountId: string;
  accountId: string;
  currency: 'ARS' | 'USD';
  amount: bigint;
  exchange: { pesosAmount: bigint; rate: bigint } | null;
  occurredAt: Date;
  /** `true` when the payment already existed and nothing was written. */
  replayed: boolean;
}

/** Whether the stored movement is the one this request would have recorded. */
function isSamePayment(stored: StoredPaymentMovement, payment: PaymentToRecord): boolean {
  const pesos = payment.pesosDebited;
  return (
    stored.type === (pesos === undefined ? 'transfer' : 'exchange') &&
    stored.sourceAccountId === payment.sourceAccountId &&
    stored.destinationAccountId === payment.destinationAccountId &&
    stored.amount === payment.amount &&
    stored.exchange?.pesosAmount === pesos &&
    stored.occurredAt.getTime() === payment.occurredAt.getTime() &&
    (stored.note ?? '') === (payment.note ?? '') &&
    stored.statement?.cardId === payment.statement?.cardId &&
    stored.statement?.period === payment.statement?.period
  );
}

function pesosDebited(input: StatementPaymentInput): bigint | undefined {
  if (input.currency === 'ARS' && (input.pesosAmount !== undefined || input.rate !== undefined)) {
    throw new AppError('VALIDATION_FAILED', 'Only a USD payment can carry pesos or a rate');
  }
  if (input.pesosAmount !== undefined) return input.pesosAmount;
  if (input.rate === undefined) return undefined;
  const pesos = pesosForRate(input.amount, input.rate);
  if (pesos < 1n || pesos > MOVEMENT_AMOUNT_MAX_MINOR_UNITS) {
    throw new AppError('VALIDATION_FAILED', 'The rate gives pesos outside the allowed range');
  }
  return pesos;
}

export class RecordStatementPayment {
  constructor(private readonly deps: Pick<CreditCardDependencies, 'cards' | 'paymentRecorder'>) {}

  /**
   * Records a transfer from the caller's account to the card's linked account of the currency
   * (FR-01), or an exchange when pesos of an ARS account pay the USD part. A missing or foreign
   * card: `ResourceNotFound`, before anything is recorded; the movement rules (currencies, open
   * accounts, no future date) propagate unchanged.
   */
  async execute(
    scope: AccessScope<'write'>,
    cardId: string,
    input: StatementPaymentInput,
  ): Promise<RecordedStatementPayment> {
    const card = notFoundUnlessAllowed(await this.deps.cards.findById(scope, cardId));
    const statement =
      input.statementId === undefined
        ? undefined
        : notFoundUnlessAllowed(
            (await this.deps.cards.listStatements(scope, cardId)).find(
              (candidate) => candidate.id === input.statementId,
            ),
          );
    const pesos = pesosDebited(input);
    const accountId = input.currency === 'ARS' ? card.arsAccountId : card.usdAccountId;
    const payment: PaymentToRecord = {
      sourceAccountId: input.sourceAccountId,
      destinationAccountId: accountId,
      amount: input.amount,
      ...(pesos === undefined ? {} : { pesosDebited: pesos }),
      occurredAt: input.occurredAt,
      ...(input.note === undefined ? {} : { note: input.note }),
      ...(statement === undefined
        ? {}
        : { statement: { cardId: card.id, period: statement.period } }),
    };
    const { movement: recorded, replayed } = await this.recordOrReplay(scope, payment, input.id);
    return {
      replayed,
      movementId: recorded.id,
      sourceAccountId: input.sourceAccountId,
      accountId,
      currency: input.currency,
      amount: input.amount,
      exchange: recorded.exchange,
      occurredAt: recorded.occurredAt,
    };
  }

  /**
   * The stored payment is looked up first, so a retry never fails for something that changed since
   * and spends no write limit unit. A concurrent attempt that loses the id reads the winner's.
   */
  private async recordOrReplay(
    scope: AccessScope<'write'>,
    payment: PaymentToRecord,
    id: string | undefined,
  ): Promise<{ movement: RecordedPaymentMovement; replayed: boolean }> {
    let stored = id === undefined ? null : await this.deps.paymentRecorder.find(scope, id);
    if (stored === null) {
      const movement = await this.deps.paymentRecorder.record(scope, payment, id);
      if (movement !== null) return { movement, replayed: false };
      // Taken by the time it was written: ours if the caller can read it, someone else's if not.
      stored = notFoundUnlessAllowed(await this.deps.paymentRecorder.find(scope, id as string));
    }
    if (!isSamePayment(stored, payment)) {
      throw new AppError('PAYMENT_ID_REUSED', 'This id already recorded another movement');
    }
    return { movement: stored, replayed: true };
  }
}
