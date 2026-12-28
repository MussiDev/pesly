import type { Page } from '@playwright/test';
import { removeDefaultAccount } from './database';

/**
 * Right after verifying a new user: drops the default account and the first-expense landing, so a
 * spec about something else signs in to the home screen with no accounts. Onboarding itself is
 * covered by `onboarding.spec.ts`.
 */
export async function resetNewUserDefaults(page: Page, email: string): Promise<void> {
  await removeDefaultAccount(email);
  await page.evaluate(() => {
    window.localStorage.removeItem('pesly.firstExpense');
  });
}
