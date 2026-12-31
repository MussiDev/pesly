import { Email } from '../domain/email';
import { InvalidCredentials, RateLimited } from '../domain/errors';
import { SIGN_IN_ACCOUNT_POLICY, SIGN_IN_IP_POLICY } from './attempt-policies';
import { UNKNOWN_IP } from './client-ip';
import type { AttemptLimiter } from './ports/attempt-limiter';
import type { PasswordHasher } from './ports/password-hasher';
import { refundAttempt, reserveAttempt, type ReservedAttempt } from './second-factor-limits';

export interface CheckAccountPasswordDependencies {
  attemptLimiter: AttemptLimiter;
  passwordHasher: PasswordHasher;
  /** Told when a refund fails; the outcome is unchanged (fail safe). Must not log secrets. */
  reportRefundFailure: (error: unknown) => void;
}

/**
 * Asks a signed-in user for their password again, with the sign-in limits: a wrong one counts as a
 * failed sign-in. Reserve-then-refund, so only failed guesses keep their units.
 */
export async function checkAccountPassword(
  deps: CheckAccountPasswordDependencies,
  account: { email: string; passwordHash: string },
  password: string,
  ip: string | undefined,
): Promise<void> {
  const limiter = deps.attemptLimiter;
  const [byAccount, byAddress] = await Promise.all([
    reserveAttempt(limiter, [SIGN_IN_ACCOUNT_POLICY], Email.parse(account.email).value),
    reserveAttempt(limiter, [SIGN_IN_IP_POLICY], ip ?? UNKNOWN_IP),
  ]);
  const attempt: ReservedAttempt = {
    allowed: byAccount.allowed && byAddress.allowed,
    reservations: [...byAccount.reservations, ...byAddress.reservations],
  };
  if (!attempt.allowed) {
    // Refused before any Argon2id work: not a guess, so it does not count either.
    await refundAttempt(limiter, attempt, deps.reportRefundFailure);
    throw new RateLimited();
  }

  let matches: boolean;
  try {
    matches = await deps.passwordHasher.verify(account.passwordHash, password);
  } catch (error) {
    // A fault is not a failed guess either.
    await refundAttempt(limiter, attempt, deps.reportRefundFailure);
    throw error;
  }
  if (!matches) throw new InvalidCredentials();
  await refundAttempt(limiter, attempt, deps.reportRefundFailure);
}
