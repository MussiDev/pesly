import type { Page } from '@playwright/test';
import { catalogs } from './catalogs';

const { es } = catalogs;

/**
 * Unfolds the new-movement form's "More details" (exchange rate, note and tags) when it is folded.
 * It opens by itself when the stored rate needs attention, so this is a no-op then.
 */
export async function openMoreDetails(page: Page): Promise<void> {
  const details = page.locator('details').filter({
    has: page.locator('summary', { hasText: es.movements.form.moreDetails }),
  });
  if ((await details.getAttribute('open')) === null) {
    await details.locator('summary').click();
  }
}
