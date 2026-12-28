// @vitest-environment happy-dom
import { ACCOUNT_NAME_MAX_LENGTH, formatMoney, type AccountResponse } from '@pesly/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { AccountsContainer } from '../src/features/accounts/containers/accounts-container';
import { CreateAccountContainer } from '../src/features/accounts/containers/create-account-container';
import { writeSessionPointer } from '../src/lib/local-store/session-pointer';
import { CATALOGS, renderApp, stubApi, type ApiCall } from './support/render-app';
import { pickSegment, segmentValue } from './support/segmented';

const { es, en } = CATALOGS;

const ACTIVE = 'GET /accounts?archived=false&limit=100';
const ARCHIVED = 'GET /accounts?archived=true&limit=100';

function account(overrides: Partial<AccountResponse> = {}): AccountResponse {
  return {
    id: 'a1',
    name: 'Caja',
    type: 'cash',
    currency: 'ARS',
    openingBalance: '0',
    balance: '150000',
    includeInAvailable: true,
    archived: false,
    archivedAt: null,
    createdAt: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

interface Totals {
  availableTotals: Record<'ARS' | 'USD', string>;
  netWorthTotals: Record<'ARS' | 'USD', string>;
  debtTotals: Record<'ARS' | 'USD', string>;
  creditCardCount: number;
}

function list(items: AccountResponse[], overrides: Partial<Totals> = {}) {
  const body: Totals & Record<string, unknown> = {
    availableTotals: { ARS: '0', USD: '0' },
    netWorthTotals: { ARS: '0', USD: '0' },
    debtTotals: { ARS: '0', USD: '0' },
    creditCardCount: 0,
    ...overrides,
    items,
    total: items.length,
    limit: 100,
    offset: 0,
  };
  return { status: 200, body };
}

function money(value: bigint, currency: 'ARS' | 'USD', locale: 'es' | 'en'): string {
  return formatMoney(value, currency, locale).replace(/\s+/g, ' ');
}

/** The text of the value shown next to a headline label inside a currency's group. */
function headlineValue(locale: 'es' | 'en', currency: 'ARS' | 'USD', label: string): string {
  const group = screen.getByRole('group', { name: CATALOGS[locale].accounts.currencies[currency] });
  return within(group).getByText(label).nextElementSibling?.textContent ?? '';
}

const CAJA = account();
const DOLARES = account({ id: 'a2', name: 'Dolares', currency: 'USD', balance: '-2550' });

describe('AccountsContainer', () => {
  it('lists the active accounts with locale-formatted balances and the headline totals (AC-14, AC-16)', async () => {
    const { calls } = stubApi({
      [ACTIVE]: list([CAJA, DOLARES], {
        availableTotals: { ARS: '150000', USD: '0' },
        netWorthTotals: { ARS: '140000', USD: '-2550' },
      }),
    });
    renderApp(<AccountsContainer />, { locale: 'es' });

    const row = await screen.findByRole('listitem', { name: 'Caja' });
    expect(within(row).getByText(money(150000n, 'ARS', 'es'))).toBeDefined();
    expect(headlineValue('es', 'ARS', es.accounts.headline.available)).toBe(
      formatMoney(150000n, 'ARS', 'es'),
    );
    expect(headlineValue('es', 'ARS', es.accounts.headline.netWorth)).toBe(
      formatMoney(140000n, 'ARS', 'es'),
    );
    expect(headlineValue('es', 'USD', es.accounts.headline.available)).toBe(
      formatMoney(0n, 'USD', 'es'),
    );
    expect(headlineValue('es', 'USD', es.accounts.headline.netWorth)).toBe(
      formatMoney(-2550n, 'USD', 'es'),
    );
    expect(calls.map((call) => call.path)).toEqual(['/accounts?archived=false&limit=100']);
  });

  it('formats amounts in the English locale too', async () => {
    stubApi({ [ACTIVE]: list([CAJA], { availableTotals: { ARS: '150000', USD: '0' } }) });
    renderApp(<AccountsContainer />, { locale: 'en' });

    const row = await screen.findByRole('listitem', { name: 'Caja' });
    expect(within(row).getByText(money(150000n, 'ARS', 'en'))).toBeDefined();
    expect(headlineValue('en', 'ARS', en.accounts.headline.available)).toBe(
      formatMoney(150000n, 'ARS', 'en'),
    );
    expect(screen.getAllByText(en.accounts.headline.netWorth)).toHaveLength(2);
  });

  it('shows a negative balance as created (AC-17)', async () => {
    stubApi({ [ACTIVE]: list([account({ balance: '-150000' })]) });
    renderApp(<AccountsContainer />);

    const row = await screen.findByRole('listitem', { name: 'Caja' });
    expect(within(row).getByText(money(-150000n, 'ARS', 'es'))).toBeDefined();
  });

  it('shows the loading state first and the empty state without accounts', async () => {
    stubApi({ [ACTIVE]: list([]) });
    renderApp(<AccountsContainer />);

    expect(screen.getByRole('status').textContent).toBe(es.app.loading);
    expect(await screen.findByText(es.accounts.list.empty)).toBeDefined();
  });

  it('renders an account name containing markup as literal text (NFR-05)', async () => {
    const name = '<img src=x onerror="alert(1)">';
    stubApi({ [ACTIVE]: list([account({ name })]) });
    const { container } = renderApp(<AccountsContainer />);

    expect((await screen.findAllByText(name)).length).toBeGreaterThan(0);
    expect(container.querySelector('img')).toBeNull();
  });

  it('shows the retry state when the API is unreachable and loads on retry (error path)', async () => {
    stubApi({ [ACTIVE]: ['network-error', list([CAJA])] });
    renderApp(<AccountsContainer />, { locale: 'en' });

    expect(await screen.findByText(en.errors.network)).toBeDefined();
    expect(screen.queryByRole('list')).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: en.app.retry }));

    expect(await screen.findByRole('listitem', { name: 'Caja' })).toBeDefined();
    expect(screen.queryByText(en.errors.network)).toBeNull();
  });

  it('sends the user to sign-in when the session is gone', async () => {
    stubApi({ [ACTIVE]: { status: 401, body: { code: 'UNAUTHENTICATED' } } });
    const { router } = renderApp(<AccountsContainer />);

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
  });

  it('renames inline and shows the new name (AC-06)', async () => {
    const { calls } = stubApi({
      [ACTIVE]: list([CAJA]),
      'PATCH /accounts/a1': { status: 200, body: account({ name: 'Billetera' }) },
    });
    renderApp(<AccountsContainer />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /^Renombrar/ }));
    const field = screen.getByLabelText(es.accounts.actions.renameField.replace('{name}', 'Caja'));
    await user.clear(field);
    await user.type(field, '  Billetera ');
    await user.click(screen.getByRole('button', { name: es.accounts.actions.save }));

    expect(await screen.findByRole('listitem', { name: 'Billetera' })).toBeDefined();
    expect(screen.queryByRole('listitem', { name: 'Caja' })).toBeNull();
    expect(screen.queryByLabelText(/Nuevo nombre/)).toBeNull();
    const patch = calls.find((call) => call.method === 'PATCH');
    expect(patch?.body).toEqual({ name: 'Billetera' });
  });

  it('keeps the rename open with the duplicate-name message (AC-13)', async () => {
    stubApi({
      [ACTIVE]: list([CAJA]),
      'PATCH /accounts/a1': { status: 409, body: { code: 'ACCOUNT_NAME_TAKEN' } },
    });
    renderApp(<AccountsContainer />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /^Renombrar/ }));
    const field = screen.getByLabelText(es.accounts.actions.renameField.replace('{name}', 'Caja'));
    await user.clear(field);
    await user.type(field, 'Banco');
    await user.click(screen.getByRole('button', { name: es.accounts.actions.save }));

    expect(await screen.findByText(es.errors.accountNameTaken)).toBeDefined();
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });

  it('does not send an empty new name', async () => {
    const { calls } = stubApi({ [ACTIVE]: list([CAJA]) });
    renderApp(<AccountsContainer />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /^Renombrar/ }));
    await user.clear(
      screen.getByLabelText(es.accounts.actions.renameField.replace('{name}', 'Caja')),
    );
    await user.click(screen.getByRole('button', { name: es.accounts.actions.save }));

    expect(await screen.findByText(es.accounts.errors.nameRequired)).toBeDefined();
    expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(0);
  });

  it('does not send a new name with a zero-width character and says why (AC-20)', async () => {
    const { calls } = stubApi({ [ACTIVE]: list([CAJA]) });
    renderApp(<AccountsContainer />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /^Renombrar/ }));
    const field = screen.getByLabelText(es.accounts.actions.renameField.replace('{name}', 'Caja'));
    await user.clear(field);
    await user.type(field, 'Banco\u200B');
    await user.click(screen.getByRole('button', { name: es.accounts.actions.save }));

    expect(await screen.findByText(es.accounts.errors.nameInvalidCharacters)).toBeDefined();
    expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(0);
  });

  it('cancels a rename without calling the API', async () => {
    const { calls } = stubApi({ [ACTIVE]: list([CAJA]) });
    renderApp(<AccountsContainer />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /^Renombrar/ }));
    await user.click(screen.getByRole('button', { name: es.accounts.actions.cancel }));

    expect(screen.queryByLabelText(/Nuevo nombre/)).toBeNull();
    expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(0);
  });

  describe('set balance (FEAT-012)', () => {
    const POST = 'POST /accounts/a1/balance';
    const STATUS = 'GET /auth/2fa';
    const TWO_FACTOR_OFF = { status: 200, body: { enabled: false, recoveryCodesRemaining: 0 } };
    const TWO_FACTOR_ON = { status: 200, body: { enabled: true, recoveryCodesRemaining: 8 } };
    const t = es.accounts.setBalance;

    const ADJUSTMENT = {
      id: 'm1',
      type: 'adjustment',
      accountId: 'a1',
      categoryId: null,
      destinationAccountId: null,
      amount: '50000',
      destinationAmount: null,
      occurredAt: '2026-10-13T12:00:00.000Z',
      note: null,
      rate: null,
      rateSource: null,
      rateType: null,
      createdAt: '2026-10-13T12:00:00.000Z',
      tags: [],
    };

    async function openDialog() {
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: /^Fijar saldo/ }));
      const dialog = await screen.findByRole('dialog');
      return { user, dialog };
    }

    function confirmButton() {
      return screen.getByRole<HTMLButtonElement>('button', { name: t.confirm });
    }

    const posts = (calls: ApiCall[]) => calls.filter((call) => call.method === 'POST');

    it('sends the target, shows the new balance, closes the dialog and reads the totals again (AC-01, AC-10)', async () => {
      const updated = account({ balance: '200000' });
      const { calls } = stubApi({
        [ACTIVE]: [list([CAJA]), list([updated])],
        [STATUS]: TWO_FACTOR_OFF,
        [POST]: { status: 200, body: { account: updated, adjustment: ADJUSTMENT } },
      });
      renderApp(<AccountsContainer />);

      const { user } = await openDialog();
      await user.type(screen.getByLabelText(t.target), '2000');
      await user.click(confirmButton());

      const row = await screen.findByRole('listitem', { name: 'Caja' });
      expect(await within(row).findByText(money(200000n, 'ARS', 'es'))).toBeDefined();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(posts(calls).map((call) => call.body)).toEqual([{ balance: '200000' }]);
      await waitFor(() => {
        expect(
          calls.filter((call) => call.method === 'GET' && call.path.startsWith('/accounts')),
        ).toHaveLength(2);
      });
    });

    it('asks nothing of the user with 2FA off and checks the status once per opening (AC-19)', async () => {
      const { calls } = stubApi({ [ACTIVE]: list([CAJA]), [STATUS]: TWO_FACTOR_OFF });
      renderApp(<AccountsContainer />);

      await openDialog();

      expect(screen.queryByLabelText(t.code)).toBeNull();
      expect(calls.filter((call) => call.path === '/auth/2fa')).toHaveLength(1);
    });

    it('asks for the code with 2FA on and sends it with the balance (AC-19)', async () => {
      const updated = account({ balance: '200000' });
      const { calls } = stubApi({
        [ACTIVE]: list([CAJA]),
        [STATUS]: TWO_FACTOR_ON,
        [POST]: { status: 200, body: { account: updated, adjustment: ADJUSTMENT } },
      });
      renderApp(<AccountsContainer />);

      const { user } = await openDialog();
      await user.type(await screen.findByLabelText(t.code), '123456');
      await user.type(screen.getByLabelText(t.target), '2000');
      await user.click(confirmButton());

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(posts(calls).map((call) => call.body)).toEqual([
        { balance: '200000', secondFactorCode: '123456' },
      ]);
    });

    it('error: a wrong code shows the invalid-code message on the code field and keeps the dialog open (AC-20)', async () => {
      stubApi({
        [ACTIVE]: list([CAJA]),
        [STATUS]: TWO_FACTOR_ON,
        [POST]: { status: 401, body: { code: 'TOTP_INVALID' } },
      });
      renderApp(<AccountsContainer />);

      const { user } = await openDialog();
      const code = await screen.findByLabelText(t.code);
      await user.type(code, '123456');
      await user.type(screen.getByLabelText(t.target), '2000');
      await user.click(confirmButton());

      expect(await screen.findByText(es.errors.codeInvalid)).toBeDefined();
      expect(code.getAttribute('aria-invalid')).toBe('true');
      expect(screen.getByRole('dialog')).toBeDefined();
      expect(screen.getByLabelText<HTMLInputElement>(t.target).value).toBe('2.000');
    });

    it('error: a code refusal while no code field is shown says so and reads the 2FA status again', async () => {
      const { calls } = stubApi({
        [ACTIVE]: list([CAJA]),
        [STATUS]: [TWO_FACTOR_OFF, TWO_FACTOR_ON],
        [POST]: { status: 401, body: { code: 'TOTP_INVALID' } },
      });
      renderApp(<AccountsContainer />);

      const { user } = await openDialog();
      expect(screen.queryByLabelText(t.code)).toBeNull();
      await user.type(screen.getByLabelText(t.target), '2000');
      await user.click(confirmButton());

      expect(await screen.findByText(es.errors.codeInvalid)).toBeDefined();
      expect(await screen.findByLabelText(t.code)).toBeDefined();
      expect(calls.filter((call) => call.path === '/auth/2fa')).toHaveLength(2);
      expect(screen.getByRole('dialog')).toBeDefined();
    });

    it('error: exhausted attempts show the too-many-attempts message and keep the dialog open (AC-20)', async () => {
      stubApi({
        [ACTIVE]: list([CAJA]),
        [STATUS]: TWO_FACTOR_ON,
        [POST]: { status: 429, body: { code: 'RATE_LIMITED' } },
      });
      renderApp(<AccountsContainer />);

      const { user } = await openDialog();
      await user.type(await screen.findByLabelText(t.code), '123456');
      await user.type(screen.getByLabelText(t.target), '2000');
      await user.click(confirmButton());

      expect(await screen.findByText(es.errors.retryLater)).toBeDefined();
      expect(screen.getByRole('dialog')).toBeDefined();
    });

    it('does not send an equal target, invalid text or an out-of-range amount (AC-11, AC-12)', async () => {
      const { calls } = stubApi({ [ACTIVE]: list([CAJA]), [STATUS]: TWO_FACTOR_OFF });
      renderApp(<AccountsContainer />);

      const { user } = await openDialog();
      const target = screen.getByLabelText(t.target);
      await user.type(target, '1500');
      expect(screen.getByText(t.noDifference)).toBeDefined();
      await user.clear(target);
      await user.type(target, '-');
      expect(screen.getByText(es.accounts.errors.amountInvalid)).toBeDefined();
      await user.clear(target);
      await user.type(target, '10000000000000,01');
      expect(screen.getByText(/no puede superar/)).toBeDefined();

      expect(confirmButton().disabled).toBe(true);
      expect(posts(calls)).toHaveLength(0);
    });

    it('error: an archived account answers 409 with the archived message and keeps the dialog (AC-14)', async () => {
      stubApi({
        [ACTIVE]: list([CAJA]),
        [STATUS]: TWO_FACTOR_OFF,
        [POST]: { status: 409, body: { code: 'ACCOUNT_ARCHIVED' } },
      });
      renderApp(<AccountsContainer />);

      const { user } = await openDialog();
      await user.type(screen.getByLabelText(t.target), '2000');
      await user.click(confirmButton());

      expect(await screen.findByText(t.errors.archived)).toBeDefined();
      expect(screen.getByRole('dialog')).toBeDefined();
    });

    it('error: a credit card answers 422 on the id and says so', async () => {
      stubApi({
        [ACTIVE]: list([CAJA]),
        [STATUS]: TWO_FACTOR_OFF,
        [POST]: { status: 422, body: { code: 'VALIDATION_FAILED', fields: ['params.id'] } },
      });
      renderApp(<AccountsContainer />);

      const { user } = await openDialog();
      await user.type(screen.getByLabelText(t.target), '2000');
      await user.click(confirmButton());

      expect(await screen.findByText(t.errors.creditCard)).toBeDefined();
    });

    it('error: a refused balance shows the amount message on the target field', async () => {
      stubApi({
        [ACTIVE]: list([CAJA]),
        [STATUS]: TWO_FACTOR_OFF,
        [POST]: { status: 400, body: { code: 'VALIDATION_FAILED', fields: ['body.balance'] } },
      });
      renderApp(<AccountsContainer />);

      const { user } = await openDialog();
      await user.type(screen.getByLabelText(t.target), '2000');
      await user.click(confirmButton());

      expect(await screen.findByText(/no puede superar/)).toBeDefined();
      expect(screen.getByLabelText(t.target).getAttribute('aria-invalid')).toBe('true');
    });

    it('error: a 404 closes the dialog and reads the list again (AC-16)', async () => {
      const { calls } = stubApi({
        [ACTIVE]: [list([CAJA]), list([])],
        [STATUS]: TWO_FACTOR_OFF,
        [POST]: { status: 404, body: { code: 'NOT_FOUND' } },
      });
      renderApp(<AccountsContainer />);

      const { user } = await openDialog();
      await user.type(screen.getByLabelText(t.target), '2000');
      await user.click(confirmButton());

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      await waitFor(() => {
        expect(screen.queryByRole('listitem', { name: 'Caja' })).toBeNull();
      });
      expect(calls.filter((call) => call.path.startsWith('/accounts?'))).toHaveLength(2);
    });

    it('error: a network failure shows an inline error and changes no state', async () => {
      stubApi({
        [ACTIVE]: list([CAJA]),
        [STATUS]: TWO_FACTOR_OFF,
        [POST]: 'network-error',
      });
      renderApp(<AccountsContainer />);

      const { user } = await openDialog();
      await user.type(screen.getByLabelText(t.target), '2000');
      await user.click(confirmButton());

      expect(await screen.findByText(es.errors.network)).toBeDefined();
      expect(screen.getByRole('dialog')).toBeDefined();
      const row = screen.getByRole('listitem', { name: 'Caja' });
      expect(within(row).getByText(money(150000n, 'ARS', 'es'))).toBeDefined();
    });

    it('error: sends the user to sign-in when the session is gone', async () => {
      stubApi({
        [ACTIVE]: list([CAJA]),
        [STATUS]: TWO_FACTOR_OFF,
        [POST]: { status: 401, body: { code: 'UNAUTHENTICATED' } },
        'POST /auth/refresh': { status: 401, body: { code: 'UNAUTHENTICATED' } },
      });
      const { router } = renderApp(<AccountsContainer />);

      const { user } = await openDialog();
      await user.type(screen.getByLabelText(t.target), '2000');
      await user.click(confirmButton());

      await waitFor(() => {
        expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
      });
    });

    it('error: cannot confirm when the 2FA status could not be read, and says why', async () => {
      stubApi({ [ACTIVE]: list([CAJA]), [STATUS]: 'network-error' });
      renderApp(<AccountsContainer />);

      const { user } = await openDialog();
      await user.type(screen.getByLabelText(t.target), '2000');

      expect(await screen.findByText(es.errors.network)).toBeDefined();
      expect(confirmButton().disabled).toBe(true);
    });

    it('offline: confirm is disabled with the connection message and nothing is sent or queued (AC-18)', async () => {
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
      try {
        const { calls } = stubApi({ [ACTIVE]: list([CAJA]), [STATUS]: TWO_FACTOR_OFF });
        renderApp(<AccountsContainer />);

        const { user } = await openDialog();
        await user.type(screen.getByLabelText(t.target), '2000');
        await user.click(confirmButton());

        expect(screen.getByText(t.offline)).toBeDefined();
        expect(confirmButton().disabled).toBe(true);
        expect(posts(calls)).toHaveLength(0);
      } finally {
        Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
      }
    });

    it('cancels without calling the API and gives focus back to the row action (NFR-05)', async () => {
      const { calls } = stubApi({ [ACTIVE]: list([CAJA]), [STATUS]: TWO_FACTOR_OFF });
      renderApp(<AccountsContainer />);

      const { user } = await openDialog();
      const opener = screen.getByRole('button', { name: /^Fijar saldo/ });
      await user.click(screen.getByRole('button', { name: es.accounts.actions.cancel }));

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.activeElement).toBe(opener);
      expect(posts(calls)).toHaveLength(0);
    });

    it('closes the dialog when another row action starts', async () => {
      stubApi({ [ACTIVE]: list([CAJA]), [STATUS]: TWO_FACTOR_OFF });
      renderApp(<AccountsContainer />);

      const { user } = await openDialog();
      await user.click(screen.getByRole('button', { name: /^Renombrar/ }));

      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('archives an account out of the active view and unarchives it from the archived view (AC-07, AC-08)', async () => {
    const archived = account({ archived: true, archivedAt: '2026-10-02T00:00:00.000Z' });
    const { calls } = stubApi({
      [ACTIVE]: [list([CAJA, DOLARES]), list([DOLARES]), list([CAJA, DOLARES])],
      [ARCHIVED]: [list([archived]), list([])],
      'POST /accounts/a1/archive': { status: 200, body: archived },
      'POST /accounts/a1/unarchive': { status: 200, body: CAJA },
    });
    renderApp(<AccountsContainer />);
    const user = userEvent.setup();

    const row = await screen.findByRole('listitem', { name: 'Caja' });
    await user.click(within(row).getByRole('button', { name: /^Archivar/ }));
    await waitFor(() => {
      expect(screen.queryByRole('listitem', { name: 'Caja' })).toBeNull();
    });
    expect(screen.getByRole('listitem', { name: 'Dolares' })).toBeDefined();

    await user.click(screen.getByRole('button', { name: es.accounts.list.showArchived }));
    const archivedRow = await screen.findByRole('listitem', { name: 'Caja' });
    await user.click(within(archivedRow).getByRole('button', { name: /^Desarchivar/ }));
    expect(await screen.findByText(es.accounts.list.emptyArchived)).toBeDefined();

    await user.click(screen.getByRole('button', { name: es.accounts.list.showActive }));
    expect(await screen.findByRole('listitem', { name: 'Caja' })).toBeDefined();
    expect(calls.filter((call) => call.method === 'POST').map((call) => call.path)).toEqual([
      '/accounts/a1/archive',
      '/accounts/a1/unarchive',
    ]);
  });

  it('asks for confirmation before deleting and then removes the row (AC-09)', async () => {
    const { calls } = stubApi({
      [ACTIVE]: [list([CAJA, DOLARES]), list([DOLARES])],
      'DELETE /accounts/a1': { status: 204 },
    });
    renderApp(<AccountsContainer />);
    const user = userEvent.setup();

    const row = await screen.findByRole('listitem', { name: 'Caja' });
    await user.click(within(row).getByRole('button', { name: /^Eliminar/ }));

    expect(
      screen.getByText(es.accounts.actions.confirmDelete.replace('{name}', 'Caja')),
    ).toBeDefined();
    expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: es.accounts.actions.confirmDeleteYes }));

    await waitFor(() => {
      expect(screen.queryByRole('listitem', { name: 'Caja' })).toBeNull();
    });
    expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(1);
  });

  it('does not delete when the confirmation is cancelled', async () => {
    const { calls } = stubApi({ [ACTIVE]: list([CAJA]) });
    renderApp(<AccountsContainer />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /^Eliminar/ }));
    await user.click(screen.getByRole('button', { name: es.accounts.actions.cancel }));

    expect(screen.queryByText(es.accounts.actions.confirmDeleteYes)).toBeNull();
    expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(0);
  });

  it('answers a refused deletion with the message and an archive-instead action (AC-10)', async () => {
    const archived = account({ archived: true, archivedAt: '2026-10-02T00:00:00.000Z' });
    const { calls } = stubApi({
      [ACTIVE]: [list([CAJA]), list([])],
      'DELETE /accounts/a1': { status: 409, body: { code: 'ACCOUNT_HAS_MOVEMENTS' } },
      'POST /accounts/a1/archive': { status: 200, body: archived },
    });
    renderApp(<AccountsContainer />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /^Eliminar/ }));
    await user.click(screen.getByRole('button', { name: es.accounts.actions.confirmDeleteYes }));

    expect(await screen.findByText(es.errors.accountHasMovements)).toBeDefined();
    expect(screen.getByRole('listitem', { name: 'Caja' })).toBeDefined();

    await user.click(screen.getByRole('button', { name: es.accounts.actions.archiveInstead }));

    expect(await screen.findByText(es.accounts.list.empty)).toBeDefined();
    expect(screen.queryByText(es.errors.accountHasMovements)).toBeNull();
    expect(calls.filter((call) => call.method === 'POST').map((call) => call.path)).toEqual([
      '/accounts/a1/archive',
    ]);
  });

  it('shows an unreachable API during an action in an alert and keeps the row', async () => {
    stubApi({ [ACTIVE]: list([CAJA]), 'POST /accounts/a1/archive': 'network-error' });
    renderApp(<AccountsContainer />, { locale: 'en' });

    await userEvent.setup().click(await screen.findByRole('button', { name: /^Archive/ }));

    expect((await screen.findByRole('alert')).textContent).toContain(en.errors.network);
    expect(screen.getByRole('listitem', { name: 'Caja' })).toBeDefined();
  });
});

