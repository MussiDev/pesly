export interface Session {
  id: string;
  userId: string;
  familyId: string;
  refreshTokenHash: string;
  createdAt: Date;
  lastUsedAt: Date;
  revokedAt: Date | null;
  replacedBy: string | null;
  /** The user's credentials version this session was created under; see `User`. */
  credentialsVersion: number;
  /** What the browser called itself at sign-in; null for sessions older than this field. */
  userAgent?: string | null;
}

/** A browser the user is signed in on: the live session of one family. */
export interface LiveFamily {
  familyId: string;
  userAgent: string | null;
  /** When the family's first session was created. */
  signedInAt: Date;
  lastUsedAt: Date;
}

export interface NewSession {
  userId: string;
  /** Rotation keeps the family; omitted on sign-in, which starts a new one named after the session. */
  familyId?: string;
  /** SHA-256 of the refresh token; the token itself is never stored (threat R-05). */
  refreshTokenHash: string;
  lastUsedAt: Date;
  /** Sign-in: the user's, read with the password hash. Refresh: the replaced session's. */
  credentialsVersion: number;
  /** Already cut to its maximum length. Refresh: the replaced session's. */
  userAgent?: string | null;
}

export interface SessionRepository {
  create(session: NewSession): Promise<Session>;
  findById(id: string): Promise<Session | null>;
  findByRefreshTokenHash(refreshTokenHash: string): Promise<Session | null>;
  /**
   * Claims a refresh rotation: revokes `id` and records the session that replaced it, only if `id`
   * is not revoked yet. Atomic, so of two concurrent rotations of one session exactly one resolves
   * true. False only means the session was already revoked: by a concurrent rotation (`replacedBy`
   * set, reuse, threat R-15) or by a sign-out, sign-out-all or reset (no successor).
   */
  markReplaced(id: string, replacedBy: string, at: Date): Promise<boolean>;
  /** Revokes one session; already revoked sessions keep their original `revokedAt`. */
  revoke(id: string, at: Date): Promise<void>;
  revokeFamily(familyId: string, at: Date): Promise<void>;
  revokeAllForUser(userId: string, at: Date): Promise<void>;
  /** True while some session of the family is unrevoked and within the idle limit at `now`. */
  isFamilyLive(familyId: string, now: Date): Promise<boolean>;
  /** Families still usable at `now` under `credentialsVersion`, the latest used first. */
  listLiveFamilies(userId: string, credentialsVersion: number, now: Date): Promise<LiveFamily[]>;
  /** Resolves false, changing nothing, when the user has no unrevoked session in that family. */
  revokeFamilyOfUser(userId: string, familyId: string, at: Date): Promise<boolean>;
  revokeOtherFamilies(userId: string, keepFamilyId: string, at: Date): Promise<void>;
}
