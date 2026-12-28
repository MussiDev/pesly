// @vitest-environment happy-dom
import type { AccountResponse, CategoryResponse } from '@pesly/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateMovementContainer } from '../src/features/movements/containers/create-movement-container';
import { CATALOGS, renderApp, stubApi, type ApiCall } from './support/render-app';
import { category as categoryFixture, uuid } from './support/category-fixtures';
import { typeButton } from './support/type-button';
import { categoryGroup, categoryRadio } from './support/category-radio';

const { es, en } = CATALOGS;

/** 12:30 in Buenos Aires (UTC-3). */
const NOW = '2026-10-02T15:30:00.000Z';

const PROFILE = 'GET /profile';
const ACCOUNTS = 'GET /accounts?archived=false&limit=100';
const CATEGORIES = 'GET /categories?archived=false&limit=100';
const RATES = 'GET /exchange-rates/latest';
const POST = 'POST /movements';

const CAJA_ID = uuid(1);
const DOLARES_ID = uuid(2);
const COMIDA_ID = uuid(11);
const SUELDO_ID = uuid(12);

function account(overrides: Partial<AccountResponse> = {}): AccountResponse {
  return {
    id: CAJA_ID,
    name: 'Caja',
    type: 'cash',
    currency: 'ARS',
    openingBalance: '0',
    balance: '0',
    includeInAvailable: true,
    archived: false,
    archivedAt: null,
    createdAt: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

function category(overrides: Partial<CategoryResponse>) {
  return categoryFixture({ icon: 'utensils', ...overrides });
}

function page<T>(items: T[], total = items.length) {
  return { status: 200, body: { items, total, limit: 100, offset: 0 } };
}

function accountPage(items: AccountResponse[]) {
  return {
    status: 200,
    body: {
      items,
      availableTotals: { ARS: '0', USD: '0' },
      netWorthTotals: { ARS: '0', USD: '0' },
      debtTotals: { ARS: '0', USD: '0' },
      creditCardCount: 0,
      total: items.length,
      limit: 100,
      offset: 0,
    },
  };
}

function profile(timeZone = 'America/Argentina/Buenos_Aires', defaultRateType = 'blue') {
  return {
    status: 200,
    body: {
      displayName: 'Ana',
      email: 'ana@example.com',
      twoFactorEnabled: false,
      deletionReauth: 'password',
      preferences: { defaultRateType, displayCurrency: 'ARS', timeZone, language: 'es' },
    },
  };
}

function rate(rateType: string, sell: string, fetchedAt = NOW) {
  return {
    rateType,
    buy: sell,
    sell,
    providerUpdatedAt: fetchedAt,
    fetchedAt,
  };
}

function rates(...items: ReturnType<typeof rate>[]) {
  return { status: 200, body: { rates: items } };
}

const SAVED = {
  id: uuid(99),
  type: 'expense',
  accountId: CAJA_ID,
  categoryId: COMIDA_ID,
  destinationAccountId: null,
  amount: '150050',
  destinationAmount: null,
  occurredAt: NOW,
  note: null,
  rate: '12505000',
  rateSource: 'automatic',
  rateType: 'blue',
  createdAt: NOW,
  tags: [],
};

function routes(overrides: Record<string, Parameters<typeof stubApi>[0][string]> = {}) {
  return {
    [PROFILE]: profile(),
    [ACCOUNTS]: accountPage([
      account(),
      account({ id: DOLARES_ID, name: 'Dolares', currency: 'USD' }),
    ]),
    [CATEGORIES]: page([
      category({ id: COMIDA_ID, kind: 'expense', name: 'Comida' }),
      category({ id: SUELDO_ID, kind: 'income', name: 'Sueldo' }),
      category({ id: uuid(13), kind: 'expense', name: 'Vieja', archived: true }),
    ]),
    [RATES]: rates(rate('blue', '12505000'), rate('oficial', '9000000')),
    [POST]: { status: 201, body: SAVED },
    ...overrides,
  };
}

beforeEach(() => {
  // Only `Date`: timers stay real so user-event and Testing Library keep working.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  vi.useRealTimers();
});

const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const submit = () => screen.getByRole('button', { name: es.movements.form.submit });
const posts = (calls: ApiCall[]) => calls.filter((call) => call.method === 'POST');

/** Every save carries an id the device chose: it is checked on its own and taken out of the body. */
function withoutId(body: unknown): unknown {
  const { id, ...rest } = body as { id: string } & Record<string, unknown>;
  expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  return rest;
}

async function open(answers = routes(), locale: 'es' | 'en' = 'es') {
  const stub = stubApi(answers);
  const view = renderApp(<CreateMovementContainer />, { locale });
  await screen.findByLabelText(CATALOGS[locale].movements.fields.amount);
  return { ...stub, ...view };
}

/** Picks the Caja account and the Comida category and types an amount, leaving the rest as is. */
async function fill(amount: string, user = userEvent.setup()) {
  await user.selectOptions(field(es.movements.fields.account), CAJA_ID);
  await user.click(categoryRadio(COMIDA_ID));
  if (amount !== '') await user.type(field(es.movements.fields.amount), amount);
  return user;
}

describe('CreateMovementContainer: loading', () => {
  it('loads the profile, the active accounts, the categories and the latest rates', async () => {
    const { calls } = await open();

    expect(calls.map((call) => call.path).sort()).toEqual(
      [
        '/profile',
        '/accounts?archived=false&limit=100',
        '/categories?archived=false&limit=100',
        '/exchange-rates/latest',
      ].sort(),
    );
  });

  it('pages the categories by 100 until the total is reached', async () => {
    const first = Array.from({ length: 100 }, (_, i) =>
      category({ id: uuid(1000 + i), kind: 'expense', name: `Cat ${i}` }),
    );
    const second = [category({ id: uuid(2000), kind: 'expense', name: 'Ultima' })];
    const { calls } = await open(
      routes({
        [CATEGORIES]: page(first, 101),
        'GET /categories?archived=false&limit=100&offset=100': page(second, 101),
      }),
    );

    expect(calls.map((call) => call.path)).toContain(
      '/categories?archived=false&limit=100&offset=100',
    );
    fireEvent.click(screen.getByRole('button', { name: es.movements.fields.categoryAll }));
    expect(screen.getByRole('radio', { name: 'Ultima' })).toBeDefined();
  });

  it('shows the generic message with a retry when loading fails, and loads on retry (error path)', async () => {
    stubApi(routes({ [PROFILE]: [{ status: 500, body: { code: 'INTERNAL' } }, profile()] }));
    renderApp(<CreateMovementContainer />);

    expect(await screen.findByText(es.errors.unexpected)).toBeDefined();
    await userEvent.setup().click(screen.getByRole('button', { name: es.app.retry }));

    expect(await screen.findByLabelText(es.movements.fields.amount)).toBeDefined();
  });

  it('redirects to sign in when loading answers 401 (error path)', async () => {
    stubApi(
      routes({
        [ACCOUNTS]: { status: 401, body: { code: 'UNAUTHENTICATED' } },
        'POST /auth/refresh': { status: 401, body: { code: 'UNAUTHENTICATED' } },
      }),
    );
    const { router } = renderApp(<CreateMovementContainer />);

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
  });
});

describe('CreateMovementContainer: preselected type (AC-14)', () => {
  it('starts the form on the type it receives', async () => {
    stubApi(routes());
    renderApp(<CreateMovementContainer initialType="income" />);
    await screen.findByLabelText(es.movements.fields.amount);

    expect(typeButton('income').getAttribute('aria-pressed')).toBe('true');
  });

  it('starts on expense when it receives no type', async () => {
    await open();

    expect(typeButton('expense').getAttribute('aria-pressed')).toBe('true');
  });

  it('error: after saving, the next movement starts again on the type the screen was opened with', async () => {
    stubApi(routes());
    renderApp(<CreateMovementContainer initialType="income" />);
    await screen.findByLabelText(es.movements.fields.amount);
    const user = userEvent.setup();
    await user.selectOptions(field(es.movements.fields.account), CAJA_ID);
    await user.click(categoryRadio(SUELDO_ID));
    await user.type(field(es.movements.fields.amount), '100');

    await user.click(submit());

    await waitFor(() => {
      expect(screen.getByRole('status')).toBeDefined();
    });
    expect(typeButton('income').getAttribute('aria-pressed')).toBe('true');
  });
});

describe('CreateMovementContainer: rate (AC-06 to AC-11, AC-20, AC-21)', () => {
  it('prefills the default rate type sell price and sends an automatic rate while untouched (AC-06, AC-07)', async () => {
    const { calls } = await open();
    expect(field(es.movements.fields.rate).value).toBe('1250,5');

    const user = await fill('1.500,50');
    await user.click(submit());

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(withoutId(posts(calls)[0]?.body)).toEqual({
      type: 'expense',
      accountId: CAJA_ID,
      categoryId: COMIDA_ID,
      amount: '150050',
      occurredAt: NOW,
      rate: { source: 'automatic' },
    });
  });

  it('uses the default rate type chosen in the profile, not another one (AC-06)', async () => {
    await open(routes({ [PROFILE]: profile('America/Argentina/Buenos_Aires', 'oficial') }));

    expect(field(es.movements.fields.rate).value).toBe('900');
  });

  it('formats the prefilled rate in the English notation too (AC-06)', async () => {
    await open(routes(), 'en');

    expect(screen.getByLabelText<HTMLInputElement>(en.movements.fields.rate).value).toBe('1250.5');
  });

  it('sends a manual rate when the prefilled value is edited, even back to the same value (AC-08)', async () => {
    const { calls } = await open();
    const user = await fill('100');
    await user.type(field(es.movements.fields.rate), '0');
    await user.type(field(es.movements.fields.rate), '{Backspace}');
    expect(field(es.movements.fields.rate).value).toBe('1250,5');
    await user.click(submit());

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).toMatchObject({ rate: { source: 'manual', value: '12505000' } });
  });

  it('sends the typed manual rate scaled by 10,000 (AC-08)', async () => {
    const { calls } = await open();
    const user = await fill('100');
    await user.clear(field(es.movements.fields.rate));
    await user.type(field(es.movements.fields.rate), '1.300,25');
    await user.click(submit());

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).toMatchObject({ rate: { source: 'manual', value: '13002500' } });
  });

  it.each(['0', '0,0000', 'abc', '1,23456', '-5'])(
    'rejects a manual rate of %j on the client and sends nothing (invalid input) (AC-09)',
    async (typed) => {
      const { calls } = await open();
      const user = await fill('100');
      await user.clear(field(es.movements.fields.rate));
      await user.type(field(es.movements.fields.rate), typed);
      await user.click(submit());

      expect(await screen.findByText(es.movements.errors.rateInvalid)).toBeDefined();
      expect(posts(calls)).toHaveLength(0);
      expect(field(es.movements.fields.rate).getAttribute('aria-invalid')).toBe('true');
    },
  );

  it('leaves the rate empty and required with no stored rate, and refuses to save without one (AC-20, AC-21)', async () => {
    const { calls } = await open(routes({ [RATES]: rates() }));
    expect(field(es.movements.fields.rate).value).toBe('');
    expect(field(es.movements.fields.rate).required).toBe(true);

    const user = await fill('100');
    await user.click(submit());

    expect(await screen.findByText(es.movements.errors.rateRequired)).toBeDefined();
    expect(posts(calls)).toHaveLength(0);
  });

  it('keeps working with a required manual rate when the latest rates cannot be loaded', async () => {
    const { calls } = await open(routes({ [RATES]: { status: 500, body: { code: 'INTERNAL' } } }));
    expect(field(es.movements.fields.rate).value).toBe('');
    expect(field(es.movements.fields.rate).required).toBe(true);

    const user = await fill('100');
    await user.type(field(es.movements.fields.rate), '1300');
    await user.click(submit());

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).toMatchObject({ rate: { source: 'manual', value: '13000000' } });
  });

  it('shows "rate from 3 h ago" for a rate older than 2 hours (AC-11)', async () => {
    await open(routes({ [RATES]: rates(rate('blue', '12505000', '2026-10-02T12:30:00.000Z')) }));

    expect(screen.getByRole('status').textContent).toBe(
      es.movements.rate.age.replace('{hours}', '3'),
    );
  });

  it('shows no age message for a fresh rate or a rate of exactly 2 hours (AC-11)', async () => {
    await open(routes({ [RATES]: rates(rate('blue', '12505000', '2026-10-02T13:30:00.000Z')) }));

    expect(screen.queryByRole('status')).toBeNull();
  });

  it('says what was saved, without a rate nobody asked about, and links back to the list', async () => {
    await open();
    const user = await fill('100');
    await user.click(submit());

    const status = await screen.findByRole('status');
    expect(status.textContent).toMatch(/\$\s1\.500,50 · Comida · Caja/);
    // The rate of a peso movement only feeds the dollar reports.
    expect(status.textContent).not.toContain('1250,50');
    expect(
      within(status).getByRole('link', { name: es.movements.saved.back }).getAttribute('href'),
    ).toBe('/es/movements');
    // The entry form is back, empty, ready for the next movement.
    expect(field(es.movements.fields.amount).value).toBe('');
  });
});

