// @vitest-environment happy-dom
import type {
  CategoryResponse,
  CreditCardResponse,
  InstallmentPurchaseResponse,
  MovementResponse,
  StatementExpense,
  StatementResponse,
} from '@pesly/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { statementPurchases } from '../src/features/credit-cards/card-spending';
import { CardActivityContainer } from '../src/features/credit-cards/containers/card-activity-container';
import { StatementExpensesContainer } from '../src/features/credit-cards/containers/statement-expenses-container';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { es, en } = CATALOGS;
const t = es.creditCards.expenses;
const NBSP = String.fromCharCode(0xa0);
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const CARD = uuid(1);
const STATEMENT = uuid(2);
const FOOD = uuid(3);
const CASA = uuid(4);
const LEFT_GROUP = uuid(5);
const FRIDGE = uuid(6);
const EXPENSES = `GET /credit-cards/${CARD}/statements/${STATEMENT}/expenses`;
const CATEGORIES = 'GET /categories?kind=expense&archived=false&limit=100';
const ARCHIVED = 'GET /categories?kind=expense&archived=true&limit=100';

const food: CategoryResponse = {
  id: FOOD,
  kind: 'expense',
  parentId: null,
  key: null,
  name: 'Comida',
  icon: 'wallet',
  color: 'blue',
  archived: false,
  archivedAt: null,
  createdAt: '2026-10-01T12:00:00.000Z',
};
const page = (items: unknown[], rest: object = {}) => ({
  status: 200,
  body: { items, total: items.length, limit: 100, offset: 0, ...rest },
});

/** An installment as the API before this release answers it. */
const OLD_INSTALLMENT = {
  purchaseId: FRIDGE,
  number: 5,
  count: 12,
  amount: '10000000',
  currency: 'ARS' as const,
  categoryId: FOOD,
};

const statement: StatementResponse = {
  id: STATEMENT,
  cardId: CARD,
  period: '2026-10',
  closingDate: '2026-10-24',
  dueDate: '2026-11-05',
  status: 'closed',
  totals: { ARS: '0', USD: '0' },
  installments: [{ ...OLD_INSTALLMENT, note: 'Heladera', purchasedOn: '2026-06-02' }],
  payments: null,
};

const purchase: InstallmentPurchaseResponse = {
  id: FRIDGE,
  cardId: CARD,
  categoryId: FOOD,
  amount: '120000000',
  currency: 'ARS',
  installmentCount: 12,
  purchasedOn: '2026-06-02',
  note: 'Heladera',
  createdAt: '2026-06-02T12:00:00.000Z',
  installments: [],
};

const expense = (n: number, over: Partial<StatementExpense> = {}): StatementExpense => ({
  movementId: uuid(100 + n),
  kind: 'purchase',
  currency: 'ARS',
  amount: '250000',
  day: '2026-10-10',
  note: `Gasto ${String(n)}`,
  categoryId: FOOD,
  groupExpense: null,
  ...over,
});

const casa = {
  id: CASA,
  name: 'Casa',
  defaultRateType: 'mep',
  role: 'admin',
  memberCount: 2,
  createdAt: '2026-10-01T12:00:00.000Z',
};

const routes = (items: StatementExpense[]) => ({
  [EXPENSES]: { status: 200, body: { items } },
  [CATEGORIES]: page([food]),
  [ARCHIVED]: page([]),
  'GET /groups': { status: 200, body: [casa] },
});

function open(
  shown: StatementResponse = statement,
  purchases: InstallmentPurchaseResponse[] = [purchase],
  locale: 'es' | 'en' = 'es',
) {
  return renderApp(
    <StatementExpensesContainer cardId={CARD} statement={shown} purchases={purchases} />,
    { locale },
  );
}

const rowOf = async (text: string) => {
  const row = (await screen.findByText(text)).closest('li');
  if (row === null) throw new Error(`No row for ${text}`);
  return row;
};
const sendLink = (row: HTMLElement) =>
  within(row).queryByRole('link', { name: new RegExp(es.movements.list.actions.sendToGroup) });

