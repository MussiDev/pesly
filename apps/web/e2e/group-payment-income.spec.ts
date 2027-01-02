import { formatMoney } from '@pesly/shared';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { catalogs } from './support/catalogs';
import { resetAttemptLimits } from './support/database';
import {
  groupFacts,
  seedSettlement,
  sharedGroup,
  type GroupFacts,
} from './support/group-settlements';
import { scrollsHorizontally, signedInUser } from './support/groups';
import { accountBalance } from './support/movement-to-group';

const t = catalogs.es.groups.receivedPayment;
const list = catalogs.es.movements.list;

const ANA = 'Ana Pérez';
const BRUNO = 'Maximiliano Alejandro Fernández Etcheverry';
const GROUP = 'Departamento de Palermo y vacaciones en la costa';
const PESOS = 345678950n;
const DOLLARS = 1234567n;
const WIDTHS = [320, 360, 390, 1440];

test.use({ locale: 'es-AR', timezoneId: 'America/Cordoba' });
test.describe.configure({ timeout: 180_000 });

test.beforeEach(async () => {
  await resetAttemptLimits();
});

const money = (minor: bigint, currency: 'ARS' | 'USD') => formatMoney(minor, currency, 'es');

interface Pair {
  ana: Page;
  bruno: Page;
  groupId: string;
  facts: GroupFacts;
  close: () => Promise<void>;
}

/** Ana and Bruno in one group; Bruno recorded that he paid her in pesos and in dollars. */
async function paidByBruno(browser: Browser, label: string): Promise<Pair> {
  const options = { locale: 'es-AR', timezoneId: 'America/Cordoba' };
  const contexts = [await browser.newContext(options), await browser.newContext(options)] as const;
  const ana = await contexts[0].newPage();
  const bruno = await contexts[1].newPage();
  await signedInUser(ana, `${label}-a`, ANA);
  await signedInUser(bruno, `${label}-b`, BRUNO);
  const groupId = await sharedGroup(ana, bruno, GROUP);
  const facts = await groupFacts(ana, groupId);
  const brunoFacts = await groupFacts(bruno, groupId);
  for (const [currency, amount] of [
    ['USD', DOLLARS],
    ['ARS', PESOS],
  ] as const) {
    await seedSettlement(bruno, groupId, brunoFacts, {
      toMemberId: facts.selfMemberId,
      amount: String(amount),
      currency,
    });
  }
  return {
    ana,
    bruno,
    groupId,
    facts,
    close: async () => {
      for (const context of contexts) await context.close();
    },
  };
}

async function fitsEveryWidth(page: Page, visible: Locator): Promise<void> {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await expect(visible).toBeVisible();
    expect(await scrollsHorizontally(page), `${String(width)} px`).toBe(false);
  }
}