describe('CreateMovementContainer: correcting what was just saved', () => {
  async function save(answers: Record<string, Parameters<typeof stubApi>[0][string]> = {}) {
    const view = await open(routes(answers));
    const user = await fill('100');
    await user.click(submit());
    await screen.findByText(es.movements.saved.title);
    return { ...view, user };
  }
  const undo = () => screen.getByRole('button', { name: es.movements.saved.undo });

  it('links to the edit screen of the movement and undoes it on the server', async () => {
    const { calls, user } = await save({ [`DELETE /movements/${SAVED.id}`]: { status: 204 } });
    expect(screen.getByRole('link', { name: es.movements.saved.edit }).getAttribute('href')).toBe(
      `/es/movements/edit?id=${SAVED.id}`,
    );

    await user.click(undo());

    expect(await screen.findByText(es.movements.saved.undone)).toBeDefined();
    expect(screen.queryByText(es.movements.saved.title)).toBeNull();
    expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(1);
  });

  it('counts a movement already gone as undone', async () => {
    const { user } = await save({
      [`DELETE /movements/${SAVED.id}`]: { status: 404, body: { code: 'NOT_FOUND' } },
    });
    await user.click(undo());
    expect(await screen.findByText(es.movements.saved.undone)).toBeDefined();
  });

  it('keeps the notice and says why when it cannot be undone (error path)', async () => {
    const { user } = await save({
      [`DELETE /movements/${SAVED.id}`]: { status: 500, body: { code: 'INTERNAL' } },
    });
    await user.click(undo());

    expect(await screen.findByText(es.errors.unexpected)).toBeDefined();
    expect(screen.getByText(es.movements.saved.title)).toBeDefined();
  });
});