describe('AccountsContainer include in available setting', () => {
  const PUT = 'PUT /accounts/a1/include-in-available';
  const AHORRO = account({ id: 'a3', name: 'Ahorro', type: 'savings', includeInAvailable: false });
  const VISA = account({
    id: 'c1',
    name: 'Visa',
    type: 'credit_card',
    balance: '-45000',
    includeInAvailable: false,
  });

  function checkbox(name: string): HTMLInputElement {
    return screen.getByRole<HTMLInputElement>('checkbox', {
      name: `${es.accounts.fields.includeInAvailable} ${name}`,
    });
  }

  it('calls the API, updates the row and reloads the totals (AC-07)', async () => {
    const excluded = account({ includeInAvailable: false });
    const { calls } = stubApi({
      [ACTIVE]: [
        list([CAJA], {
          availableTotals: { ARS: '150000', USD: '0' },
          netWorthTotals: { ARS: '150000', USD: '0' },
        }),
        list([excluded], {
          availableTotals: { ARS: '0', USD: '0' },
          netWorthTotals: { ARS: '150000', USD: '0' },
        }),
      ],
      [PUT]: { status: 200, body: excluded },
    });
    renderApp(<AccountsContainer />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('checkbox', { name: /Caja$/ }));

    await waitFor(() => {
      expect(checkbox('Caja').checked).toBe(false);
    });
    await waitFor(() => {
      expect(headlineValue('es', 'ARS', es.accounts.headline.available)).toBe(
        formatMoney(0n, 'ARS', 'es'),
      );
    });
    expect(headlineValue('es', 'ARS', es.accounts.headline.netWorth)).toBe(
      formatMoney(150000n, 'ARS', 'es'),
    );
    const put = calls.find((call) => call.method === 'PUT');
    expect(put?.body).toEqual({ includeInAvailable: false });
    expect(calls.filter((call) => call.method === 'GET')).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('includes an excluded account when its checkbox is checked (AC-07)', async () => {
    const included = account({
      id: 'a3',
      name: 'Ahorro',
      type: 'savings',
      includeInAvailable: true,
    });
    const { calls } = stubApi({
      [ACTIVE]: [list([AHORRO]), list([included])],
      'PUT /accounts/a3/include-in-available': { status: 200, body: included },
    });
    renderApp(<AccountsContainer />);

    await userEvent.setup().click(await screen.findByRole('checkbox', { name: /Ahorro$/ }));

    await waitFor(() => {
      expect(checkbox('Ahorro').checked).toBe(true);
    });
    expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
      includeInAvailable: true,
    });
  });

  it('shows the cards under Debt with the API total and no checkbox for them (AC-11, AC-19)', async () => {
    stubApi({
      [ACTIVE]: list([CAJA, VISA], {
        creditCardCount: 1,
        debtTotals: { ARS: '-45000', USD: '0' },
      }),
    });
    renderApp(<AccountsContainer />);

    const debt = await screen.findByRole('region', { name: es.accounts.debt.title });
    expect(within(debt).getByRole('listitem', { name: 'Visa' })).toBeDefined();
    expect(within(debt).queryByRole('checkbox')).toBeNull();
    expect(within(debt).getByText(es.accounts.currencies.ARS).nextElementSibling?.textContent).toBe(
      formatMoney(-45000n, 'ARS', 'es'),
    );
  });

  it('keeps the previous value and shows the alert on 409 ACCOUNT_ARCHIVED (AC-12)', async () => {
    const { calls } = stubApi({
      [ACTIVE]: list([CAJA]),
      [PUT]: { status: 409, body: { code: 'ACCOUNT_ARCHIVED' } },
    });
    renderApp(<AccountsContainer />);

    await userEvent.setup().click(await screen.findByRole('checkbox', { name: /Caja$/ }));

    expect((await screen.findByRole('alert')).textContent).toContain(es.errors.accountArchived);
    expect(checkbox('Caja').checked).toBe(true);
    expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1);
  });

  it('keeps the previous value and shows the alert on a network failure (error path)', async () => {
    stubApi({ [ACTIVE]: list([CAJA]), [PUT]: 'network-error' });
    renderApp(<AccountsContainer />, { locale: 'en' });

    await userEvent.setup().click(await screen.findByRole('checkbox', { name: /Caja$/ }));

    expect((await screen.findByRole('alert')).textContent).toContain(en.errors.network);
    expect(
      screen.getByRole<HTMLInputElement>('checkbox', {
        name: `${en.accounts.fields.includeInAvailable} Caja`,
      }).checked,
    ).toBe(true);
  });

  it('sends the user to sign-in on a 401 (error path)', async () => {
    stubApi({
      [ACTIVE]: list([CAJA]),
      [PUT]: { status: 401, body: { code: 'UNAUTHENTICATED' } },
    });
    const { router } = renderApp(<AccountsContainer />);

    await userEvent.setup().click(await screen.findByRole('checkbox', { name: /Caja$/ }));

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
    expect(checkbox('Caja').checked).toBe(true);
  });

  it('shows no headline, Debt section or checkbox on the archived view (AC-12)', async () => {
    const archived = account({ archived: true, archivedAt: '2026-10-02T00:00:00.000Z' });
    stubApi({
      [ACTIVE]: list([CAJA], { creditCardCount: 1 }),
      [ARCHIVED]: list([archived], { creditCardCount: 1 }),
    });
    renderApp(<AccountsContainer />);
    const user = userEvent.setup();

    await screen.findByRole('checkbox', { name: /Caja$/ });
    expect(screen.getByRole('region', { name: es.accounts.debt.title })).toBeDefined();
    await user.click(screen.getByRole('button', { name: es.accounts.list.showArchived }));

    expect(await screen.findByRole('button', { name: /^Desarchivar/ })).toBeDefined();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText(es.accounts.debt.title)).toBeNull();
    expect(screen.queryByText(es.accounts.headline.available)).toBeNull();
  });
});