describe('the expenses of a statement', () => {
  it('says what each expense is and offers to send the ones that are only the owner´s', async () => {
    stubApi(routes([expense(1, { currency: 'USD', amount: '123456789' })]));
    open();

    const row = await rowOf('Gasto 1');
    expect(row.textContent).toContain('Comida');
    expect(row.textContent).toContain('10 oct 2026');
    expect(row.textContent.replaceAll(NBSP, ' ')).toContain('US$ 1.234.567,89');
    expect(within(row).getByText(t.onlyYours)).toBeDefined();
    expect(sendLink(row)?.getAttribute('href')).toBe(`/es/movements/send?id=${uuid(101)}`);
  });

  it('names and links the group of a shared expense, and never offers to send it again', async () => {
    const link = (groupId: string) => ({ groupId, expenseId: uuid(9), adopted: true });
    stubApi(
      routes([
        expense(1, { groupExpense: link(CASA) }),
        expense(2, { groupExpense: link(LEFT_GROUP) }),
      ]),
    );
    open();

    const shared = await rowOf('Gasto 1');
    expect(
      within(shared)
        .getByRole('link', { name: es.movements.list.inGroup.replace('{name}', 'Casa') })
        .getAttribute('href'),
    ).toBe(`/es/groups/${CASA}/expenses`);
    expect(sendLink(shared)).toBeNull();
    // A group the person left: it says so and links nowhere they cannot go.
    const left = await rowOf('Gasto 2');
    expect(within(left).getByText(es.movements.list.inGroupUnknown)).toBeDefined();
    expect(within(left).queryByRole('link')).toBeNull();
  });

  it('says that the description is missing and links to add it', async () => {
    stubApi(routes([expense(1, { note: null })]));
    open();

    const row = await rowOf(t.untitled);
    const edit = within(row).getByRole('link', { name: new RegExp(t.describe) });
    expect(edit.getAttribute('href')).toBe(`/es/movements/edit?id=${uuid(101)}`);
    expect(edit.textContent).toContain('Comida, 10 oct 2026');
  });

  it('links an installment to its purchase, and offers no group with an API that cannot send it', async () => {
    stubApi(routes([]));
    open();

    const row = await rowOf('Heladera');
    expect(row.textContent).toContain('Cuota 5 de 12');
    expect(row.textContent).toContain('2 jun 2026');
    expect(
      within(row)
        .getByRole('link', { name: new RegExp(t.seePurchase) })
        .getAttribute('href'),
    ).toBe(`/es/cards/${CARD}#purchase-${FRIDGE}`);
    expect(sendLink(row)).toBeNull();
  });

  it('gives each installment its own button, and two alike cannot be confused', async () => {
    const TWIN = uuid(7);
    stubApi(routes([]));
    open({
      ...statement,
      installments: [
        {
          ...OLD_INSTALLMENT,
          note: 'MercadoLibre',
          purchasedOn: '2026-06-02',
          number: 2,
          count: 4,
          groupPart: null,
        },
        {
          ...OLD_INSTALLMENT,
          purchaseId: TWIN,
          note: 'MercadoLibre',
          purchasedOn: '2026-06-02',
          number: 2,
          count: 6,
          groupPart: null,
        },
      ],
    });

    await screen.findAllByText('MercadoLibre');
    const links = screen.getAllByRole('link', { name: /Enviar a un grupo/ });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      `/es/movements/send?card=${CARD}&purchase=${FRIDGE}&number=2`,
      `/es/movements/send?card=${CARD}&purchase=${TWIN}&number=2`,
    ]);
    expect(links[0]?.textContent).toContain('MercadoLibre, Comida, 2 jun 2026, Cuota 2 de 4');
    expect(links[1]?.textContent).toContain('MercadoLibre, Comida, 2 jun 2026, Cuota 2 de 6');
  });

  it('says what others owe of an installment before the statement is paid, and each part after', async () => {
    const shared: StatementResponse = {
      ...statement,
      installments: [
        {
          ...OLD_INSTALLMENT,
          amount: '57000000',
          note: 'Heladera',
          purchasedOn: '2026-06-02',
          groupPart: {
            groupId: CASA,
            groupName: 'Casa',
            expenseId: uuid(9),
            othersAmount: '38000000',
          },
        },
      ],
    };
    stubApi(routes([]));
    const { unmount } = open(shared);
    const text = async () => (await rowOf('Heladera')).textContent.replaceAll(NBSP, ' ');
    expect(await text()).toContain('En el grupo Casa');
    expect(await text()).toContain(
      'Otras personas te deben $ 380.000. Se descuenta de tus gastos cuando pagues el resumen.',
    );
    expect(sendLink(await rowOf('Heladera'))).toBeNull();
    unmount();

    const paid = { paid: '57000000', status: 'paid' as const };
    open({ ...shared, payments: { ARS: paid, USD: { paid: '0', status: 'unpaid' } } });
    expect(await text()).toContain('Tu parte: $ 190.000 · Deuda de otras personas: $ 380.000');
  });

  it('says it of a purchase in one payment too, but not of one sent under the previous rule', async () => {
    const link = { groupId: CASA, expenseId: uuid(9), adopted: true };
    const part = { groupId: CASA, groupName: 'Casa', expenseId: uuid(9), othersAmount: '125000' };
    stubApi(
      routes([
        expense(1, { groupExpense: link, groupPart: part }),
        expense(2, { groupExpense: link, groupPart: null }),
      ]),
    );
    open();
    expect((await rowOf('Gasto 1')).textContent).toContain('Otras personas te deben');
    expect((await rowOf('Gasto 2')).textContent).not.toContain('Otras personas te deben');
  });

  it('marks a refund as such and offers no group for it', async () => {
    stubApi(routes([expense(1, { kind: 'refund', note: null, categoryId: null })]));
    open();

    const row = await rowOf(es.movements.list.cardRefund);
    expect(within(row).getByText(t.refund)).toBeDefined();
    expect(within(row).queryByRole('link')).toBeNull();
  });

  it('asks once for the whole statement, however many expenses it has, and shows them in steps', async () => {
    const { calls } = stubApi(routes(Array.from({ length: 60 }, (_, n) => expense(n))));
    open();

    const list = await screen.findByRole('list', { name: 'Gastos de octubre de 2026' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(25);
    await userEvent.click(screen.getByRole('button', { name: 'Ver más (36)' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(50);
    // The statement and the two category pages; no group is linked, so no groups either.
    expect(calls).toHaveLength(3);
  });

  it('with an API that does not have the route yet, still shows the installments and says what is missing', async () => {
    stubApi({ ...routes([]), [EXPENSES]: { status: 404, body: { code: 'NOT_FOUND' } } });
    open({ ...statement, installments: [OLD_INSTALLMENT] });

    expect(await screen.findByText(new RegExp(t.unavailable))).toBeDefined();
    // The name and the date of an older installment come from its purchase.
    expect((await rowOf('Heladera')).textContent).toContain('2 jun 2026');
  });

  it('error: offers a retry when the statement cannot be read', async () => {
    stubApi({ ...routes([]), [EXPENSES]: { status: 500 } });
    open();
    expect(await screen.findByRole('button', { name: es.app.retry })).toBeDefined();
  });

  it('offline, offers no send', async () => {
    stubApi(routes([expense(1)]));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    open();
    expect(sendLink(await rowOf('Gasto 1'))).toBeNull();
    vi.restoreAllMocks();
  });

  it('says when a statement has nothing, in English', async () => {
    stubApi(routes([]));
    open({ ...statement, installments: [] }, [], 'en');
    expect(await screen.findByText(en.creditCards.expenses.empty)).toBeDefined();
  });

  it('puts an installment of an unknown purchase last, without inventing a name', () => {
    const rows = statementPurchases({ installments: [OLD_INSTALLMENT] }, [expense(1)], []);
    expect(rows.map((row) => [row.title, row.day])).toEqual([
      ['Gasto 1', '2026-10-10'],
      [null, null],
    ]);
  });
});

describe('the recent purchases of a card', () => {
  const card: CreditCardResponse = {
    id: CARD,
    name: 'Visa',
    closingDay: 24,
    dueDay: 5,
    arsAccountId: uuid(20),
    usdAccountId: uuid(21),
    debitArsAccountId: null,
    debitUsdAccountId: null,
    reminderDays: 3,
    createdAt: '2026-10-06T12:00:00.000Z',
  };
  const movement = (n: number): MovementResponse => ({
    id: uuid(100 + n),
    type: 'expense',
    accountId: card.arsAccountId,
    categoryId: FOOD,
    destinationAccountId: null,
    amount: '250000',
    destinationAmount: null,
    occurredAt: '2026-10-10T15:00:00.000Z',
    note: `Gasto ${String(n)}`,
    rate: '14000000',
    rateSource: 'manual',
    rateType: null,
    createdAt: '2026-10-10T15:00:00.000Z',
    tags: [],
  });

  it('have the same rows: send the personal ones, name the group of the shared ones', async () => {
    const list = (accountId: string) =>
      `GET /movements?limit=5&accountId=${accountId}&type=expense`;
    stubApi({
      ...routes([]),
      [list(card.arsAccountId)]: page(
        [movement(1), movement(2), { ...movement(3), type: 'adjustment', categoryId: null }],
        {
          groupLinks: { [uuid(102)]: { groupId: CASA, expenseId: uuid(9), adopted: true } },
        },
      ),
      [list(card.usdAccountId)]: page([], { groupLinks: {} }),
    });
    renderApp(<CardActivityContainer card={card} purchases={[purchase]} />, { locale: 'es' });
    for (const button of screen.getAllByRole('button', { name: es.fynix.load })) {
      await userEvent.click(button);
    }

    const personal = await rowOf('Gasto 1');
    expect(sendLink(personal)).not.toBeNull();
    const shared = await rowOf('Gasto 2');
    expect(sendLink(shared)).toBeNull();
    expect(
      within(shared).getByText(es.movements.list.inGroup.replace('{name}', 'Casa')),
    ).toBeDefined();
    const whole = await rowOf('Heladera');
    expect(whole.textContent).toContain('En 12 cuotas');
    // Its installments are shared one by one, so the whole purchase says nothing of whose it is.
    expect(within(whole).queryByText(t.onlyYours)).toBeNull();
    // The API lists a card refund among the expenses; it is not something to share.
    expect(sendLink(await rowOf('Gasto 3'))).toBeNull();
  });
});
