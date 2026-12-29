import { groupTokenSchema } from '@pesly/shared';
import type { GroupLinkKind } from './group-link';
import { takeFragmentToken } from './take-fragment-token';

export const INVITATION_STORAGE_KEY = 'pesly.pendingInvitation';

/** Short on purpose: long enough to create an account and confirm the email, no longer. */
const TTL_MS = 60 * 60 * 1000;

export interface PendingInvitation {
  kind: GroupLinkKind;
  token: string;
}

const KINDS: readonly GroupLinkKind[] = ['join', 'claim'];

/** The kind of the group link page `pathname` (without locale) is, if it is one. */
export function invitationKindOf(pathname: string | null): GroupLinkKind | null {
  return KINDS.find((kind) => pathname === `/groups/${kind}`) ?? null;
}

/**
 * The invitation waits on this device only: `localStorage`, so the tab the verification email opens
 * sees it too. Another browser or device does not; there the link has to be opened again. Blocked
 * storage (private mode) means the same.
 */
export function savePendingInvitation(kind: GroupLinkKind, token: string, now = Date.now()): void {
  if (!groupTokenSchema.safeParse(token).success) return;
  try {
    window.localStorage.setItem(
      INVITATION_STORAGE_KEY,
      JSON.stringify({ kind, token, expiresAt: now + TTL_MS }),
    );
  } catch {
    // Blocked storage: the person opens the link again after signing in.
  }
}

export function clearPendingInvitation(): void {
  try {
    window.localStorage.removeItem(INVITATION_STORAGE_KEY);
  } catch {
    // Blocked storage holds nothing to remove.
  }
}

function parse(raw: string, now: number): PendingInvitation | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { kind, token, expiresAt } = value as Record<string, unknown>;
  const known = KINDS.find((item) => item === kind);
  const parsed = groupTokenSchema.safeParse(token);
  if (known === undefined || !parsed.success) return null;
  if (typeof expiresAt !== 'number' || now >= expiresAt) return null;
  return { kind: known, token: parsed.data };
}

/** The invitation still waiting; an expired or unreadable one is removed. */
export function readPendingInvitation(now = Date.now()): PendingInvitation | null {
  try {
    const raw = window.localStorage.getItem(INVITATION_STORAGE_KEY);
    if (raw === null) return null;
    const pending = parse(raw, now);
    if (pending === null) clearPendingInvitation();
    return pending;
  } catch {
    return null;
  }
}

/** Takes the token out of the address before a redirect would lose it. */
export function keepInvitationFromAddress(kind: GroupLinkKind | null): void {
  if (kind === null) return;
  const token = takeFragmentToken();
  if (token !== null) savePendingInvitation(kind, token);
}