async function fillName(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.type(screen.getByLabelText(es.accounts.fields.name), name);
}

async function choose(user: ReturnType<typeof userEvent.setup>, type = 'cash', currency = 'ARS') {
  await user.selectOptions(screen.getByLabelText(es.accounts.fields.type), type);
  await pickSegment(es.accounts.fields.currency, currency);
}

async function submit(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: es.accounts.form.submit }));
}

describe('CreateAccountContainer', () => {
  it('creates the account once and goes back to the list (AC-01)', async () => {
    const { calls } = stubApi({ 'POST /accounts': { status: 201, body: account() } });
    const { router } = renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    await fillName(user, '  Caja chica ');
    await choose(user, 'bank_account', 'USD');
    await submit(user);

    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith('/es/accounts');
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/accounts' });
    expect(calls[0]?.body).toEqual({
      name: 'Caja chica',
      type: 'bank_account',
      currency: 'USD',
      openingBalance: '0',
      includeInAvailable: true,
    });
  });

  it('sends the pre-filled 0 as the opening balance (AC-16)', async () => {
    const { calls } = stubApi({ 'POST /accounts': { status: 201, body: account() } });
    renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    expect(screen.getByLabelText<HTMLInputElement>(es.accounts.fields.openingBalance).value).toBe(
      '0',
    );
    await fillName(user, 'Caja');
    await choose(user);
    await submit(user);

    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect((calls[0]?.body as { openingBalance?: string }).openingBalance).toBe('0');
  });

  it('sends an empty opening balance as omitted (AC-16)', async () => {
    const { calls } = stubApi({ 'POST /accounts': { status: 201, body: account() } });
    renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    await fillName(user, 'Caja');
    await choose(user);
    await user.clear(screen.getByLabelText(es.accounts.fields.openingBalance));
    await submit(user);

    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(calls[0]?.body).toEqual({
      name: 'Caja',
      type: 'cash',
      currency: 'ARS',
      includeInAvailable: true,
    });
    expect(calls[0]?.body).not.toHaveProperty('openingBalance');
  });

  it('sends -1.500,00 typed in es as a negative amount in minor units (AC-17)', async () => {
    const { calls } = stubApi({ 'POST /accounts': { status: 201, body: account() } });
    renderApp(<CreateAccountContainer />, { locale: 'es' });
    const user = userEvent.setup();

    await fillName(user, 'Tarjeta');
    await choose(user, 'credit_card');
    const amount = screen.getByLabelText(es.accounts.fields.openingBalance);
    await user.clear(amount);
    await user.type(amount, '-1.500,00');
    await submit(user);

    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect((calls[0]?.body as { openingBalance?: string }).openingBalance).toBe('-150000');
  });

  it('reads the opening balance in the English notation in en', async () => {
    const { calls } = stubApi({ 'POST /accounts': { status: 201, body: account() } });
    renderApp(<CreateAccountContainer />, { locale: 'en' });
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(en.accounts.fields.name), 'Card');
    await user.selectOptions(screen.getByLabelText(en.accounts.fields.type), 'cash');
    await pickSegment(en.accounts.fields.currency, 'USD');
    const amount = screen.getByLabelText(en.accounts.fields.openingBalance);
    await user.clear(amount);
    await user.type(amount, '-1,500.25');
    await user.click(screen.getByRole('button', { name: en.accounts.form.submit }));

    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect((calls[0]?.body as { openingBalance?: string }).openingBalance).toBe('-150025');
  });

  it('names each missing field, focuses the first one and sends nothing (AC-02)', async () => {
    const { calls } = stubApi({});
    const { router } = renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    await submit(user);

    expect(await screen.findByText(es.accounts.errors.nameRequired)).toBeDefined();
    expect(screen.getByText(es.accounts.errors.typeRequired)).toBeDefined();
    expect(screen.getByText(es.accounts.errors.currencyRequired)).toBeDefined();
    for (const label of [
      es.accounts.fields.name,
      es.accounts.fields.type,
      es.accounts.fields.currency,
    ]) {
      expect(screen.getByLabelText(label).getAttribute('aria-invalid')).toBe('true');
    }
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText(es.accounts.fields.name));
    });
    expect(calls).toHaveLength(0);
    expect(router.push).not.toHaveBeenCalled();
  });

  it('treats a blank name as missing and a 51-character name as too long', async () => {
    const { calls } = stubApi({});
    renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    await fillName(user, '   ');
    await choose(user);
    await submit(user);
    expect(await screen.findByText(es.accounts.errors.nameRequired)).toBeDefined();

    const name = screen.getByLabelText(es.accounts.fields.name);
    await user.clear(name);
    await user.type(name, 'x'.repeat(51));
    await submit(user);
    expect(
      await screen.findByText(
        es.accounts.errors.nameTooLong.replace('{max}', String(ACCOUNT_NAME_MAX_LENGTH)),
      ),
    ).toBeDefined();
    expect(calls).toHaveLength(0);
  });

  it('shows an error for a malformed amount and sends nothing', async () => {
    const { calls } = stubApi({});
    renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    await fillName(user, 'Caja');
    await choose(user);
    const amount = screen.getByLabelText(es.accounts.fields.openingBalance);
    await user.clear(amount);
    // The field only keeps digits, one decimal mark and a leading minus, so a lone minus is the
    // malformed text that can still reach the container.
    await user.type(amount, '-');
    await submit(user);

    expect(await screen.findByText(es.accounts.errors.amountInvalid)).toBeDefined();
    expect(amount.getAttribute('aria-invalid')).toBe('true');
    expect(calls).toHaveLength(0);
  });

  it('shows the invalid-characters message for a name with a zero-width character and sends nothing (AC-20)', async () => {
    const { calls } = stubApi({});
    renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    await fillName(user, 'Caja\u200B');
    await choose(user);
    await submit(user);

    expect(await screen.findByText(es.accounts.errors.nameInvalidCharacters)).toBeDefined();
    expect(screen.queryByText(es.accounts.errors.nameRequired)).toBeNull();
    expect(screen.getByLabelText(es.accounts.fields.name).getAttribute('aria-invalid')).toBe(
      'true',
    );
    expect(calls).toHaveLength(0);
  });

  it('shows the name-required message for a zero-width-only name and sends nothing (AC-21)', async () => {
    const { calls } = stubApi({});
    renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    await fillName(user, '\u200B\u200B');
    await choose(user);
    await submit(user);

    expect(await screen.findByText(es.accounts.errors.nameRequired)).toBeDefined();
    expect(screen.queryByText(es.accounts.errors.nameInvalidCharacters)).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('shows the out-of-range message with the formatted limit for 10.000.000.000.000,01 typed in es and sends nothing (AC-18)', async () => {
    const { calls } = stubApi({});
    renderApp(<CreateAccountContainer />, { locale: 'es' });
    const user = userEvent.setup();

    await fillName(user, 'Caja');
    await choose(user);
    const amount = screen.getByLabelText(es.accounts.fields.openingBalance);
    await user.clear(amount);
    await user.type(amount, '10.000.000.000.000,01');
    await submit(user);

    const message = es.accounts.errors.amountOutOfRange.replace(
      '{max}',
      money(10n ** 15n, 'ARS', 'es'),
    );
    await waitFor(() => {
      expect(document.body.textContent.replace(/\s+/g, ' ')).toContain(message);
    });
    expect(amount.getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByText(es.accounts.errors.amountInvalid)).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('refuses a negative amount beyond the limit and formats the limit in the account currency (AC-19)', async () => {
    const { calls } = stubApi({});
    renderApp(<CreateAccountContainer />, { locale: 'en' });
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(en.accounts.fields.name), 'Card');
    await user.selectOptions(screen.getByLabelText(en.accounts.fields.type), 'cash');
    await pickSegment(en.accounts.fields.currency, 'USD');
    const amount = screen.getByLabelText(en.accounts.fields.openingBalance);
    await user.clear(amount);
    await user.type(amount, '-10,000,000,000,000.01');
    await user.click(screen.getByRole('button', { name: en.accounts.form.submit }));

    const message = en.accounts.errors.amountOutOfRange.replace(
      '{max}',
      money(10n ** 15n, 'USD', 'en'),
    );
    await waitFor(() => {
      expect(document.body.textContent.replace(/\s+/g, ' ')).toContain(message);
    });
    expect(calls).toHaveLength(0);
  });

  it.each([
    ['10.000.000.000.000,00', '1000000000000000'],
    ['-10.000.000.000.000,00', '-1000000000000000'],
  ])('sends the limit %s as %s minor units (AC-18, AC-19)', async (typed, minor) => {
    const { calls } = stubApi({ 'POST /accounts': { status: 201, body: account() } });
    renderApp(<CreateAccountContainer />, { locale: 'es' });
    const user = userEvent.setup();

    await fillName(user, 'Caja');
    await choose(user);
    const amount = screen.getByLabelText(es.accounts.fields.openingBalance);
    await user.clear(amount);
    await user.type(amount, typed);
    await submit(user);

    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect((calls[0]?.body as { openingBalance?: string }).openingBalance).toBe(minor);
  });

  it('shows the duplicate-name message on the name field (AC-13)', async () => {
    stubApi({ 'POST /accounts': { status: 409, body: { code: 'ACCOUNT_NAME_TAKEN' } } });
    const { router } = renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    await fillName(user, 'Caja');
    await choose(user);
    await submit(user);

    expect(await screen.findByText(es.errors.accountNameTaken)).toBeDefined();
    const name = screen.getByLabelText(es.accounts.fields.name);
    expect(name.getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => {
      expect(document.activeElement).toBe(name);
    });
    expect(router.push).not.toHaveBeenCalled();
  });

  it('shows the retry alert on a network failure and keeps the typed values', async () => {
    const { calls } = stubApi({
      'POST /accounts': ['network-error', { status: 201, body: account() }],
    });
    const { router } = renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    await fillName(user, 'Caja');
    await choose(user, 'savings', 'USD');
    const amount = screen.getByLabelText(es.accounts.fields.openingBalance);
    await user.clear(amount);
    await user.type(amount, '25,50');
    await submit(user);

    expect(await screen.findByText(es.errors.network)).toBeDefined();
    expect(screen.getByLabelText<HTMLInputElement>(es.accounts.fields.name).value).toBe('Caja');
    expect(screen.getByLabelText<HTMLSelectElement>(es.accounts.fields.type).value).toBe('savings');
    expect(segmentValue(es.accounts.fields.currency)).toBe('USD');
    expect((amount as HTMLInputElement).value).toBe('25,50');
    expect(
      screen.getByRole('button', { name: es.accounts.form.submit }).hasAttribute('disabled'),
    ).toBe(false);
    expect(router.push).not.toHaveBeenCalled();

    await submit(user);
    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith('/es/accounts');
    });
    expect(calls).toHaveLength(2);
  });

  it('shows an unexpected failure above the form', async () => {
    stubApi({ 'POST /accounts': { status: 500, body: { code: 'INTERNAL' } } });
    renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    await fillName(user, 'Caja');
    await choose(user);
    await submit(user);

    expect(await screen.findByText(es.errors.unexpected)).toBeDefined();
  });

  it('sends the user to sign-in when the session is gone', async () => {
    stubApi({ 'POST /accounts': { status: 401, body: { code: 'UNAUTHENTICATED' } } });
    const { router } = renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    await fillName(user, 'Caja');
    await choose(user);
    await submit(user);

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
  });
});

