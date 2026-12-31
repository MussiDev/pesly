import { PasswordBreached, PasswordNotSet, Unauthenticated } from '../domain/errors';
import { passwordLengthRule } from '../domain/password-rules';
import {
  checkAccountPassword,
  type CheckAccountPasswordDependencies,
} from './check-account-password';
import type { BreachedPasswordChecker } from './ports/breached-password-checker';
import type { Clock } from './ports/clock';
import type { UnitOfWork } from './ports/unit-of-work';
import type { UserRepository } from './ports/user-repository';
import type { SessionTokens, StartSession } from './start-session';

export interface ChangePasswordDependencies extends CheckAccountPasswordDependencies {
  users: UserRepository;
  breachedPasswordChecker: BreachedPasswordChecker;
  unitOfWork: UnitOfWork;
  startSession: StartSession;
  clock: Clock;
  /** Told when the caller's new session could not be started after the change. */
  reportReissueFailure: (error: unknown) => void;
}

export interface ChangePasswordInput {
  userId: string;
  currentPassword: string;
  newPassword: string;
  ip: string | undefined;
  userAgent?: string | undefined;
}

/**
 * Changes the password of a signed-in user who proves they know the current one. Every session of
 * the user ends, and the caller gets a new one. An account that never had a password sets its first
 * one through the emailed reset link, which proves control of the mailbox.
 */
export class ChangePassword {
  constructor(private readonly deps: ChangePasswordDependencies) {}

  async execute(input: ChangePasswordInput): Promise<{ session: SessionTokens | null }> {
    const { userId, currentPassword, newPassword, ip, userAgent } = input;
    // Pure and cheap: nothing is checked for a password that can never be accepted.
    passwordLengthRule(newPassword);
    const user = await this.deps.users.findById(userId);
    if (!user) throw new Unauthenticated();
    if (user.passwordHash === null) throw new PasswordNotSet();
    await checkAccountPassword(
      this.deps,
      { email: user.email, passwordHash: user.passwordHash },
      currentPassword,
      ip,
    );
    // Fail-closed: `PasswordCheckUnavailable` propagates and nothing changes (R-07).
    if (await this.deps.breachedPasswordChecker.isBreached(newPassword)) {
      throw new PasswordBreached();
    }
    const passwordHash = await this.deps.passwordHasher.hash(newPassword);
    const now = this.deps.clock.now();

    const credentialsVersion = await this.deps.unitOfWork.run(async ({ users, sessions }) => {
      // The bump locks the user's row. Any other version than the next one means the credentials
      // moved on since the password was checked (a reset, a 2FA change): this change is refused.
      const locked = await users.bumpCredentialsVersion(userId);
      if (locked !== user.credentialsVersion + 1) throw new Unauthenticated();
      await users.changePassword(userId, passwordHash, now);
      await sessions.revokeAllForUser(userId, now);
      const changed = await users.findById(userId);
      if (!changed) throw new Unauthenticated();
      return changed.credentialsVersion;
    });

    let session: SessionTokens | null = null;
    try {
      session = await this.deps.startSession.execute({ id: userId, credentialsVersion }, userAgent);
    } catch (error) {
      this.deps.reportReissueFailure(error);
    }
    return { session };
  }
}
