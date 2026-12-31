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

/** Unfolds the filters of the movement list; on a wide screen they are open from the start. */
export async function openMovementFilters(page: Page): Promise<void> {
  const details = page.locator('details').filter({
    has: page.locator('summary', { hasText: es.movements.filters.title }),
  });
  if ((await details.getAttribute('open')) === null) {
    await details.locator('summary').click();
  }
}

/** Fills the date of the new-movement form, unfolding its "When" row first when it is folded. */
export async function fillWhen(page: Page, value: string): Promise<void> {
  const field = page.getByLabel(es.movements.fields.occurredAt, { exact: true });
  if (!(await field.isVisible())) {
    await page.getByRole('button', { name: es.movements.fields.when }).click();
  }
  await field.fill(value);
}
