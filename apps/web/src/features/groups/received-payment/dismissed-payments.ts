/** The received payments this person answered "not now" for, on this device. */
const KEY_PREFIX = 'pesly.dismissedPaymentAccounts.';
/** More than a month of payments: the prompt never looks further back. */
const KEPT = 100;

/** Blocked storage (private mode) only means the prompt shows again. */
export function readDismissedPayments(userId: string | undefined): string[] {
  if (userId === undefined) return [];
  try {
    const stored: unknown = JSON.parse(
      window.localStorage.getItem(`${KEY_PREFIX}${userId}`) ?? '[]',
    );
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function dismissPayment(userId: string | undefined, settlementId: string): void {
  if (userId === undefined) return;
  const others = readDismissedPayments(userId).filter((id) => id !== settlementId);
  try {
    window.localStorage.setItem(
      `${KEY_PREFIX}${userId}`,
      JSON.stringify([settlementId, ...others].slice(0, KEPT)),
    );
  } catch {
    // Not remembering it only costs a tap next time.
  }
}
