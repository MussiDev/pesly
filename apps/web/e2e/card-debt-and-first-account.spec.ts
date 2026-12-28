import { formatMoney, todayInTimeZone } from '@pesly/shared';
import { expect, test, type Page } from '@playwright/test';
import { registerAndVerify, signIn, uniqueEmail } from './support/accounts';
import { catalogs } from './support/catalogs';
import { resetAttemptLimits } from './support/database';
import { chooseCategory } from './support/movement-type';

const es = catalogs.es;
const SIZES = [
  { width: 390, height: 664 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];
/** $ 120,000 in 12 installments. */
const TOTAL = formatMoney(12_000_000n, 'ARS', 'es');

test.use({ locale: 'es-AR', timezoneId: 'America/Cordoba' });

test.beforeEach(async () => {
  await resetAttemptLimits();
});

/** A new user whose default account was removed: nobody to charge a movement to. */
async function signedInWithoutAccounts(page: Page, label: string): Promise<void> {
  const email = uniqueEmail(label);
  await registerAndVerify(page, email);
  await signIn(page, email);
  await expect(page).toHaveURL(/\/es$/);
}

async function shot(page: Page, name: string): Promise<void> {
  const directory = process.env.UIUX_CAPTURE_DIR;
  if (directory === undefined) return;
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({
      path: `${directory}/uiux-despues-${name}-${String(width)}x${String(height)}-${colorScheme}.png`,
    });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

for (const size of SIZES) {
  const label = `${String(size.width)}x${String(size.height)}`;

  test(`a person without accounts creates one and returns to the expense at ${label}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await signedInWithoutAccounts(page, 'first-account');

    await page.goto('/es/movements/new?type=expense');
    await expect(page.getByRole('heading', { name: es.movements.noAccount.title })).toBeVisible();
    await shot(page, 'A4');
    await page.getByRole('link', { name: es.movements.noAccount.action }).click();
    await page.getByLabel(es.accounts.fields.name).fill('Caja');
    await page.getByLabel(es.accounts.fields.type).selectOption('cash');
    await page.getByRole('radio', { name: 'ARS' }).check({ force: true });
    await page.getByRole('button', { name: es.accounts.form.submit }).click();

    await expect(page).toHaveURL(/\/es\/movements\/new\?type=expense$/);
    await expect(page.getByRole('button', { name: es.movements.form.submit })).toBeVisible();
    await shot(page, 'A1');
  });

  test(`a card owes every installment on the card and in my money at ${label}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await signedInWithoutAccounts(page, 'card-debt');
    await page.goto('/es/cards/new');
    await page.getByLabel(es.creditCards.form.name).fill('Visa');
    await page.getByLabel(es.creditCards.form.closingDay).fill('24');
    await page.getByLabel(es.creditCards.form.dueDay).fill('5');
    await page.getByRole('button', { name: es.creditCards.form.submit }).click();
    await expect(page).toHaveURL(/\/es\/cards$/);
    const href = await page
      .getByRole('listitem', { name: 'Visa', exact: true })
      .getByRole('link')
      .first()
      .getAttribute('href');
    const cardPath = String(href);

    const { installments } = es.creditCards;
    await page.goto(`${cardPath}/installments/new`);
    await page.getByLabel(installments.fields.amount, { exact: true }).fill('120.000,00');
    await page.getByLabel(installments.fields.installments, { exact: true }).fill('12');
    await page.getByRole('button', { name: installments.fields.purchasedOn }).click();
    await page
      .getByLabel(installments.fields.purchasedOn, { exact: true })
      .fill(todayInTimeZone(new Date(), 'America/Argentina/Buenos_Aires'));
    await chooseCategory(page, installments.fields.category, 'Comida');
    await page.getByRole('button', { name: installments.submit }).click();

    await expect(page).toHaveURL(new RegExp(`${cardPath}$`));
    const total = page.getByText(es.creditCards.detail.totalDebt, { exact: true }).locator('..');
    await expect(total).toContainText(TOTAL);
    await shot(page, 'A3-tarjeta');

    await page.goto('/es/money');
    const card = page.getByRole('listitem', { name: 'Visa', exact: true }).last();
    await expect(card).toContainText(es.creditCards.list.totalDebt);
    await expect(card).toContainText(TOTAL);
    // Accounts minus cards subtracts the whole debt, future installments included.
    await expect(page.getByRole('main')).toContainText(formatMoney(-12_000_000n, 'ARS', 'es'));
    await shot(page, 'A3-mi-plata');

    await page.goto('/es/accounts');
    await expect(page.getByText(es.accounts.debt.includesInstallments)).toBeVisible();
    await shot(page, 'A3-cuentas');
  });
}
