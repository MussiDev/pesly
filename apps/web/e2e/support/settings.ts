import type { Page } from '@playwright/test';
import { catalogs } from './catalogs';

const es = catalogs.es;

/** From any signed-in page: the settings of the side menu, then one of its tabs. */
export async function openSettingsTab(page: Page, tab: string): Promise<void> {
  await page.getByRole('link', { name: es.app.nav.settings, exact: true }).click();
  await page
    .getByRole('navigation', { name: es.app.nav.settings, exact: true })
    .getByRole('link', { name: tab, exact: true })
    .click();
}
