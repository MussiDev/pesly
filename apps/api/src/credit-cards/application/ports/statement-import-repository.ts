import type { AccessScope } from '../../../shared/access';

/**
 * The fingerprints of the statement lines already imported on a card (spec: idempotent import).
 * Every method filters by the scope in the same statement.
 */
export interface StatementImportRepository {
  /**
   * Claims the fingerprint for the card: `true` when it was free, `false` when an earlier import
   * already holds it (or the card is not the caller's). Atomic, so two concurrent imports of the
   * same file cannot both create a line. `period` is the statement the line lands on.
   */
  claim(
    scope: AccessScope<'write'>,
    cardId: string,
    fingerprint: string,
    period: string,
  ): Promise<boolean>;
  /** Which of the fingerprints earlier imports already hold. */
  claimed(
    scope: AccessScope,
    cardId: string,
    fingerprints: readonly string[],
  ): Promise<ReadonlySet<string>>;
  /** Gives a claim back, when creating the line failed after claiming it. */
  release(scope: AccessScope<'write'>, cardId: string, fingerprint: string): Promise<void>;
}