describe('CreateMovementContainer: amount, account, category and note (AC-02, AC-03, AC-05)', () => {
  // A minus sign cannot be typed here: the field drops it, so "-5" reads as 5.
  it.each(['0', '0,00'])(
    'shows "Amount must be greater than 0" for %j and sends nothing (invalid input) (AC-02)',
    async (typed) => {
      const { calls } = await open();
      const user = await fill(typed);
      await user.click(submit());

      expect(await screen.findByText(es.movements.errors.amountNotPositive)).toBeDefined();
      expect(posts(calls)).toHaveLength(0);
    },
  );

  it('shows the English wording of the amount message (AC-02)', async () => {
    stubApi(routes());
    renderApp(<CreateMovementContainer />, { locale: 'en' });
    await screen.findByLabelText(en.movements.fields.amount);
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText(en.movements.fields.account), CAJA_ID);
    await user.click(categoryRadio(COMIDA_ID));
    await user.type(screen.getByLabelText(en.movements.fields.amount), '0');
    await user.click(screen.getByRole('button', { name: en.movements.form.submit }));

    expect(await screen.findByText('Amount must be greater than 0')).toBeDefined();
  });

  // Letters and a third decimal are dropped while typing, so what reaches the container is empty or too large.
  it.each(['abc', '', '10000000000000,01'])(
    'rejects the amount %j with its own message and sends nothing (invalid input)',
    async (typed) => {
      const { calls } = await open();
      const user = await fill(typed);
      await user.click(submit());

      await waitFor(() => {
        expect(field(es.movements.fields.amount).getAttribute('aria-invalid')).toBe('true');
      });
      expect(posts(calls)).toHaveLength(0);
    },
  );

  it('requires an account and a category (invalid input)', async () => {
    const { calls } = await open();
    // A new movement starts on an account; taking it off must still be refused.
    await userEvent.setup().selectOptions(field(es.movements.fields.account), '');
    await userEvent.setup().type(field(es.movements.fields.amount), '100');
    await userEvent.setup().click(submit());

    expect(await screen.findByText(es.movements.errors.accountRequired)).toBeDefined();
    expect(screen.getByText(es.movements.errors.categoryRequired)).toBeDefined();
    expect(posts(calls)).toHaveLength(0);
    // The category comes right after the amount, so it is the first invalid field to get the focus.
    expect(categoryGroup().contains(document.activeElement)).toBe(true);
  });

  it('filters the category picker by type and hides archived categories (AC-03, AC-05)', async () => {
    await open();
    const options = () =>
      within(categoryGroup())
        .getAllByRole('radio')
        .map((radio) => radio.closest('label')?.textContent)
        .filter((text) => ['Comida', 'Sueldo', 'Vieja'].includes(text ?? ''));

    expect(options()).toEqual(['Comida']);
    await userEvent.setup().click(typeButton('income'));

    expect(options()).toEqual(['Sueldo']);
  });

  it('shows default categories with their translated names (AC-03)', async () => {
    await open(
      routes({
        [CATEGORIES]: page([category({ id: COMIDA_ID, kind: 'expense', key: 'food', name: null })]),
      }),
    );

    expect(screen.getByRole('radio', { name: 'Comida' })).toBeDefined();
  });

  it('shows default categories in English with the English locale (AC-03)', async () => {
    stubApi(
      routes({
        [CATEGORIES]: page([category({ id: COMIDA_ID, kind: 'expense', key: 'food', name: null })]),
      }),
    );
    renderApp(<CreateMovementContainer />, { locale: 'en' });
    await screen.findByLabelText(en.movements.fields.amount);

    expect(screen.getByRole('radio', { name: 'Food' })).toBeDefined();
  });

  it('sends an income with the income category (AC-03)', async () => {
    const { calls } = await open();
    const user = userEvent.setup();
    await user.click(typeButton('income'));
    await user.selectOptions(field(es.movements.fields.account), CAJA_ID);
    await user.click(categoryRadio(SUELDO_ID));
    await user.type(field(es.movements.fields.amount), '2.000');
    await user.click(submit());

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).toMatchObject({
      type: 'income',
      categoryId: SUELDO_ID,
      amount: '200000',
    });
  });

  it('sends the trimmed note and rejects one over 500 characters (invalid input)', async () => {
    const { calls } = await open();
    const user = await fill('100');
    fireEvent.change(field(es.movements.fields.note), { target: { value: 'x'.repeat(501) } });
    await user.click(submit());

    expect(
      await screen.findByText(es.movements.errors.noteTooLong.replace('{max}', '500')),
    ).toBeDefined();
    expect(posts(calls)).toHaveLength(0);

    fireEvent.change(field(es.movements.fields.note), { target: { value: '  Almuerzo  ' } });
    await user.click(submit());
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).toMatchObject({ note: 'Almuerzo' });
  });
});

