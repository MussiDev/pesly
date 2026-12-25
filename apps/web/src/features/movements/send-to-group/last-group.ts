/** Where this device remembers the group a movement was last sent to, per user. */
const KEY_PREFIX = 'pesly.lastSendGroup.';

/** Blocked storage (private mode) only means no group is remembered. */
export function readLastSendGroup(userId: string | undefined): string | undefined {
  if (userId === undefined) return undefined;
  try {
    return window.localStorage.getItem(`${KEY_PREFIX}${userId}`) ?? undefined;
  } catch {
    return undefined;
  }
}

export function writeLastSendGroup(userId: string | undefined, groupId: string): void {
  if (userId === undefined) return;
  try {
    window.localStorage.setItem(`${KEY_PREFIX}${userId}`, groupId);
  } catch {
    // Not remembering the group only costs a tap next time.
  }
}
