import { formatMoney } from '@pesly/shared';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { catalogs } from './support/catalogs';
import { resetAttemptLimits } from './support/database';
import { addGhostMember, createGroup, signedInUser } from './support/groups';
import {
  api,
  expectNoHorizontalScroll,
  groupExpenses,
  rawApi,
  type ServerExpense,
} from './support/movement-to-group';

const es = catalogs.es;
const t = es.creditCards.expenses;
const send = es.movements.sendToGroup;
const SEND = new RegExp(`^${es.movements.list.actions.sendToGroup}`);

test.use({ locale: 'es-AR', timezoneId: 'America/Cordoba' });
test.describe.configure({ timeout: 180_000 });

test.beforeEach(async () => {
  await resetAttemptLimits();
});

interface Statement {
  id: string;
  period: string;
  status: string;
  totals: { ARS: string; USD: string };
  payments: { ARS: { status: string } } | null;
}

const WIDTHS = [320, 360, 390, 1440];
const SHOES = 'Zapatillas de Bruno edición limitada con envío a domicilio incluido';
const SHOES_AMOUNT = '234567890';
const TICKET = 'Pasaje de Bruno';
const TICKET_AMOUNT = '123456789';

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

const statementsOf = async (page: Page, cardId: string) =>
  (await api<{ items: Statement[] }>(page, 'GET', `/credit-cards/${cardId}/statements`)).items;

/**
 * A card whose last statement is closed and paid, with a purchase of somebody else in pesos, one in
 * dollars, the installment 5 of 12 of a fridge and a refund; and an open one with a purchase that
 * says nothing.
 */
async function cardWithStatements(page: Page): Promise<string> {
  const categories = await api<{ items: { id: string; kind: string }[] }>(
    page,
    'GET',
    '/categories',
  );
  const categoryId = categories.items.find((item) => item.kind === 'expense')?.id;
  const closing = daysAgo(8);
  const card = await api<{ id: string }>(page, 'POST', '/credit-cards', {
    name: 'Visa',
    closingDay: Number(closing.slice(8)),
    dueDay: Number(daysAgo(2).slice(8)),
  });
  const line = {
    voucher: null,
    installmentNumber: null,
    installmentCount: null,
    date: daysAgo(12),
  };
  await api(page, 'POST', `/credit-cards/${card.id}/statement-imports`, {
    closingDate: closing,
    dueDate: daysAgo(2),
    categoryId,
    lines: [
      { ...line, description: SHOES, currency: 'ARS', kind: 'purchase', amount: SHOES_AMOUNT },
      { ...line, description: TICKET, currency: 'USD', kind: 'purchase', amount: TICKET_AMOUNT },
      { ...line, description: 'Devolución', currency: 'ARS', kind: 'refund', amount: '100000' },
      {
        ...line,
        date: daysAgo(130),
        description: 'Heladera',
        currency: 'ARS',
        kind: 'purchase',
        amount: '10000000',
        installmentNumber: 5,
        installmentCount: 12,
      },
    ],
  });
  const closed = (await statementsOf(page, card.id)).find((item) => item.status === 'closed');
  await api(page, 'POST', `/credit-cards/${card.id}/statements/${closed?.id ?? ''}/settle`);
  await api(page, 'POST', `/credit-cards/${card.id}/expenses`, {
    currency: 'ARS',
    categoryId,
    amount: '4500000',
    occurredAt: new Date(Date.now() - 60_000).toISOString(),
    rate: { source: 'automatic' },
  });
  return card.id;
}

/** Opens the expenses of the newest statement with that badge, and answers their list. */
async function openExpenses(page: Page, status: string): Promise<Locator> {
  const statement = page
    .getByRole('listitem')
    .filter({ has: page.getByText(status, { exact: true }) })
    .first();
  await statement.getByRole('button', { name: new RegExp(`^${t.toggle}`) }).click();
  const list = statement.getByRole('list');
  await expect(list).toBeVisible();
  return list;
}

const row = (list: Locator, text: string) => list.getByRole('listitem').filter({ hasText: text });