describe('CreateMovementContainer: date and time (AC-15, AC-31)', () => {
  it('defaults to now in the user time zone and sends it as a UTC instant (AC-31)', async () => {
    const { calls } = await open();
    expect(field(es.movements.fields.occurredAt).value).toBe('2026-10-02T12:30');

    const user = await fill('100');
    await user.click(submit());

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).toMatchObject({ occurredAt: '2026-10-02T15:30:00.000Z' });
  });

  it('turns an edited local date and time into the matching UTC instant (AC-31)', async () => {
    const { calls } = await open();
    fireEvent.change(field(es.movements.fields.occurredAt), {
      target: { value: '2026-10-01T09:15' },
    });
    const user = await fill('100');
    await user.click(submit());

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).toMatchObject({ occurredAt: '2026-10-01T12:15:00.000Z' });
  });

  it('uses the time zone of the profile, not the browser one (AC-31)', async () => {
    await open(routes({ [PROFILE]: profile('Asia/Tokyo') }));

    expect(field(es.movements.fields.occurredAt).value).toBe('2026-10-03T00:30');
  });

  it('rejects a later local date on the client and sends nothing (invalid input) (AC-15)', async () => {
    const { calls } = await open();
    fireEvent.change(field(es.movements.fields.occurredAt), {
      target: { value: '2026-10-03T10:00' },
    });
    const user = await fill('100');
    await user.click(submit());

    expect(await screen.findByText(es.errors.movementDateInFuture)).toBeDefined();
    expect(posts(calls)).toHaveLength(0);
  });

  it('accepts a later time on the same local day, as the API does (AC-15)', async () => {
    const { calls } = await open();
    fireEvent.change(field(es.movements.fields.occurredAt), {
      target: { value: '2026-10-02T23:59' },
    });
    const user = await fill('100');
    await user.click(submit());

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
  });

  it('refuses a skipped daylight-saving local time with a message (invalid input) (AC-15)', async () => {
    const { calls } = await open(routes({ [PROFILE]: profile('America/New_York') }));
    fireEvent.change(field(es.movements.fields.occurredAt), {
      target: { value: '2026-03-08T02:30' },
    });
    const user = await fill('100');
    await user.click(submit());

    expect(await screen.findByText(es.movements.errors.dateSkipped)).toBeDefined();
    expect(posts(calls)).toHaveLength(0);
  });

  it('rejects an empty date and one before 1970 (invalid input)', async () => {
    const { calls } = await open();
    const user = await fill('100');
    fireEvent.change(field(es.movements.fields.occurredAt), { target: { value: '' } });
    await user.click(submit());
    expect(await screen.findByText(es.movements.errors.dateInvalid)).toBeDefined();

    fireEvent.change(field(es.movements.fields.occurredAt), {
      target: { value: '1969-12-31T10:00' },
    });
    await user.click(submit());
    expect(screen.getByText(es.movements.errors.dateInvalid)).toBeDefined();
    expect(posts(calls)).toHaveLength(0);
  });
});

