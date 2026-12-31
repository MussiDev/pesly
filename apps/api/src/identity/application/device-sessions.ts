import type { DeviceSession } from '@pesly/shared';
import { SessionNotFound, Unauthenticated } from '../domain/errors';
import type { Clock } from './ports/clock';
import type { SessionRepository } from './ports/session-repository';
import type { UserRepository } from './ports/user-repository';

export interface DeviceSessionsDependencies {
  sessions: SessionRepository;
  users: UserRepository;
  clock: Clock;
}

/**
 * The browsers a user is signed in on. Each one is a session family: rotation replaces its row but
 * keeps the family, so the family is what the user sees and ends.
 */
export class DeviceSessions {
  constructor(private readonly deps: DeviceSessionsDependencies) {}

  async list(userId: string, currentSessionId: string): Promise<DeviceSession[]> {
    const [user, current] = await Promise.all([
      this.deps.users.findById(userId),
      this.deps.sessions.findById(currentSessionId),
    ]);
    if (!user || !current) throw new Unauthenticated();
    const live = await this.deps.sessions.listLiveFamilies(
      userId,
      user.credentialsVersion,
      this.deps.clock.now(),
    );
    return live
      .map((family) => ({
        id: family.familyId,
        userAgent: family.userAgent,
        signedInAt: family.signedInAt.toISOString(),
        lastUsedAt: family.lastUsedAt.toISOString(),
        current: family.familyId === current.familyId,
      }))
      .sort((a, b) => Number(b.current) - Number(a.current));
  }

  /** Ends one browser's session; another user's, or one already over, is not found. */
  async end(userId: string, familyId: string): Promise<void> {
    const ended = await this.deps.sessions.revokeFamilyOfUser(
      userId,
      familyId,
      this.deps.clock.now(),
    );
    if (!ended) throw new SessionNotFound();
  }

  /** Ends every session of the user except the one asking. */
  async endOthers(userId: string, currentSessionId: string): Promise<void> {
    const current = await this.deps.sessions.findById(currentSessionId);
    if (!current) throw new Unauthenticated();
    await this.deps.sessions.revokeOtherFamilies(userId, current.familyId, this.deps.clock.now());
  }
}
