import type { AccessScope } from '../../../shared/access';

export interface PaymentToRecord {
  sourceAccountId: string;
  destinationAccountId: string;
  /** What the destination receives. */
  amount: bigint;
  /**
   * Pesos leaving the source when an ARS account pays a USD destination: the payment is then a
   * currency exchange. Absent for a transfer; refused for a source that needs none.
   */
  pesosDebited?: bigint;
  occurredAt: Date;
  note?: string;
  /** The statement it pays; absent when the person did not choose one. */
  statement?: { cardId: string; period: string };
}

export interface RecordedPaymentMovement {
  id: string;
  occurredAt: Date;
  /** Set when the movement was an exchange: the pesos debited and the frozen implied rate. */
  exchange: { pesosAmount: bigint; rate: bigint } | null;
}

/** A stored movement, compared against a repeated request before answering it. */
export interface StoredPaymentMovement extends RecordedPaymentMovement {
  /** Only a transfer or an exchange can be a payment. */
  type: string;
  sourceAccountId: string;
  destinationAccountId: string | null;
  /** What the destination received. */
  amount: bigint;
  note: string | null;
  statement: { cardId: string; period: string } | null;
}

/**
 * Records a transfer between two accounts, or an exchange when pesos are debited for USD; the
 * movements module implements it so every rule of PRD 03 applies unchanged (spec D5, D6).
 */
export interface StatementPaymentRecorder {
  /** With an `id`, answers `null` and records nothing when that id is already taken. */
  record(
    scope: AccessScope<'write'>,
    payment: PaymentToRecord,
    id?: string,
  ): Promise<RecordedPaymentMovement | null>;
  /** The caller's movement with that id; `null` when there is none or it belongs to someone else. */
  find(scope: AccessScope<'write'>, id: string): Promise<StoredPaymentMovement | null>;
}
