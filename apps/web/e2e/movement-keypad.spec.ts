import { expect, test } from '@playwright/test';
import { registerAndVerify, signIn, uniqueEmail } from './support/accounts';
import { catalogs } from './support/catalogs';

const es = catalogs.es;

test.use({ locale: 'es-AR', timezoneId: 'America/Cordoba' });

for (const height of [844, 664]) {
  test(`the whole keypad and the save button are in reach at 390x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height });
    const email = uniqueEmail('keypad');
    await registerAndVerify(page, email);
    await signIn(page, email);
    await page.waitForURL(/\/es$/);
    await page.goto('/es/movements/new?type=expense');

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
