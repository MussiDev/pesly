import type {
  CategorizedMovementType,
  MovementRateSource,
  MovementType,
  RateType,
} from '@pesly/shared';

export type { MovementRateSource };

interface MovementBase {
  id: string;
  ownerId: string;
  /** The source account of a transfer or exchange. */
  accountId: string;
  /** Positive minor units of the source account's currency (signed for an adjustment). */
  amount: bigint;
  occurredAt: Date;
  note: string | null;
  /** Stored spellings in the order given; never null, empty when untagged and for transfers and exchanges. */
  tags: string[];
  createdAt: Date;
}

/** An expense or income: a category and a rate frozen when the movement is recorded. */
export interface CategorizedMovement extends MovementBase {
  type: CategorizedMovementType;
  categoryId: string;
  /** ARS per USD scaled by 10,000. */
  rate: bigint;
  rateSource: Exclude<MovementRateSource, 'implied'>;
  /** The rate type of an automatic rate; `null` for a manual one. */
  rateType: RateType | null;
}

/** Money moved between two accounts of the same currency; no category, no rate. */
export interface Transfer extends MovementBase {
  type: 'transfer';
  destinationAccountId: string;
  /** Always equal to `amount`. */
  destinationAmount: bigint;
}

/** Money changed between an ARS and a USD account, with the rate implied by the two amounts. */
export interface Exchange extends MovementBase {
  type: 'exchange';
  destinationAccountId: string;
  /** Positive minor units of the destination account's currency. */
  destinationAmount: bigint;
  /** ARS per USD scaled by 10,000, derived from the two amounts. */
  rate: bigint;
  rateSource: 'implied';
  rateType: null;
}

/**
 * A correction of an account's balance: a signed, non-zero amount in the account's currency, with
 * no category, no rate and no destination. Neither an expense nor an income.
 */
export interface Adjustment extends MovementBase {
  type: 'adjustment';
}

export type Movement = CategorizedMovement | Transfer | Exchange | Adjustment;

/** A plain `Omit` over a union collapses it; this one keeps each member. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Every field is optional; `occurredFrom` is inclusive and `occurredBefore` exclusive. */
export interface MovementFilters {
  accountId?: string;
  categoryId?: string;
  type?: MovementType;
  tag?: string;
  /** `true` leaves adjustments out; absent or `false` keeps them. */
  q?: string;
  hideAdjustments?: boolean;
  /** A card refund is stored as an adjustment but the total subtracts it: list it with expenses. */
  refundsAsSpending?: boolean;
  occurredFrom?: Date;
  occurredBefore?: Date;
}

/** The card statement a movement is stored on; see `movement_card_statements`. */
export interface CardStatementLink {
  cardId: string;
  /** The statement's month, `YYYY-MM`. */
  period: string;
  kind: 'purchase' | 'refund' | 'payment';
}

/** What the repository stores; the owner comes from the scope, the id and timestamp from storage. */
export type NewMovement = DistributiveOmit<Movement, 'id' | 'ownerId' | 'createdAt' | 'tags'> & {
  /** Only expenses and income are tagged; absent means none. */
  tags?: string[];
  /** Stored with the movement or not at all; only an insertion reads it. */
  cardStatement?: CardStatementLink;
};
