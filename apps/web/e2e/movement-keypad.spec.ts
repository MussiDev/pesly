import { expect, test, type Page } from '@playwright/test';
import { registerAndVerify, signIn, uniqueEmail } from './support/accounts';
import { catalogs } from './support/catalogs';
import { resetAttemptLimits } from './support/database';

const es = catalogs.es;

test.use({ locale: 'es-AR', timezoneId: 'America/Cordoba' });

test.beforeEach(async () => {
  await resetAttemptLimits();
});

/** A new user keeps the default cash account: without one there is no movement form. */
async function openNewExpense(page: Page): Promise<void> {
  const email = uniqueEmail('keypad');
  await registerAndVerify(page, email, 'Ana Pérez', { keepDefaults: true });
  await signIn(page, email);
  await page.waitForURL(/\/es(\/movements\/new.*)?$/);
  await page.goto('/es/movements/new?type=expense');
}

async function expectInReach(page: Page, name: string): Promise<void> {
  const button = page.getByRole('button', { name, exact: true });
  await expect(button).toBeInViewport({ ratio: 1 });
}

for (const height of [844, 664]) {
  test(`the whole keypad and the save button are in reach at 390x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height });
    await openNewExpense(page);

    const keys = page.getByRole('group', { name: es.movements.keypad.label }).getByRole('button');
    const save = page.getByRole('button', { name: es.movements.form.submit });
    await expect(keys).toHaveCount(12);

    // In the viewport and not covered: what is at the centre of each button is that button.
    for (const button of [...(await keys.all()), save]) {
      await expect(button).toBeInViewport({ ratio: 1 });
      const uncovered = await button.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return top !== null && element.contains(top);
      });
      expect(uncovered).toBe(true);
    }
  });
}

test('on a desktop there is no keypad and the save button is on screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openNewExpense(page);

  await expect(page.getByRole('button', { name: es.movements.form.submit })).toBeVisible();
  await expect(page.getByRole('group', { name: es.movements.keypad.label })).toBeHidden();
  await expectInReach(page, es.movements.form.submit);
});
