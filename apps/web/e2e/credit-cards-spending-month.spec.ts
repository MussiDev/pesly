import { DEFAULT_CATEGORIES, defaultCategoryName } from '@pesly/shared';
import { expect, test, type Page } from '@playwright/test';
import { createBudget } from './support/budgets';
import { catalogs } from './support/catalogs';
import { chooseCategory } from './support/movement-type';
import { moveFirstStatementDueToThisMonth, resetAttemptLimits } from './support/database';
import { ars } from './support/group-expenses';
import { emailLink } from './support/mailpit';
import { chooseSegmentValue } from './support/segmented';
import { resetNewUserDefaults } from './support/onboarding';

const PASSWORD = 'correct horse battery staple';
const es = catalogs.es;
const t = es.creditCards;
const accountsT = es.accounts;

test.use({ locale: 'es-AR', timezoneId: 'America/Cordoba' });

/** A fresh address per test: the e2e database and the Mailpit inbox persist across runs. */
function uniqueEmail(label: string): string {
  return `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@e2e.argent.test`;
}

async function signedInUser(page: Page, label: string): Promise<string> {
  const email = uniqueEmail(label);
  await page.goto('/es/register');
  await page.getByLabel(es.auth.fields.displayName).fill('Ana Pérez');
  await page.getByLabel(es.auth.fields.email).fill(email);
  await page.getByLabel(es.auth.fields.password).fill(PASSWORD);
  await page.getByRole('button', { name: es.auth.register.submit }).click();
  await expect(page.getByRole('heading', { name: es.auth.checkYourEmail.title })).toBeVisible();
  await page.goto((await emailLink(email, 'verify-email')).toString());
  await expect(
    page.getByRole('heading', { name: es.auth.verifyEmail.verifiedTitle }),
  ).toBeVisible();
  await resetNewUserDefaults(page, email);
  await page.goto('/es/sign-in');
  await page.getByLabel(es.auth.fields.email).fill(email);
  await page.getByLabel(es.auth.fields.password).fill(PASSWORD);
  await page.getByRole('button', { name: es.auth.signIn.submit }).click();
  await expect(page).toHaveURL(/\/es$/);
  return email;
}

const EXPENSE_CATEGORY = (() => {
  const entry = DEFAULT_CATEGORIES.find(
    (item) => item.kind === 'expense' && item.parentKey === null,
  );
  if (entry === undefined) throw new Error('No default expense category');
  return defaultCategoryName(entry.key, 'es');
})();

test.beforeEach(async () => {
  await resetAttemptLimits();
});

async function createBank(page: Page): Promise<void> {
  await page.goto('/es/accounts/new');
  await page.getByLabel(accountsT.fields.name).fill('Banco');
  await page
    .getByLabel(accountsT.fields.type)
    .selectOption({ label: accountsT.types.bank_account });
  await chooseSegmentValue(page, accountsT.fields.currency, 'ARS');
  await page.getByRole('button', { name: accountsT.form.submit }).click();
  await expect(page.getByRole('listitem', { name: 'Banco', exact: true })).toBeVisible();
}