describe('CreateMovementContainer: server answers (AC-01, AC-15, AC-21, AC-25, AC-26, AC-28)', () => {
  async function save(answer: Parameters<typeof stubApi>[0][string]) {
    const stub = await open(routes({ [POST]: answer }));
    const user = await fill('100');
    await user.click(submit());
    return { ...stub, user };
  }

  /** The error message is the last element the control is described by (a hint may come first). */
  const describedBy = (control: HTMLElement) =>
    document.getElementById(control.getAttribute('aria-describedby')?.split(' ').pop() ?? '')
      ?.textContent;

  it('shows the unarchive-first message on the account field for ACCOUNT_ARCHIVED, not the global one (AC-25)', async () => {
    await save({ status: 409, body: { code: 'ACCOUNT_ARCHIVED' } });

    const account = field(es.movements.fields.account);
    await waitFor(() => {
      expect(account.getAttribute('aria-invalid')).toBe('true');
    });
    expect(describedBy(account)).toBe(es.movements.errors.accountArchived);
    expect(describedBy(account)).not.toBe(es.errors.accountArchived);
  });

  it('shows the unarchive-first message on the category field for CATEGORY_ARCHIVED (AC-26)', async () => {
    await save({ status: 409, body: { code: 'CATEGORY_ARCHIVED' } });

    const control = categoryGroup();
    await waitFor(() => {
      expect(within(control).getAllByRole('radio')[0]?.getAttribute('aria-invalid')).toBe('true');
    });
    expect(describedBy(control)).toBe(es.errors.categoryArchived);
  });

  it('shows RATE_REQUIRED on the rate field (AC-21)', async () => {
    await save({ status: 400, body: { code: 'RATE_REQUIRED' } });

    const control = field(es.movements.fields.rate);
    await waitFor(() => {
      expect(describedBy(control)).toBe(es.errors.rateRequired);
    });
  });

  it('shows MOVEMENT_DATE_IN_FUTURE on the date field (AC-15)', async () => {
    await save({ status: 400, body: { code: 'MOVEMENT_DATE_IN_FUTURE' } });

    await waitFor(() => {
      expect(describedBy(field(es.movements.fields.occurredAt))).toBe(
        es.errors.movementDateInFuture,
      );
    });
  });

  it('shows MOVEMENT_CATEGORY_KIND_MISMATCH on the category field', async () => {
    await save({ status: 400, body: { code: 'MOVEMENT_CATEGORY_KIND_MISMATCH' } });

    await waitFor(() => {
      expect(describedBy(categoryGroup())).toBe(es.errors.movementCategoryKindMismatch);
    });
  });

  it('shows the too-many-requests message with the seconds from Retry-After (AC-28)', async () => {
    await save({ status: 429, body: { code: 'RATE_LIMITED' }, headers: { 'Retry-After': '42' } });

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(es.movements.errors.rateLimited.replace('{seconds}', '42'));
  });

  it('shows the too-many-requests message without seconds when Retry-After is missing (AC-28)', async () => {
    await save({ status: 429, body: { code: 'RATE_LIMITED' } });

    expect((await screen.findByRole('alert')).textContent).toBe(
      es.movements.errors.rateLimitedGeneric,
    );
  });

  it('redirects to sign in on a 401 (error path) (AC-01)', async () => {
    const stub = await open(
      routes({
        [POST]: { status: 401, body: { code: 'UNAUTHENTICATED' } },
        'POST /auth/refresh': { status: 401, body: { code: 'UNAUTHENTICATED' } },
      }),
    );
    const user = await fill('100');
    await user.click(submit());

    await waitFor(() => {
      expect(stub.router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
  });

  it('shows the generic message on a server error, keeps what was typed and allows a retry (error path)', async () => {
    const { calls, user } = await save([
      { status: 500, body: { code: 'INTERNAL' } },
      { status: 201, body: SAVED },
    ]);

    expect(await screen.findByText(es.errors.unexpected)).toBeDefined();
    expect(field(es.movements.fields.amount).value).toBe('100');
    expect(submit().hasAttribute('disabled')).toBe(false);

    await user.click(submit());
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(2);
    });
    expect(await screen.findByRole('status')).toBeDefined();
  });

  it('shows the network message when the API is unreachable (error path)', async () => {
    await save('network-error');

    expect(await screen.findByText(es.errors.network)).toBeDefined();
  });
});

describe('CreateMovementContainer: transfers and exchanges (DISC-001-03c)', () => {
  const BANCO_ID = uuid(3);
  const AHORRO_ID = uuid(4);

  const WITH_FOUR = {
    [ACCOUNTS]: accountPage([
      account(),
      account({ id: DOLARES_ID, name: 'Dolares', currency: 'USD' }),
      account({ id: BANCO_ID, name: 'Banco' }),
      account({ id: AHORRO_ID, name: 'Ahorro', currency: 'USD' }),
    ]),
  };

  const TRANSFER_SAVED = {
    ...SAVED,
    type: 'transfer',
    categoryId: null,
    destinationAccountId: BANCO_ID,
    destinationAmount: '150050',
    rate: null,
    rateSource: null,
    rateType: null,
  };
  const EXCHANGE_SAVED = {
    ...SAVED,
    type: 'exchange',
    categoryId: null,
    destinationAccountId: DOLARES_ID,
    amount: '155730000',
    destinationAmount: '100000',
    rate: '15573000',
    rateSource: 'implied',
    rateType: null,
  };

  const destination = (locale: 'es' | 'en' = 'es') =>
    screen.getByLabelText<HTMLSelectElement>(CATALOGS[locale].movements.fields.destinationAccount);
  const optionNames = (control: HTMLElement) =>
    [...control.querySelectorAll('option')].map((option) => option.textContent);

  const four = (extra: Record<string, Parameters<typeof stubApi>[0][string]> = {}) =>
    routes({ ...WITH_FOUR, ...extra });
  const answer = (status: number, body: unknown, headers?: Record<string, string>) => ({
    [POST]: { status, body, ...(headers === undefined ? {} : { headers }) },
  });

  async function transfer(amount: string, answers = four()) {
    const stub = await open(answers);
    const user = userEvent.setup();
    await user.click(typeButton('transfer'));
    await user.selectOptions(field(es.movements.fields.account), CAJA_ID);
    await user.selectOptions(destination(), BANCO_ID);
    if (amount !== '') await user.type(field(es.movements.fields.amount), amount);
    return { ...stub, user };
  }

  async function exchange(out: string, into: string, answers = four()) {
    const stub = await open(answers);
    const user = userEvent.setup();
    await user.click(typeButton('exchange'));
    await user.selectOptions(field(es.movements.fields.account), CAJA_ID);
    await user.selectOptions(destination(), DOLARES_ID);
    if (out !== '') await user.type(field(es.movements.fields.amountOut), out);
    if (into !== '') await user.type(field(es.movements.fields.amountIn), into);
    return { ...stub, user };
  }

  const describedBy = (control: HTMLElement) =>
    document.getElementById(control.getAttribute('aria-describedby')?.split(' ').pop() ?? '')
      ?.textContent;

  it('lists as transfer destination only the other accounts of the same currency and sends the transfer (AC-01, AC-02)', async () => {
    const { calls, user } = await transfer('1.500,50', four(answer(201, TRANSFER_SAVED)));
    expect(optionNames(destination())).toEqual([
      es.movements.fields.destinationAccountPlaceholder,
      'Banco (ARS)',
    ]);
    expect(screen.queryByLabelText(es.movements.fields.category)).toBeNull();
    expect(screen.queryByLabelText(es.movements.fields.rate)).toBeNull();

    await user.click(submit());

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(withoutId(posts(calls)[0]?.body)).toEqual({
      type: 'transfer',
      accountId: CAJA_ID,
      destinationAccountId: BANCO_ID,
      amount: '150050',
      occurredAt: NOW,
    });
  });

  it('lists as exchange destination only accounts of the other currency and sends no rate (AC-03, AC-04)', async () => {
    const { calls, user } = await exchange(
      '1.557.300,00',
      '1.000,00',
      four(answer(201, EXCHANGE_SAVED)),
    );
    expect(optionNames(destination())).toEqual([
      es.movements.fields.destinationAccountPlaceholder,
      'Dolares (USD)',
      'Ahorro (USD)',
    ]);
    expect(screen.queryByLabelText(es.movements.fields.rate)).toBeNull();

    await user.click(submit());

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    const body = withoutId(posts(calls)[0]?.body);
    expect(body).toEqual({
      type: 'exchange',
      accountId: CAJA_ID,
      destinationAccountId: DOLARES_ID,
      amount: '155730000',
      destinationAmount: '100000',
      occurredAt: NOW,
    });
    expect(body).not.toHaveProperty('rate');
  });

  it.each([
    ['1.557.300,00', '1.000,00', '1557,3000'],
    ['2.000,00', '3,00', '666,6667'],
  ])(
    'previews the implied rate for %s ARS and %s USD as %s (AC-05, AC-14)',
    async (out, into, expected) => {
      await exchange(out, into);

      expect(screen.getByRole('status').textContent).toContain(expected);
    },
  );

  it('previews 1,557.3000 in English (AC-05)', async () => {
    stubApi(four());
    renderApp(<CreateMovementContainer />, { locale: 'en' });
    await screen.findByLabelText(en.movements.fields.amount);
    const user = userEvent.setup();
    await user.click(typeButton('exchange', en));
    await user.selectOptions(screen.getByLabelText(en.movements.fields.account), CAJA_ID);
    await user.selectOptions(destination('en'), DOLARES_ID);
    await user.type(screen.getByLabelText(en.movements.fields.amountOut), '1,557,300.00');
    await user.type(screen.getByLabelText(en.movements.fields.amountIn), '1,000.00');

    expect(screen.getByRole('status').textContent).toContain('1,557.3000');
  });

  it('shows no rate until both amounts are valid and the range message when out of range (AC-14, AC-15)', async () => {
    const { user } = await exchange('0,01', '');
    expect(screen.getByRole('status').textContent).toContain(
      es.movements.exchange.impliedRateEmpty,
    );

    await user.type(field(es.movements.fields.amountIn), '1.000,00');

    expect(screen.getByRole('status').textContent).toContain(
      es.movements.exchange.impliedRateOutOfRange,
    );
  });

  it('rejects an amount of 0 or above 10^15 minor units on the client and sends nothing (invalid input) (AC-11)', async () => {
    const { calls, user } = await transfer('0');
    await user.click(submit());
    expect(await screen.findByText(es.movements.errors.amountNotPositive)).toBeDefined();

    await user.clear(field(es.movements.fields.amount));
    await user.type(field(es.movements.fields.amount), '10.000.000.000.000,01');
    await user.click(submit());
    expect(await screen.findByText(es.movements.errors.amountOutOfRange)).toBeDefined();
    expect(posts(calls)).toHaveLength(0);
  });

  it('rejects a zero amount entering the destination of an exchange, with no request (invalid input) (AC-11)', async () => {
    const { calls, user } = await exchange('100', '0');
    await user.click(submit());

    await waitFor(() => {
      expect(describedBy(field(es.movements.fields.amountIn))).toBe(
        es.movements.errors.amountNotPositive,
      );
    });
    expect(posts(calls)).toHaveLength(0);
  });

  it('requires a destination account and sends nothing without one (invalid input) (AC-02)', async () => {
    const { calls } = await open(four());
    const user = userEvent.setup();
    await user.click(typeButton('transfer'));
    await user.selectOptions(field(es.movements.fields.account), CAJA_ID);
    await user.type(field(es.movements.fields.amount), '100');
    await user.click(submit());

    expect(await screen.findByText(es.movements.errors.destinationRequired)).toBeDefined();
    expect(posts(calls)).toHaveLength(0);
    expect(document.activeElement).toBe(destination());
  });

  it('rejects a note over 500 characters on a transfer, with no request (invalid input) (AC-12)', async () => {
    const { calls, user } = await transfer('100');
    fireEvent.change(field(es.movements.fields.note), { target: { value: 'x'.repeat(501) } });
    await user.click(submit());

    expect(
      await screen.findByText(es.movements.errors.noteTooLong.replace('{max}', '500')),
    ).toBeDefined();
    expect(posts(calls)).toHaveLength(0);
  });

  it('rejects a later local date on an exchange, with no request (invalid input) (AC-07)', async () => {
    const { calls, user } = await exchange('1.557.300,00', '1.000,00');
    fireEvent.change(field(es.movements.fields.occurredAt), {
      target: { value: '2026-10-03T10:00' },
    });
    await user.click(submit());

    expect(await screen.findByText(es.errors.movementDateInFuture)).toBeDefined();
    expect(posts(calls)).toHaveLength(0);
  });

  it('shows a hint when the user has no second account for the transfer (AC-02)', async () => {
    await open();
    await userEvent.setup().click(typeButton('transfer'));

    expect(screen.getByText(es.movements.fields.destinationHintTransfer)).toBeDefined();
  });

  it.each([
    ['MOVEMENT_SAME_ACCOUNT', 'destination', es.errors.movementSameAccount],
    ['MOVEMENT_CURRENCY_MISMATCH', 'destination', es.errors.movementCurrencyMismatch],
    ['EXCHANGE_SAME_CURRENCY', 'destination', es.errors.exchangeSameCurrency],
    ['IMPLIED_RATE_OUT_OF_RANGE', 'amountIn', es.errors.impliedRateOutOfRange],
  ] as const)(
    'shows %s on the %s field (error path) (AC-02, AC-04, AC-15)',
    async (code, where, message) => {
      const { user } = await exchange('1.557.300,00', '1.000,00', four(answer(400, { code })));
      await user.click(submit());

      await waitFor(() => {
        const control =
          where === 'destination' ? destination() : field(es.movements.fields.amountIn);
        expect(control.getAttribute('aria-invalid')).toBe('true');
        expect(describedBy(control)).toBe(message);
      });
    },
  );

  it('shows the unarchive-first message for ACCOUNT_ARCHIVED on a transfer (error path) (AC-10)', async () => {
    const { user } = await transfer('100', four(answer(409, { code: 'ACCOUNT_ARCHIVED' })));
    await user.click(submit());

    await waitFor(() => {
      expect(describedBy(field(es.movements.fields.account))).toBe(
        es.movements.errors.accountArchived,
      );
    });
  });

  it('shows the too-many-requests message with the seconds from Retry-After on a transfer (error path) (AC-13)', async () => {
    const { user } = await transfer(
      '100',
      four(answer(429, { code: 'RATE_LIMITED' }, { 'Retry-After': '17' })),
    );
    await user.click(submit());

    expect((await screen.findByRole('alert')).textContent).toBe(
      es.movements.errors.rateLimited.replace('{seconds}', '17'),
    );
  });

  it('shows the implied rate returned by the API after saving an exchange (AC-05)', async () => {
    const { user } = await exchange('1.557.300,00', '1.000,00', four(answer(201, EXCHANGE_SAVED)));
    await user.click(submit());

    const status = await screen.findByRole('status');
    expect(status.textContent).toContain(
      es.movements.saved.impliedRate.replace('{rate}', '1557,3000'),
    );
  });

  it('shows no rate after saving a transfer (AC-01)', async () => {
    const { user } = await transfer('1.500,50', four(answer(201, TRANSFER_SAVED)));
    await user.click(submit());

    const status = await screen.findByRole('status');
    expect(status.textContent).toContain(es.movements.saved.title);
    // No rate line of any kind.
    expect(status.textContent).not.toContain(es.movements.saved.rate.split('{rate}')[0] ?? '');
  });

  it('redirects to sign in on a 401 (error path) (AC-01)', async () => {
    const { user, router } = await transfer(
      '100',
      four({
        ...answer(401, { code: 'UNAUTHENTICATED' }),
        'POST /auth/refresh': { status: 401, body: { code: 'UNAUTHENTICATED' } },
      }),
    );
    await user.click(submit());

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
  });

  it('shows the generic message on a server error and sends again on retry (error path) (AC-01)', async () => {
    const { calls, user } = await transfer(
      '100',
      four({
        [POST]: [
          { status: 500, body: { code: 'INTERNAL' } },
          { status: 201, body: TRANSFER_SAVED },
        ],
      }),
    );
    await user.click(submit());

    expect(await screen.findByText(es.errors.unexpected)).toBeDefined();
    expect(field(es.movements.fields.amount).value).toBe('100');
    await user.click(submit());
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(2);
    });
    expect(await screen.findByText(es.movements.saved.title)).toBeDefined();
  });
});

