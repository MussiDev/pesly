/**
 * Marks this device after an email is verified, so the sign-in that follows lands on the first
 * expense instead of the home screen (P-07). Read once. With blocked storage, or when the email is
 * verified on another device, sign-in lands on the home screen, whose first steps link there.
 */
const KEY = 'pesly.firstExpense';

export const FIRST_EXPENSE_PATH = '/movements/new?type=expense';

export function markFirstExpense(): void {
  try {
    window.localStorage.setItem(KEY, '1');
  } catch {
    // Blocked storage: the home screen guides there.
  }
}

/** The path to open after this sign-in, once. */
export function takeFirstExpensePath(): string | undefined {
  try {
    if (window.localStorage.getItem(KEY) === null) return undefined;
    window.localStorage.removeItem(KEY);
    return FIRST_EXPENSE_PATH;
  } catch {
    return undefined;
  }
}