test('from a paid statement, purchases of somebody else go to the group as their whole debt, and the card does not change', async ({
  page,
}) => {
  await signedInUser(page, 'statement-to-group');
  const groupId = await createGroup(page, 'Casa');
  await addGhostMember(page, 'Bruno');
  const cardId = await cardWithStatements(page);
  const before = await statementsOf(page, cardId);
  const accounts = () => api<{ debtTotals: unknown }>(page, 'GET', '/accounts');
  const debt = (await accounts()).debtTotals;
  expect(before.find((item) => item.status === 'closed')?.payments?.ARS.status).toBe('paid');

  await page.goto(`/es/cards/${cardId}`);
  let closed = await openExpenses(page, es.creditCards.detail.closed);

  // What each thing is.
  await expect(row(closed, 'Heladera')).toContainText('Cuota 5 de 12');
  await expect(row(closed, 'Devolución').getByRole('link')).toHaveCount(0);
  await expect(row(closed, SHOES)).toContainText(t.onlyYours);

  // The same flow as a recent purchase, and one tap says that Bruno owes all of it.
  for (const description of [SHOES, TICKET]) {
    await row(closed, description).getByRole('link', { name: SEND }).click();
    await page.getByRole('button', { name: send.splitWhole.replace('{name}', 'Bruno') }).click();
    await page.getByRole('button', { name: send.confirm }).click();
    await expect(page).toHaveURL(new RegExp(`/es/groups/${groupId}/expenses$`));

    await page.goto(`/es/cards/${cardId}`);
    closed = await openExpenses(page, es.creditCards.detail.closed);
    await expect(row(closed, description)).toContainText(
      es.movements.list.inGroup.replace('{name}', 'Casa'),
    );
    await expect(row(closed, description).getByRole('link', { name: SEND })).toHaveCount(0);
  }

  const sent = (await groupExpenses(page, groupId)) as (ServerExpense & { currency: string })[];
  expect(sent.map((item) => [item.currency, item.amount, item.shares.length]).sort()).toEqual([
    ['ARS', SHOES_AMOUNT, 1],
    ['USD', TICKET_AMOUNT, 1],
  ]);
  expect(sent.every((item) => item.shares[0]?.amount === item.amount)).toBe(true);
  // The total, the payment and the debt are what they were.
  expect(await statementsOf(page, cardId)).toEqual(before);
  expect((await accounts()).debtTotals).toEqual(debt);

  // Sending it again is refused by the server too.
  const again = await rawApi(page, 'POST', `/groups/${groupId}/expenses/from-movement`, {
    movementId: sent[0]?.payerMovementId,
    split: { mode: 'equal', memberIds: [sent[0]?.shares[0]?.memberId] },
  });
  expect(again.status).toBe(409);

  await row(closed, SHOES).getByRole('link', { name: 'Casa' }).click();
  await expect(page).toHaveURL(new RegExp(`/es/groups/${groupId}/expenses$`));
});

const SOFA = 'Sillón de tres cuerpos con chaise longue';
const INSTALLMENTS = [
  { description: SOFA, amount: 57_000_000n, number: 2, count: 6 },
  { description: 'Lavarropas', amount: 123_456_789n, number: 11, count: 12 },
  { description: 'Notebook', amount: 250_000_000n, number: 1, count: 3 },
];

const pesos = (minor: bigint) => formatMoney(minor, 'ARS', 'es');