describe('CreateMovementContainer: tags (DISC-001-03d AC-03 to AC-06)', () => {
  const tagBox = () => screen.getByLabelText<HTMLInputElement>(es.movements.tags.label);
  const SUGGEST_VI = 'GET /tags?prefix=vi&limit=10';

  async function addTag(user: ReturnType<typeof userEvent.setup>, text: string) {
    await user.type(tagBox(), `${text}{Enter}`);
  }

  it('adds a chip on Enter and saves the chips in tags (AC-03)', async () => {
    const { calls } = await open();
    const user = await fill('100');
    await addTag(user, '  Viaje ');
    await addTag(user, 'Auto');

    expect(screen.getByText('Viaje')).toBeDefined();
    expect(tagBox().value).toBe('');
    await user.click(submit());

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).toMatchObject({ tags: ['Viaje', 'Auto'] });
  });

  it('does not submit the form when Enter is pressed in the tag box (AC-03)', async () => {
    const { calls } = await open();
    const user = await fill('100');
    await addTag(user, 'Viaje');

    expect(posts(calls)).toHaveLength(0);
  });

  it('sends no tags key when none was chosen (AC-03)', async () => {
    const { calls } = await open();
    const user = await fill('100');
    await user.click(submit());

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).not.toHaveProperty('tags');
  });

  it('adds a chip on a comma too (AC-03)', async () => {
    await open();
    const user = userEvent.setup();
    await user.type(tagBox(), 'Viaje,');

    expect(screen.getByText('Viaje')).toBeDefined();
    expect(tagBox().value).toBe('');
  });

  it('does not add a tag equal to a chosen one in another case (AC-03)', async () => {
    const { calls } = await open();
    const user = await fill('100');
    await addTag(user, 'Viaje');
    await addTag(user, 'viaje');
    await user.click(submit());

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).toMatchObject({ tags: ['Viaje'] });
  });

  it('refuses an 11th tag with the limit message and does not send it (invalid input) (AC-04)', async () => {
    const { calls } = await open();
    const user = await fill('100');
    for (let i = 1; i <= 10; i += 1) await addTag(user, `t${i}`);
    await addTag(user, 'once');

    expect(screen.getByText(es.movements.tags.errors.limit.replace('{limit}', '10'))).toBeDefined();
    expect(screen.queryByText('once')).toBeNull();
    await user.click(submit());
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    const sent = (posts(calls)[0]?.body as { tags: string[] }).tags;
    expect(sent).toHaveLength(10);
    expect(sent).not.toContain('once');
  });

  it('refuses an empty tag and a 31-character tag in the field (invalid input) (AC-06)', async () => {
    const { calls } = await open();
    const user = await fill('100');
    await user.type(tagBox(), '   {Enter}');
    expect(screen.getByText(es.movements.tags.errors.empty)).toBeDefined();
    expect(tagBox().getAttribute('aria-invalid')).toBe('true');

    fireEvent.change(tagBox(), { target: { value: 'x'.repeat(31) } });
    await user.type(tagBox(), '{Enter}');
    expect(screen.getByText(es.movements.tags.errors.tooLong.replace('{max}', '30'))).toBeDefined();

    await user.click(submit());
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).not.toHaveProperty('tags');
  });

  it('accepts a tag of exactly 30 characters (AC-06)', async () => {
    await open();
    const user = userEvent.setup();
    fireEvent.change(tagBox(), { target: { value: 'x'.repeat(30) } });
    await user.type(tagBox(), '{Enter}');

    expect(screen.getByText('x'.repeat(30))).toBeDefined();
  });

  it('removes a chip with its button (AC-03)', async () => {
    const { calls } = await open();
    const user = await fill('100');
    await addTag(user, 'Viaje');
    await user.click(
      screen.getByRole('button', { name: es.movements.tags.remove.replace('{tag}', 'Viaje') }),
    );

    expect(screen.queryByText('Viaje')).toBeNull();
    await user.click(submit());
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).not.toHaveProperty('tags');
  });

  it('shows the stored tags for the typed prefix and chooses one with its stored spelling (AC-05)', async () => {
    const { calls } = await open(
      routes({ [SUGGEST_VI]: { status: 200, body: { items: ['Viaje', 'Vivero'] } } }),
    );
    const user = await fill('100');
    await user.type(tagBox(), 'vi');

    const list = await screen.findByRole('list', { name: es.movements.tags.suggestions });
    expect(list.textContent).toContain('Vivero');
    await user.click(screen.getByRole('button', { name: 'Viaje' }));

    expect(tagBox().value).toBe('');
    await user.click(submit());
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).toMatchObject({ tags: ['Viaje'] });
  });

  it('shows no banner when the suggestion request fails and saving still works (error path) (AC-05)', async () => {
    const { calls } = await open(
      routes({ [SUGGEST_VI]: { status: 500, body: { code: 'INTERNAL' } } }),
    );
    const user = await fill('100');
    await user.type(tagBox(), 'vi');
    await waitFor(() => {
      expect(calls.some((call) => call.path.startsWith('/tags'))).toBe(true);
    });

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(es.errors.unexpected)).toBeNull();
    await user.type(tagBox(), '{Enter}');
    await user.click(submit());
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).toMatchObject({ tags: ['vi'] });
  });

  it('shows the generic form error for VALIDATION_FAILED and keeps the typed data (error path) (AC-04)', async () => {
    await open(routes({ [POST]: { status: 400, body: { code: 'VALIDATION_FAILED' } } }));
    const user = await fill('100');
    await addTag(user, 'Viaje');
    await user.click(submit());

    expect(await screen.findByText(es.errors.validationFailed)).toBeDefined();
    expect(field(es.movements.fields.amount).value).toBe('100');
    expect(screen.getByText('Viaje')).toBeDefined();
  });

  it('redirects to sign in when saving with tags answers 401 (error path) (AC-03)', async () => {
    const stub = await open(
      routes({
        [POST]: { status: 401, body: { code: 'UNAUTHENTICATED' } },
        'POST /auth/refresh': { status: 401, body: { code: 'UNAUTHENTICATED' } },
      }),
    );
    const user = await fill('100');
    await addTag(user, 'Viaje');
    await user.click(submit());

    await waitFor(() => {
      expect(stub.router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
  });

  it('reaches the tag box by keyboard from the note and adds a tag without a mouse (AC-03)', async () => {
    await open();
    const user = userEvent.setup();
    field(es.movements.fields.note).focus();
    await user.tab();

    expect(document.activeElement).toBe(tagBox());
    await user.keyboard('Viaje{Enter}');
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: es.movements.tags.remove.replace('{tag}', 'Viaje') }),
    );
  });

  it('labels the tag field in English too (AC-03)', async () => {
    await open(routes(), 'en');

    expect(screen.getByLabelText(en.movements.tags.label)).toBeDefined();
  });
});

describe('CreateMovementContainer without an account (A4)', () => {
  it.each(['es', 'en'] as const)(
    'asks for an account first and offers to create one that returns to the expense (%s)',
    async (locale) => {
      stubApi(routes({ [ACCOUNTS]: accountPage([]) }));
      renderApp(<CreateMovementContainer initialType="expense" />, { locale });
      const catalog = CATALOGS[locale].movements.noAccount;

      expect(await screen.findByRole('heading', { name: catalog.title })).toBeDefined();
      expect(screen.getByRole('link', { name: catalog.action }).getAttribute('href')).toContain(
        '/accounts/new?for=expense',
      );
      expect(
        screen.queryByRole('button', { name: CATALOGS[locale].movements.form.submit }),
      ).toBeNull();
    },
  );
});
