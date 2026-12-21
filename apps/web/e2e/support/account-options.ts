import type { Locator } from '@playwright/test';

/** Unfolds the options of one account row, where its setting and actions live; returns the row. */
export async function openAccountOptions(row: Locator): Promise<Locator> {
  const details = row.locator('[data-slot="account-options"]');
  const open = await details.evaluate((element) => (element as HTMLDetailsElement).open);
  if (!open) await details.locator('summary').click();
  return row;
}