test('one installment goes to the group with exact amounts, and the figures move only while its statement is paid', async ({
  page,
}) => {
  await signedInUser(page, 'installment-to-group');
  const groupId = await createGroup(page, 'Casa');
  await addGhostMember(page, 'Bruno');
  const categories = await api<{ items: { id: string; kind: string }[] }>(
    page,
    'GET',
    '/categories',
  );
  const closing = daysAgo(8);
  const card = await api<{ id: string }>(page, 'POST', '/credit-cards', {
    name: 'Visa',
    closingDay: Number(closing.slice(8)),
    dueDay: Number(daysAgo(2).slice(8)),
  });
  await api(page, 'POST', `/credit-cards/${card.id}/statement-imports`, {
    closingDate: closing,
    dueDate: daysAgo(2),
    categoryId: categories.items.find((item) => item.kind === 'expense')?.id,
    lines: INSTALLMENTS.map((item) => ({
      voucher: null,
      date: daysAgo(12 + 30 * (item.number - 1)),
      description: item.description,
      currency: 'ARS',
      kind: 'purchase',
      amount: String(item.amount),
      installmentNumber: item.number,
      installmentCount: item.count,
    })),
  });
  const figures = async () => {
    await page.goto('/es/reports/income-expenses');
    const main = page.getByRole('main');
    await expect(
      main.getByRole('list', { name: es.reports.incomeExpenses.listName }),
    ).toBeVisible();
    return main.innerText();
  };
  const before = await figures();
  expect(before).not.toContain(es.groupMoney.paidForOthers);

  // Every installment has its own button, and the form says which one it is.
  await page.goto(`/es/cards/${card.id}`);
  let list = await openExpenses(page, es.creditCards.detail.closed);
  for (const item of INSTALLMENTS) {
    await expect(row(list, item.description).getByRole('link', { name: SEND })).toHaveCount(1);
  }
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await expectNoHorizontalScroll(page);
  }
  await row(list, SOFA).getByRole('link', { name: SEND }).click();
  const summary = page.getByText(`${SOFA}, cuota 2 de 6: ${pesos(57_000_000n)}`);
  await expect(summary).toBeVisible();
  await page.getByRole('button', { name: send.changeSplit }).click();
  await page.getByText(es.groups.split.modes.exact, { exact: true }).click();
  const amounts = page.getByLabel(/^Monto de /);
  await expect(amounts).toHaveCount(2);
  const ofBruno = page.getByLabel(es.groups.split.exact.field.replace('{name}', 'Bruno'));
  for (const field of await amounts.all()) await field.fill('190000');
  // Amounts that do not add up cannot be sent.
  await expect(page.getByRole('button', { name: send.confirm })).toBeDisabled();
  await ofBruno.fill('380000');
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await expect(summary).toBeVisible();
    await expectNoHorizontalScroll(page);
  }
  await page.getByRole('button', { name: send.confirm }).click();

  // Back on the same statement, open, ready for the next installment.
  await expect(page).toHaveURL(new RegExp(`/es/cards/${card.id}\\?statement=`));
  list = page.getByRole('list', { name: /^Gastos de / });
  const waiting = t.sharedWaiting.replace('{others}', pesos(38_000_000n));
  await expect(row(list, SOFA)).toContainText(waiting);
  await expect(row(list, SOFA).getByRole('link', { name: SEND })).toHaveCount(0);
  await expect(row(list, 'Notebook').getByRole('link', { name: SEND })).toHaveCount(1);
  const sent = await groupExpenses(page, groupId);
  expect(sent.map((item) => item.amount)).toEqual(['57000000']);
  expect(sent[0]?.shares.map((share) => share.amount).sort()).toEqual(['19000000', '38000000']);
  expect(await figures()).toBe(before);

  // Paying the statement moves Bruno's part; undoing the payment puts it back.
  await page.goto(`/es/cards/${card.id}`);
  await page
    .getByRole('button', { name: /^Marcar .* como ya pagado$/ })
    .first()
    .click();
  await page.getByRole('button', { name: es.creditCards.detail.settleSubmit, exact: true }).click();
  await expect(page.getByText(es.creditCards.detail.paymentStatus.paid).first()).toBeVisible();
  list = await openExpenses(page, es.creditCards.detail.closed);
  await expect(row(list, SOFA)).toContainText(
    t.sharedPaid.replace('{own}', pesos(19_000_000n)).replace('{others}', pesos(38_000_000n)),
  );
  const paid = await figures();
  expect(paid).toContain(es.groupMoney.paidForOthers);
  expect(paid).toContain(pesos(38_000_000n));
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await expectNoHorizontalScroll(page);
  }

  await page.goto(`/es/cards/${card.id}`);
  await page
    .getByRole('button', { name: new RegExp(`^${es.creditCards.detail.undo.ars}`) })
    .click();
  await page.getByRole('button', { name: es.creditCards.detail.undo.submit, exact: true }).click();
  list = await openExpenses(page, es.creditCards.detail.closed);
  await expect(row(list, SOFA)).toContainText(waiting);
  expect(await figures()).toBe(before);
});

test('an expense with nothing written says so and can be completed, by keyboard, at every width', async ({
  page,
}) => {
  await signedInUser(page, 'statement-rows');
  await createGroup(page, 'Vacaciones de la familia en la costa atlántica 27');
  const cardId = await cardWithStatements(page);

  await page.goto(`/es/cards/${cardId}`);
  const toggle = page.getByRole('button', { name: new RegExp(`^${t.toggle}`) }).first();
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const open = page.getByRole('list', { name: /^Gastos de / });
  await expect(row(open, t.untitled)).toBeVisible();

  const closed = await openExpenses(page, es.creditCards.detail.closed);
  await expect(row(closed, SHOES)).toBeVisible();
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await expectNoHorizontalScroll(page);
  }

  await row(open, t.untitled)
    .first()
    .getByRole('link', { name: new RegExp(`^${t.describe}`) })
    .press('Enter');
  await expect(page).toHaveURL(/\/es\/movements\/edit\?id=/);
});

test('an installment leads to its purchase on the same page', async ({ page }) => {
  await signedInUser(page, 'statement-installment');
  const cardId = await cardWithStatements(page);
  await page.goto(`/es/cards/${cardId}`);
  const closed = await openExpenses(page, es.creditCards.detail.closed);
  await row(closed, 'Heladera')
    .getByRole('link', { name: new RegExp(`^${t.seePurchase}`) })
    .click();
  await expect(page.locator('[id^="purchase-"][aria-current="true"]')).toBeFocused();
});