describe('CreateAccountContainer include in available setting', () => {
  const LABEL = es.accounts.fields.includeInAvailable;

  it('sends the type default as an explicit value for a non-card type (AC-03, AC-04, AC-05)', async () => {
    const { calls } = stubApi({ 'POST /accounts': { status: 201, body: account() } });
    renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    await fillName(user, 'Ahorro');
    await choose(user, 'savings');
    await submit(user);

    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(calls[0]?.body).toMatchObject({ type: 'savings', includeInAvailable: false });
  });

  it('sends the explicit choice of the user (AC-05)', async () => {
    const { calls } = stubApi({ 'POST /accounts': { status: 201, body: account() } });
    renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    await fillName(user, 'Ahorro');
    await choose(user, 'savings');
    await user.click(screen.getByRole('checkbox', { name: LABEL }));
    await submit(user);

    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(calls[0]?.body).toMatchObject({ type: 'savings', includeInAvailable: true });
  });

  it('sends no value for a credit card (AC-09)', async () => {
    const { calls } = stubApi({ 'POST /accounts': { status: 201, body: account() } });
    renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    await fillName(user, 'Visa');
    await choose(user, 'credit_card');
    expect(screen.queryByRole('checkbox')).toBeNull();
    await submit(user);

    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(calls[0]?.body).toMatchObject({ type: 'credit_card' });
    expect(calls[0]?.body).not.toHaveProperty('includeInAvailable');
  });

  it('shows the generic validation alert when the API names body.includeInAvailable (error path)', async () => {
    stubApi({
      'POST /accounts': {
        status: 400,
        body: { code: 'VALIDATION_FAILED', fields: ['body.includeInAvailable'] },
      },
    });
    renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();

    await fillName(user, 'Caja');
    await choose(user);
    await submit(user);

    expect((await screen.findByRole('alert')).textContent).toContain(es.errors.validationFailed);
  });
});

