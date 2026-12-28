import { formatMoney } from '@pesly/shared';
import { expect, test } from '@playwright/test';
import { registerAndVerify, signIn, uniqueEmail } from './support/accounts';
import { catalogs } from './support/catalogs';
import { movementsOf, resetAttemptLimits } from './support/database';
import { chooseFirstCategory } from './support/movement-type';

const es = catalogs.es;

test.use({ locale: 'es-AR', timezoneId: 'America/Cordoba' });

test.beforeEach(async () => {
  await resetAttemptLimits();
});

for (const [label, viewport] of [
  ['phone', { width: 390, height: 844 }],
  ['desktop', { width: 1280, height: 800 }],
] as const) {
  test(`a new user records the first expense without creating an account, ${label} (P-07)`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const email = uniqueEmail('onboarding');
    await registerAndVerify(page, email, 'Ana Pérez', { keepDefaults: true });
    await signIn(page, email);

    await expect(page).toHaveURL(/\/es\/movements\/new\?type=expense$/);
    await page.getByLabel(es.movements.fields.amount, { exact: true }).fill('1500');
    await chooseFirstCategory(page, es.movements.fields.category);
    await page.getByRole('button', { name: es.movements.form.submit }).click();
    await expect(page.getByText(formatMoney(150000n, 'ARS', 'es')).first()).toBeVisible();
    expect(await movementsOf(email)).toHaveLength(1);

    // The detour happens once: the next sign-in opens the home screen.
    await page.goto('/es');
    await expect(page.getByRole('heading', { name: es.dashboard.firstSteps.title })).toHaveCount(0);
  });
}