test('a payment the other person recorded enters the account the receiver chooses, once, and shows as income', async ({
  browser,
}) => {
  const { ana, bruno, groupId, facts, close } = await paidByBruno(browser, 'income');
  try {
    const { arsAccountId, usdAccountId } = facts.payer;
    await ana.goto(`/es/groups/${groupId}`);
    const prompt = ana.getByRole('region', { name: t.title });
    const pesos = prompt.getByRole('listitem').filter({ hasText: money(PESOS, 'ARS') });
    await expect(pesos.getByText(`${BRUNO} te pagó`)).toBeVisible();
    await expect(prompt.getByRole('listitem')).toHaveCount(2);
    await fitsEveryWidth(ana, pesos);
    expect(await accountBalance(ana, arsAccountId)).toBe('0');

    // Nothing is chosen for her, and only her accounts in pesos are offered.
    await pesos.getByRole('button', { name: new RegExp(`^${t.choose}`) }).click();
    const select = pesos.getByLabel(t.field);
    await expect(select).toHaveValue('');
    await expect(select.getByRole('option', { name: 'Banco ARS' })).toBeAttached();
    await expect(select.getByRole('option', { name: 'Banco USD' })).toHaveCount(0);
    await fitsEveryWidth(ana, select);
    await select.selectOption({ label: 'Banco ARS' });
    await pesos.getByRole('button', { name: t.save, exact: true }).click();
    await expect(prompt.getByRole('status')).toContainText('Banco ARS');
    expect(await accountBalance(ana, arsAccountId)).toBe(String(PESOS));

    // The dollars wait: the question goes away on this device and the payment keeps the choice.
    await prompt.getByRole('button', { name: new RegExp(`^${t.notNow}`) }).click();
    await expect(prompt.getByRole('status')).toHaveText(t.dismissed);
    await ana.reload();
    await expect(ana.getByRole('heading', { level: 1, name: GROUP })).toBeVisible();
    await expect(prompt).toHaveCount(0);
    expect(await accountBalance(ana, usdAccountId)).toBe('0');

    await ana.goto(`/es/groups/${groupId}/settlements`);
    const dollarsRow = ana
      .getByRole('listitem')
      .filter({ hasText: money(DOLLARS, 'USD') })
      .last();
    await dollarsRow.getByRole('button', { name: new RegExp(`^${t.choose}`) }).click();
    await dollarsRow.getByLabel(t.field).selectOption({ label: 'Banco USD' });
    await dollarsRow.getByRole('button', { name: t.save, exact: true }).click();
    await expect(dollarsRow.getByText('Entró en Banco USD')).toBeVisible();
    await fitsEveryWidth(ana, dollarsRow);
    expect(await accountBalance(ana, usdAccountId)).toBe(String(DOLLARS));

    // Movements: an income line that says it is not in the totals yet, and opens the group.
    await ana.goto('/es/movements?period=all');
    const line = ana.getByRole('link', { name: new RegExp(`${BRUNO} te pagó`) });
    await expect(line).toHaveCount(2);
    const inPesos = line.filter({ hasText: money(PESOS, 'ARS') });
    await expect(inPesos).toContainText(GROUP);
    await expect(inPesos).toContainText(list.groupPaymentNotInTotal);
    await fitsEveryWidth(ana, inPesos);

    // The same line in the account it entered, and only there.
    await ana.goto(`/es/movements?accountId=${arsAccountId}`);
    await expect(line).toHaveCount(1);
    await line.click();
    await expect(ana).toHaveURL(new RegExp(`/es/groups/${groupId}/settlements`));
    await expect(ana.getByText('Entró en Banco ARS')).toBeVisible();

    // Bruno sees the payments, and nothing of her accounts.
    await bruno.goto(`/es/groups/${groupId}/settlements`);
    await expect(bruno.getByText(`Le pagaste a ${ANA}`).first()).toBeVisible();
    await expect(bruno.getByText(/^Entró en/)).toHaveCount(0);
    await bruno.goto('/es/movements?period=all');
    await expect(bruno.getByText(list.emptyTitle)).toBeVisible();
  } finally {
    await close();
  }
});

test('the account is changed and taken out with the keyboard, and the balance follows', async ({
  browser,
}) => {
  const { ana, groupId, facts, close } = await paidByBruno(browser, 'income-keys');
  try {
    const { arsAccountId } = facts.payer;
    await ana.goto(`/es/groups/${groupId}/settlements`);
    const row = ana
      .getByRole('listitem')
      .filter({ hasText: money(PESOS, 'ARS') })
      .last();
    await row.getByRole('button', { name: new RegExp(`^${t.choose}`) }).focus();
    await ana.keyboard.press('Enter');
    await expect(row.getByLabel(t.field)).toBeFocused();
    await expect(row.getByRole('option', { name: 'Banco ARS' })).toBeAttached();
    await ana.keyboard.type('Banco');
    await ana.keyboard.press('Tab');
    await ana.keyboard.press('Enter');
    await expect(row.getByText('Entró en Banco ARS')).toBeVisible();
    const change = row.getByRole('button', { name: new RegExp(`^${t.change}`) });
    await expect(change).toBeFocused();
    expect(await accountBalance(ana, arsAccountId)).toBe(String(PESOS));

    await ana.keyboard.press('Enter');
    await row.getByRole('button', { name: t.remove }).click();
    await expect(row.getByText(/^Entró en/)).toHaveCount(0);
    expect(await accountBalance(ana, arsAccountId)).toBe('0');
  } finally {
    await close();
  }
});