/** Creates the "Visa" card (closing day 24, due day 5) and returns its id from the list link. */
async function createVisa(page: Page): Promise<string> {
  await page.goto('/es/cards/new');
  await page.getByLabel(t.form.name).fill('Visa');
  await page.getByLabel(t.form.closingDay).fill('24');
  await page.getByLabel(t.form.dueDay).fill('5');
  await page.getByRole('button', { name: t.form.submit }).click();
  await expect(page).toHaveURL(/\/es\/cards$/);
  const href = await page
    .getByRole('listitem', { name: 'Visa', exact: true })
    .getByRole('link')
    .getAttribute('href');
  const id = /\/cards\/([^/?#]+)/.exec(href ?? '')?.[1];
  if (id === undefined) throw new Error(`No card id in the link: ${String(href)}`);
  return id;
}

async function spend(page: Page, cardId: string, amount: string): Promise<void> {
  await page.goto(`/es/cards/${cardId}/expense`);
  await chooseSegmentValue(page, t.expense.fields.currency, 'ARS');
  await page.getByLabel(t.expense.fields.amount, { exact: true }).fill(amount);
  await chooseCategory(page, t.expense.fields.category, EXPENSE_CATEGORY);
  await page.getByRole('button', { name: t.expense.submit }).click();
  await expect(page).toHaveURL(new RegExp(`/es/cards/${cardId}$`));
}

async function buyInInstallments(
  page: Page,
  cardId: string,
  amount: string,
  count: string,
): Promise<void> {
  await page.goto(`/es/cards/${cardId}/installments/new`);
  await page.getByLabel(t.installments.fields.amount, { exact: true }).fill(amount);
  await page.getByLabel(t.installments.fields.installments, { exact: true }).fill(count);
  await chooseCategory(page, t.installments.fields.category, EXPENSE_CATEGORY);
  await page.getByRole('button', { name: t.installments.submit }).click();
  await expect(page).toHaveURL(new RegExp(`/es/cards/${cardId}$`));
}

const note = es.cardPurchasesNote.text;

test('a card purchase counts as spent on its date, and its statement as money to pay (P-08)', async ({
  page,
}) => {
  const email = await signedInUser(page, 'card-spending-month');
  await createBank(page);
  const cardId = await createVisa(page);
  await spend(page, cardId, '30.000,00');

  // Bought today, due in a later month: it is already spent this month, and not yet to pay.
  await page.goto('/es/reports/categories');
  await expect(page.getByText(es.reports.states.emptyTitle)).toHaveCount(0);
  await expect(page.getByText(/\$\s30\.000/).first()).toBeVisible();
  await page.goto('/es');
  await expect(page.getByText(note)).toBeVisible();
  await expect(page.getByText(es.dashboard.month.pendingCard.reason)).toHaveCount(0);

  // Once the statement is due this month it is money to pay, and what was spent does not move.
  await moveFirstStatementDueToThisMonth(email, 'Visa');
  await page.goto('/es');
  await expect(page.getByText(es.dashboard.month.pendingCard.reason)).toBeVisible();
  await expect(page.getByText(/\$\s30\.000/).first()).toBeVisible();
});

test('a budget counts a card purchase in the month of the purchase (P-08)', async ({ page }) => {
  await signedInUser(page, 'card-budget-month');
  await createBank(page);
  const cardId = await createVisa(page);
  await spend(page, cardId, '30.000,00');
  await createBudget(page, {
    name: 'Tarjeta',
    amount: '100000,00',
    categories: [EXPENSE_CATEGORY],
  });

  await page.goto('/es/budgets');
  await expect(page.getByRole('listitem', { name: 'Tarjeta' })).toContainText(
    `${ars(3000000n)} de ${ars(10000000n)}`,
  );
  await expect(page.getByText(note)).toBeVisible();

  // The detail screen carries the same figure and the same note.
  await page.getByRole('listitem', { name: 'Tarjeta' }).getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tarjeta' })).toBeVisible();
  await expect(page.getByText(`${ars(3000000n)} de ${ars(10000000n)}`)).toBeVisible();
  await expect(page.getByText(note)).toBeVisible();
});

test('the movement list shows an installment purchase the total counts (P-08)', async ({
  page,
}) => {
  await signedInUser(page, 'card-list-installments');
  await createBank(page);
  const cardId = await createVisa(page);
  await spend(page, cardId, '30.000,00');
  await buyInInstallments(page, cardId, '120.000,00', '6');

  await page.goto('/es/movements');
  const row = page.getByRole('link', { name: /Compra en 6 cuotas/ });
  await expect(row).toContainText('Visa');
  await expect(row).toContainText(ars(12000000n));
  await expect(page.getByText(ars(15000000n)).first()).toBeVisible();

  await row.click();
  await expect(page).toHaveURL(new RegExp(`/es/cards/${cardId}#purchase-`));
  await expect(page.locator('[role="row"][aria-current="true"]')).toContainText(ars(12000000n));
});