describe('AccountsContainer without a connection', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    writeSessionPointer({ userId: '11111111-1111-4111-8111-111111111111', emailVerified: true });
  });

  it('shows the last accounts read, says how old they are and lets nothing be changed', async () => {
    stubApi({ [ACTIVE]: [list([CAJA]), 'network-error'] });
    const first = renderApp(<AccountsContainer />);
    await screen.findByRole('listitem', { name: 'Caja' });
    first.unmount();

    renderApp(<AccountsContainer />);
    const row = await screen.findByRole('listitem', { name: 'Caja' });
    expect(screen.getByText(/^Estás sin conexión\. Última actualización: /)).toBeDefined();
    for (const button of within(row).getAllByRole('button', { hidden: true })) {
      expect(button.hasAttribute('disabled')).toBe(true);
    }
  });

  it('shows the error when nothing was ever read on this device (error path)', async () => {
    stubApi({ [ACTIVE]: 'network-error' });
    renderApp(<AccountsContainer />);
    expect(await screen.findByText(es.errors.network)).toBeDefined();
  });
});

describe('CreateAccountContainer opened from a new movement (A4)', () => {
  it.each([
    ['?for=expense', '/es/movements/new?type=expense'],
    ['?for=https://example.com', '/es/accounts'],
  ])('goes back after creating (%s)', async (query, target) => {
    window.history.replaceState(null, '', `/accounts/new${query}`);
    stubApi({ 'POST /accounts': { status: 201, body: account() } });
    const { router } = renderApp(<CreateAccountContainer />);
    const user = userEvent.setup();
    await fillName(user, 'Caja');
    await choose(user, 'bank_account', 'ARS');
    await submit(user);

    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith(target);
    });
    window.history.replaceState(null, '', '/');
  });
});
