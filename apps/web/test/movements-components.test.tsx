// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';
import es from '../messages/es.json';
import { formatRate } from '../src/features/movements/format-rate';
import {
  movementFailureErrors,
  tagErrorMessage,
  type MovementFormErrors,
} from '../src/features/movements/movement-form-errors';
import {
  MovementForm,
  type MovementFormProps,
  type MovementFormValues,
} from '../src/features/movements/components/movement-form';
import { RateField } from '../src/features/movements/components/rate-field';
import {
  MovementList,
  type MovementListItem,
} from '../src/features/movements/components/movement-list';
import { dayKey, formatDay } from '../src/features/movements/components/movement-row';
import { MovementSaved } from '../src/features/movements/components/movement-saved';
import { MovementsLoadStateView } from '../src/features/movements/components/movements-load-state';
import type { ApiFailure } from '../src/lib/api-client';
import { typeButton } from './support/type-button';
import { categoryGroup, categoryRadio } from './support/category-radio';

afterEach(cleanup);

const CATALOGS = { es, en } as const;

function renderIntl(ui: ReactElement, locale: 'es' | 'en' = 'es') {
  return render(
    <NextIntlClientProvider locale={locale} timeZone="UTC" messages={CATALOGS[locale]}>
      {ui}
    </NextIntlClientProvider>,
  );
}

const ACCOUNTS = [
  { id: 'a1', name: 'Caja', currency: 'ARS' },
  { id: 'a2', name: 'Dolares', currency: 'USD' },
];
const CATEGORIES = [
  { id: 'c1', kind: 'expense' as const, label: 'Comida' },
  { id: 'c2', kind: 'income' as const, label: 'Sueldo' },
  { id: 'c3', kind: 'expense' as const, label: 'Transporte' },
];

function form(overrides: Partial<MovementFormProps> = {}) {
  const onSubmit = vi.fn<(values: MovementFormValues) => void>();
  const props: MovementFormProps = {
    accounts: ACCOUNTS,
    categories: CATEGORIES,
    defaultOccurredAt: '2026-10-02T12:30',
    defaultRate: '1250,5',
    rateType: 'blue',
    rateAgeHours: undefined,
    pending: false,
    errors: {},
    onSubmit,
    ...overrides,
  };
  return { onSubmit, ...renderIntl(<MovementForm {...props} />) };
}

const label = (text: string) => screen.getByLabelText<HTMLInputElement>(text);

describe('MovementForm more details', () => {
  const details = () => document.querySelector('details');

  it('folds the rate, note and tags away on a new movement, naming what is inside', () => {
    form();

    expect(details()?.open).toBe(false);
    const summary = details()?.querySelector('summary')?.textContent ?? '';
    expect(summary).toContain(es.movements.form.moreDetails);
    expect(summary).toContain(es.movements.form.moreDetailsHint);
    expect(details()?.contains(label(es.movements.fields.note))).toBe(true);
  });

  it('names only the note for a transfer, which has no rate or tags', () => {
    form({ initialType: 'transfer' });

    expect(details()?.querySelector('summary')?.textContent).toContain(
      es.movements.form.moreDetailsHintNote,
    );
  });

  it('starts open when editing, and when a new movement already carries a note', () => {
    const { unmount } = form({
      mode: 'edit',
      initialValues: {
        type: 'expense',
        accountId: 'a1',
        categoryId: 'c1',
        amount: '10',
        occurredAt: '2026-10-01T10:00',
        rate: '1250,5',
        note: '',
      },
    });
    expect(details()?.open).toBe(true);
    unmount();

    form({
      initialValues: {
        type: 'expense',
        accountId: 'a1',
        categoryId: 'c1',
        amount: '10',
        occurredAt: '2026-10-01T10:00',
        rate: '1250,5',
        note: 'almuerzo',
      },
    });
    expect(details()?.open).toBe(true);
  });

  it('stays open while the stored rate is missing or old, so its warning is seen', () => {
    const { unmount } = form({ defaultRate: '' });
    expect(details()?.open).toBe(true);
    expect(screen.getByText(es.movements.rate.missing)).toBeDefined();
    unmount();

    form({ rateAgeHours: 5 });
    expect(details()?.open).toBe(true);
  });

  it('unfolds and focuses the field when a folded field is invalid', () => {
    form({ errors: { fields: { note: 'movements.errors.noteInvalidCharacters' } } });

    expect(details()?.open).toBe(true);
    expect(document.activeElement).toBe(label(es.movements.fields.note));
  });

  it('keeps the category before the account', () => {
    form();

    const category = categoryGroup();
    const account = label(es.movements.fields.account);
    expect(
      Boolean(category.compareDocumentPosition(account) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
  });

  it('follows the toggle the person makes', async () => {
    form();
    const summary = details()?.querySelector('summary') as HTMLElement;

    summary.click();
    details()?.dispatchEvent(new Event('toggle'));

    await vi.waitFor(() => {
      expect(details()?.open).toBe(true);
    });
  });
});

describe('MovementForm', () => {
  it('renders every field with an associated label and the translated title', () => {
    form();

    expect(screen.getByRole('heading', { level: 1, name: es.movements.new.title })).toBeDefined();
    for (const name of [
      es.movements.fields.account,
      es.movements.fields.amount,
      es.movements.fields.occurredAt,
      es.movements.fields.rate,
      es.movements.fields.note,
    ]) {
      expect(screen.getByLabelText(name)).toBeDefined();
    }
  });

  it('shows the date and time in a datetime-local control with the given default, editable (AC-31)', async () => {
    form();
    const field = label(es.movements.fields.occurredAt);

    expect(field.type).toBe('datetime-local');
    expect(field.value).toBe('2026-10-02T12:30');
    await userEvent.setup().clear(field);
    expect(field.value).toBe('');
  });

  it('lists only the categories of the chosen type and switches with the type (AC-03)', async () => {
    form();
    const names = () =>
      within(categoryGroup())
        .getAllByRole('radio')
        .map((radio) => radio.closest('label')?.textContent);

    expect(names()).toEqual(['Comida', 'Transporte']);
    await userEvent.setup().click(typeButton('income'));

    expect(names()).toEqual(['Sueldo']);
  });

  it('submits what was typed, untouched, with the rate flagged as not edited', async () => {
    const { onSubmit } = form();
    const user = userEvent.setup();

    await user.selectOptions(label(es.movements.fields.account), 'a1');
    await user.click(categoryRadio('c1'));
    await user.type(label(es.movements.fields.amount), '1.500,50');
    await user.type(label(es.movements.fields.note), 'Almuerzo');
    await user.click(screen.getByRole('button', { name: es.movements.form.submit }));

    expect(onSubmit).toHaveBeenCalledWith({
      type: 'expense',
      accountId: 'a1',
      categoryId: 'c1',
      amount: '1.500,50',
      occurredAt: '2026-10-02T12:30',
      rate: '1250,5',
      rateEdited: false,
      note: 'Almuerzo',
      tags: [],
    });
  });

  it('renders the tag slot and submits the tags it holds (AC-03)', async () => {
    const { onSubmit } = form({
      renderTagField: ({ value, onChange, error }) => (
        <div>
          <span data-testid="tag-error">{error}</span>
          <button
            type="button"
            onClick={() => {
              onChange([...value, 'Viaje']);
            }}
          >
            add-tag
          </button>
        </div>
      ),
      errors: { fields: { tags: 'movements.tags.errors.limit' } },
    });
    const user = userEvent.setup();

    expect(screen.getByTestId('tag-error').textContent).toBe('movements.tags.errors.limit');
    await user.click(screen.getByRole('button', { name: 'add-tag' }));
    await user.click(screen.getByRole('button', { name: es.movements.form.submit }));

    expect(onSubmit.mock.calls[0]?.[0].tags).toEqual(['Viaje']);
  });

  it('flags the rate as edited once the user types in it, even to the same value (AC-08)', async () => {
    const { onSubmit } = form();
    const user = userEvent.setup();
    const rate = label(es.movements.fields.rate);

    await user.type(rate, '0');
    await user.type(rate, '{Backspace}');
    await user.click(screen.getByRole('button', { name: es.movements.form.submit }));

    const [values] = onSubmit.mock.calls[0] ?? [];
    expect(values?.rate).toBe('1250,5');
    expect(values?.rateEdited).toBe(true);
  });

  it('ties each field error to its control and focuses the first invalid one (accessibility)', () => {
    const errors: MovementFormErrors = {
      fields: {
        account: 'movements.errors.accountRequired',
        amount: 'movements.errors.amountNotPositive',
      },
    };
    form({ errors });

    const account = label(es.movements.fields.account);
    const amount = label(es.movements.fields.amount);
    expect(account.getAttribute('aria-invalid')).toBe('true');
    expect(amount.getAttribute('aria-invalid')).toBe('true');
    expect(label(es.movements.fields.note).getAttribute('aria-invalid')).toBe('false');
    const message = document.getElementById(amount.getAttribute('aria-describedby') ?? '');
    expect(message?.textContent).toBe(es.movements.errors.amountNotPositive);
    // The amount comes first on screen, so it is the first invalid control and takes the focus.
    expect(document.activeElement).toBe(amount);
  });

  it('shows "Amount must be greater than 0" in English (AC-02)', () => {
    renderIntl(
      <MovementForm
        accounts={ACCOUNTS}
        categories={CATEGORIES}
        defaultOccurredAt="2026-10-02T12:30"
        defaultRate=""
        rateType={undefined}
        rateAgeHours={undefined}
        pending={false}
        errors={{ fields: { amount: 'movements.errors.amountNotPositive' } }}
        onSubmit={vi.fn()}
      />,
      'en',
    );

    expect(screen.getByText('Amount must be greater than 0')).toBeDefined();
  });

  it('shows the too-many-requests message with the seconds to wait, or without them', () => {
    const { unmount } = form({ errors: { rateLimit: { seconds: 42 } } });
    expect(screen.getByRole('alert').textContent).toContain('42');
    unmount();
    form({ errors: { rateLimit: {} } });
    expect(screen.getByRole('alert').textContent).toBe(es.movements.errors.rateLimitedGeneric);
  });

  it('disables the submit button while pending and shows the form-level error', () => {
    form({ pending: true, errors: { form: 'unexpected' } });

    expect(
      screen.getByRole('button', { name: es.movements.form.pending }).hasAttribute('disabled'),
    ).toBe(true);
    expect(screen.getByRole('alert').textContent).toBe(es.errors.unexpected);
  });
});

describe('RateField', () => {
  function rateField(props: Partial<Parameters<typeof RateField>[0]> = {}) {
    return renderIntl(
      <RateField
        defaultValue="1250,5"
        rateType="blue"
        ageHours={undefined}
        error={undefined}
        onEdited={vi.fn()}
        {...props}
      />,
    );
  }

  it('prefills the stored rate and says it is automatic', () => {
    rateField();

    expect(label(es.movements.fields.rate).value).toBe('1250,5');
    expect(
      screen.getByText(
        es.movements.rate.automatic.replace('{rateType}', es.profile.rateTypes.blue),
      ),
    ).toBeDefined();
    expect(label(es.movements.fields.rate).required).toBe(false);
  });

  it('is empty and required when no rate is stored (AC-20)', () => {
    rateField({ defaultValue: '', rateType: undefined });

    const field = label(es.movements.fields.rate);
    expect(field.value).toBe('');
    expect(field.required).toBe(true);
    expect(screen.getByText(es.movements.rate.missing)).toBeDefined();
  });

  it('shows "rate from 3 h ago" only when an age is given (AC-11)', () => {
    const { unmount } = rateField({ ageHours: 3 });
    expect(screen.getByRole('status').textContent).toBe(
      es.movements.rate.age.replace('{hours}', '3'),
    );
    unmount();
    rateField();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('reports the first edit', async () => {
    const onEdited = vi.fn();
    rateField({ onEdited });

    await userEvent.setup().type(label(es.movements.fields.rate), '1');

    expect(onEdited).toHaveBeenCalled();
  });
});

describe('formatRate', () => {
  it.each([
    [12505000n, 'en', '1,250.50'],
    [12505000n, 'es', '1250,50'],
    [12505001n, 'en', '1,250.5001'],
    [10000n, 'en', '1.00'],
  ] as const)('formats %s in %s as %s without a float', (value, locale, expected) => {
    expect(formatRate(value, locale)).toBe(expected);
  });
});

describe('tagErrorMessage', () => {
  it.each([
    ['empty', 'movements.tags.errors.empty'],
    ['tooLong', 'movements.tags.errors.tooLong'],
    ['limit', 'movements.tags.errors.limit'],
  ] as const)('maps %s to %s', (kind, key) => {
    expect(tagErrorMessage(kind)).toBe(key);
  });
});

describe('movementFailureErrors', () => {
  function failure(code: ApiFailure['code'], extra: Partial<ApiFailure> = {}): ApiFailure {
    return { ok: false, code, messageKey: 'unexpected', ...extra };
  }

  it.each([
    ['RATE_REQUIRED', 'rate', 'errors.rateRequired'],
    ['MOVEMENT_DATE_IN_FUTURE', 'occurredAt', 'errors.movementDateInFuture'],
    ['MOVEMENT_CATEGORY_KIND_MISMATCH', 'category', 'errors.movementCategoryKindMismatch'],
    ['CATEGORY_ARCHIVED', 'category', 'errors.categoryArchived'],
    ['ACCOUNT_ARCHIVED', 'account', 'movements.errors.accountArchived'],
  ] as const)('puts %s on the %s field', (code, field, message) => {
    expect(movementFailureErrors(failure(code))).toEqual({ fields: { [field]: message } });
  });

  it('keeps the movement wording apart from the account-archived wording of the global mapping', () => {
    const errors = movementFailureErrors(failure('ACCOUNT_ARCHIVED'));

    expect(errors.fields?.account).not.toBe('errors.accountArchived');
  });

  it('carries the seconds of a rate limit, or none when the header was missing', () => {
    expect(movementFailureErrors(failure('RATE_LIMITED', { retryAfterSeconds: 30 }))).toEqual({
      rateLimit: { seconds: 30 },
    });
    expect(movementFailureErrors(failure('RATE_LIMITED'))).toEqual({ rateLimit: {} });
  });

  it('shows any other failure as the generic form message', () => {
    expect(movementFailureErrors(failure('INTERNAL', { messageKey: 'unexpected' }))).toEqual({
      form: 'unexpected',
    });
    expect(movementFailureErrors(failure('NETWORK', { messageKey: 'network' }))).toEqual({
      form: 'network',
    });
  });
});

describe('MovementsLoadStateView (FEAT-004 AC-21)', () => {
  it('shows skeletons inside a labelled busy status while loading, with no list yet', () => {
    const { container } = renderIntl(
      <MovementsLoadStateView state={{ kind: 'loading' }} onRetry={vi.fn()} />,
    );

    const status = screen.getByRole('status');
    expect(status.textContent).toBe(es.app.loading);
    expect(status.getAttribute('aria-busy')).toBe('true');
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(1);
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('shows the shared error state with the failure message and a working retry', async () => {
    const onRetry = vi.fn();
    const { container } = renderIntl(
      <MovementsLoadStateView state={{ kind: 'failed', error: 'network' }} onRetry={onRetry} />,
    );

    expect(container.querySelector('[data-slot="alert"]')).not.toBeNull();
    expect(screen.getByText(es.ui.error.title)).toBeDefined();
    expect(screen.getByText(es.errors.network)).toBeDefined();
    await userEvent.setup().click(screen.getByRole('button', { name: es.app.retry }));

    expect(onRetry).toHaveBeenCalledOnce();
  });
});

function listItem(
  id: string,
  type: 'expense' | 'income',
  occurredAt: string,
  overrides: Partial<MovementListItem> = {},
): MovementListItem {
  return {
    movement: {
      id,
      type,
      accountId: 'a1',
      categoryId: 'c1',
      destinationAccountId: null,
      destinationAmount: null,
      amount: '150050',
      occurredAt,
      note: null,
      rate: '12505000',
      rateSource: 'automatic',
      rateType: 'blue',
      createdAt: occurredAt,
      tags: [],
    },
    accountName: 'Caja',
    currency: 'ARS',
    categoryName: 'Comida',
    destinationAccountName: undefined,
    destinationCurrency: undefined,
    ...overrides,
  };
}

const BUENOS_AIRES = 'America/Argentina/Buenos_Aires';

function list(items: readonly MovementListItem[]) {
  return renderIntl(
    <MovementList
      items={items}
      timeZone={BUENOS_AIRES}
      hasMore={false}
      loadingMore={false}
      moreError={undefined}
      onShowMore={vi.fn()}
    />,
  );
}

function dayHeading(iso: string): string {
  return formatDay(iso, 'es', BUENOS_AIRES);
}

describe('MovementList on the design system (FEAT-004 AC-17, AC-22)', () => {
  it('shows an empty state with a call to action to record the first movement', () => {
    const { container } = list([]);

    const empty = container.querySelector<HTMLElement>('[data-slot="empty-state"]');
    if (empty === null) throw new Error('Expected an empty state');
    expect(
      within(empty).getByRole('heading', { name: es.movements.list.emptyTitle }),
    ).toBeDefined();
    expect(within(empty).getByText(es.movements.list.empty)).toBeDefined();
    expect(
      within(empty).getByRole('link', { name: es.movements.list.newMovement }).getAttribute('href'),
    ).toBe('/es/movements/new');
    expect(screen.getAllByRole('link', { name: es.movements.list.newMovement })).toHaveLength(1);
  });

  it('separates the rows by day in the user time zone, keeping the given order', () => {
    list([
      listItem('m1', 'expense', '2026-10-02T15:30:00.000Z'),
      listItem('m2', 'expense', '2026-10-02T13:00:00.000Z'),
      // 01:00 UTC is still the previous day in Buenos Aires.
      listItem('m3', 'income', '2026-10-02T01:00:00.000Z'),
    ]);

    const days = screen.getAllByRole('heading', { level: 2 });
    expect(days.map((day) => day.textContent)).toEqual([
      dayHeading('2026-10-02T15:30:00.000Z'),
      dayHeading('2026-10-02T01:00:00.000Z'),
    ]);
    const groups = screen.getAllByRole('list');
    expect(groups.map((group) => within(group).getAllByRole('listitem').length)).toEqual([2, 1]);
  });

  it('renders each movement as a list row with its time, account and category', () => {
    list([listItem('m1', 'expense', '2026-10-02T15:30:00.000Z')]);

    const row = screen.getByRole('listitem');
    expect(row.querySelector('[data-slot="list-row"]')).not.toBeNull();
    expect(within(row).getByText('Comida')).toBeDefined();
    expect(within(row).getByText('Caja')).toBeDefined();
    expect(within(row).getByText(/12:30/)).toBeDefined();
  });

  it('shows the logo of the merchant an expense note names (AC-21)', () => {
    const base = listItem('m1', 'expense', '2026-10-02T15:30:00.000Z');
    list([{ ...base, movement: { ...base.movement, note: 'Suscripción Netflix' } }]);

    const row = screen.getByRole('listitem');
    expect(row.querySelector('img')?.getAttribute('src')).toBe('/logos/netflix.svg');
  });

  it('keeps the category icon when the note names no merchant, or there is no note (AC-22)', () => {
    const base = listItem('m1', 'expense', '2026-10-02T15:30:00.000Z');
    list([
      { ...base, movement: { ...base.movement, id: 'a', note: 'almuerzo' } },
      { ...base, movement: { ...base.movement, id: 'b', note: null } },
    ]);

    for (const row of screen.getAllByRole('listitem')) {
      expect(row.querySelector('img')).toBeNull();
      expect(row.querySelector('[data-icon]')).not.toBeNull();
    }
  });

  it('shows the type icon for a transfer and never a logo, even if its note names a merchant (AC-23)', () => {
    const base = listItem('m1', 'expense', '2026-10-02T15:30:00.000Z');
    list([
      {
        ...base,
        movement: {
          ...base.movement,
          type: 'transfer',
          note: 'Netflix',
          destinationAccountId: 'a2',
        },
        destinationAccountName: 'Dolares',
        destinationCurrency: 'ARS',
      },
    ]);

    const row = screen.getByRole('listitem');
    expect(row.querySelector('img')).toBeNull();
    expect(row.querySelector('[data-slot="avatar"] svg')).not.toBeNull();
  });

  it('shows direction with a sign and a screen-reader label, not colour alone', () => {
    list([
      listItem('m1', 'expense', '2026-10-02T15:30:00.000Z'),
      listItem('m2', 'income', '2026-10-02T14:30:00.000Z', { currency: 'USD' }),
    ]);

    const [expense, income] = screen.getAllByRole('listitem').map((row) => {
      const amount = row.querySelector('[data-slot="amount"]');
      if (amount === null) throw new Error('Expected an Amount');
      return amount;
    });
    expect(expense?.getAttribute('data-kind')).toBe('expense');
    expect(expense?.textContent).toContain(es.movements.types.expense);
    expect(expense?.textContent).toContain('−');
    expect(income?.getAttribute('data-kind')).toBe('income');
    expect(income?.textContent).toContain(es.movements.types.income);
    expect(income?.textContent).toContain('+');
  });

  it('shows the frozen rate only on a USD-account row', () => {
    list([
      listItem('m1', 'expense', '2026-10-02T15:30:00.000Z'),
      listItem('m2', 'expense', '2026-10-02T14:30:00.000Z', { currency: 'USD' }),
    ]);

    const rows = screen.getAllByRole('listitem');
    const [ars, usd] = rows;
    if (ars === undefined || usd === undefined) throw new Error('Expected two rows');
    expect(within(ars).queryByText(/ARS por USD/)).toBeNull();
    expect(within(usd).getByText(/1250,50 ARS por USD/)).toBeDefined();
  });
});

const SAVED = {
  details: ['$ 1.500,00', 'Comida', 'Banco'],
  editHref: '/movements/edit?id=m1',
  listHref: '/movements',
  undoing: false,
  undoError: undefined,
  onUndo: () => undefined,
};

describe('MovementSaved (FEAT-004 AC-17)', () => {
  it('announces the saved movement in a calm success alert with the frozen rate and a way back', () => {
    const { container } = renderIntl(<MovementSaved {...SAVED} rate="1250,50" />);

    // A notice above the entry form, not a page of its own: it brings no heading.
    expect(screen.queryByRole('heading')).toBeNull();
    const notice = container.querySelector('[data-slot="alert"]');
    expect(notice?.getAttribute('role')).toBe('status');
    expect(notice?.textContent).toContain(es.movements.saved.title);
    expect(notice?.textContent).toContain(es.movements.saved.rate.replace('{rate}', '1250,50'));
    expect(screen.getByRole('link', { name: es.movements.saved.back }).getAttribute('href')).toBe(
      '/es/movements',
    );
  });
});

describe('MovementList category icons', () => {
  it('shows each movement with the icon and color of its own category', () => {
    const { container } = list([
      listItem('m1', 'expense', '2026-09-30T15:00:00.000Z', {
        categoryIcon: 'utensils',
        categoryColor: 'orange',
      }),
      listItem('m2', 'income', '2026-09-30T14:00:00.000Z', {
        categoryIcon: 'emoji:💰',
        categoryColor: 'green',
      }),
    ]);

    const marks = [...container.querySelectorAll('[data-icon]')];
    expect(marks.map((mark) => mark.getAttribute('data-icon'))).toEqual(['utensils', 'emoji:💰']);
    expect(marks.map((mark) => mark.getAttribute('data-color'))).toEqual(['orange', 'green']);
  });

  it('falls back to the neutral icon when the category is not among the loaded ones', () => {
    const { container } = list([listItem('m1', 'expense', '2026-09-30T15:00:00.000Z')]);

    expect(container.querySelector('[data-icon]')?.getAttribute('data-icon')).toBe('unknown');
  });
});

describe('MovementForm sad path on the design system (FEAT-004 AC-17)', () => {
  it('keeps the field error of an invalid submission and focuses the first invalid field', () => {
    const { container } = form({
      errors: { fields: { amount: 'movements.errors.amountNotPositive' } },
    });

    expect(container.querySelector('[data-slot="card"]')).not.toBeNull();
    expect(screen.getByText(es.movements.errors.amountNotPositive)).toBeDefined();
    expect(document.activeElement).toBe(label(es.movements.fields.amount));
  });
});

describe('movements round 2 (FEAT-004 review items)', () => {
  it('renders a placeholder, never a crash, for a malformed amount', () => {
    const item = listItem('m1', 'expense', '2026-10-02T15:30:00.000Z');
    list([{ ...item, movement: { ...item.movement, amount: '12.5x' } }]);

    const row = screen.getByRole('listitem');
    expect(within(row).getByText('—')).toBeDefined();
    expect(row.querySelector('[data-slot="amount"]')).toBeNull();
  });

  it('loading skeleton rows have the real row structure and the 44px minimum (no layout shift)', () => {
    const { container } = renderIntl(
      <MovementsLoadStateView state={{ kind: 'loading' }} onRetry={vi.fn()} />,
    );

    const rows = container.querySelectorAll('[data-skeleton-row]');
    expect(rows.length).toBe(3);
    for (const row of rows) {
      expect(row.className).toContain('min-h-11');
      expect(row.className).toContain('py-3');
      expect(row.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(1);
    }
  });

  it('groups days by the zone calendar across a DST change (America/New_York, 2026-11-01)', () => {
    const zone = 'America/New_York';
    // 01:30 happens twice that night (EDT then EST): both belong to the same day.
    expect(dayKey('2026-11-01T05:30:00.000Z', zone)).toBe('2026-11-01');
    expect(dayKey('2026-11-01T06:30:00.000Z', zone)).toBe('2026-11-01');
    // 23:59 EST of Nov 1 is still Nov 1; the day turns at 05:00 UTC, not at 04:00 UTC.
    expect(dayKey('2026-11-02T04:59:00.000Z', zone)).toBe('2026-11-01');
    expect(dayKey('2026-11-02T05:00:00.000Z', zone)).toBe('2026-11-02');
    expect(dayKey('2026-11-01T03:59:00.000Z', zone)).toBe('2026-10-31');
    const sameYear = new Date('2026-12-15T12:00:00.000Z');
    expect(formatDay('2026-11-01T06:30:00.000Z', 'en', zone, sameYear)).toBe('Sunday, November 1');
    // Another year keeps the year, so old days are never ambiguous.
    const nextYear = new Date('2027-03-01T12:00:00.000Z');
    expect(formatDay('2026-11-01T06:30:00.000Z', 'en', zone, nextYear)).toBe(
      'Sunday, November 1, 2026',
    );
  });
});

const FOUR_ACCOUNTS = [
  { id: 'a1', name: 'Caja', currency: 'ARS' },
  { id: 'a2', name: 'Dolares', currency: 'USD' },
  { id: 'a3', name: 'Banco', currency: 'ARS' },
  { id: 'a4', name: 'Ahorro', currency: 'USD' },
];

const optionNames = (control: HTMLElement) =>
  within(control)
    .getAllByRole('option')
    .map((option) => option.textContent);

describe('MovementForm: transfers and exchanges (DISC-001-03c)', () => {
  it('offers expense, income, transfer and exchange in the type switch (AC-01, AC-03)', () => {
    form();

    expect(
      within(screen.getByRole('group', { name: es.movements.fields.type }))
        .getAllByRole('button')
        .map((button) => [button.getAttribute('aria-label'), button.textContent]),
    ).toEqual([
      // The full name is the accessible one; the short label fits four pills on a phone.
      [es.movements.types.expense, es.movements.typesShort.expense],
      [es.movements.types.income, es.movements.typesShort.income],
      [es.movements.types.transfer, es.movements.typesShort.transfer],
      [es.movements.types.exchange, es.movements.typesShort.exchange],
    ]);
  });

  it('shows no destination, second amount or preview for an expense (AC-06)', () => {
    form({ accounts: FOUR_ACCOUNTS });

    expect(screen.queryByLabelText(es.movements.fields.destinationAccount)).toBeNull();
    expect(screen.queryByLabelText(es.movements.fields.amountIn)).toBeNull();
    expect(categoryGroup()).toBeDefined();
    expect(screen.getByLabelText(es.movements.fields.rate)).toBeDefined();
  });

  it('hides category and rate for a transfer and lists as destination only the other accounts of the same currency (AC-01, AC-02)', async () => {
    form({ accounts: FOUR_ACCOUNTS });
    const user = userEvent.setup();
    await user.click(typeButton('transfer'));
    await user.selectOptions(label(es.movements.fields.account), 'a1');

    expect(screen.queryByLabelText(es.movements.fields.category)).toBeNull();
    expect(screen.queryByLabelText(es.movements.fields.rate)).toBeNull();
    expect(screen.queryByLabelText(es.movements.fields.amountIn)).toBeNull();
    expect(optionNames(label(es.movements.fields.destinationAccount))).toEqual([
      es.movements.fields.destinationAccountPlaceholder,
      'Banco (ARS)',
    ]);
  });

  it('submits a transfer with both account ids and the typed amount (AC-01)', async () => {
    const { onSubmit } = form({ accounts: FOUR_ACCOUNTS });
    const user = userEvent.setup();
    await user.click(typeButton('transfer'));
    await user.selectOptions(label(es.movements.fields.account), 'a1');
    await user.selectOptions(label(es.movements.fields.destinationAccount), 'a3');
    await user.type(label(es.movements.fields.amount), '500');
    await user.click(screen.getByRole('button', { name: es.movements.form.submit }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({
      type: 'transfer',
      accountId: 'a1',
      destinationAccountId: 'a3',
      amount: '500',
    });
  });

  it('lists as destination of an exchange only the accounts of the other currency and shows two amounts and no rate field (AC-03, AC-04)', async () => {
    form({ accounts: FOUR_ACCOUNTS });
    const user = userEvent.setup();
    await user.click(typeButton('exchange'));
    await user.selectOptions(label(es.movements.fields.account), 'a1');

    expect(optionNames(label(es.movements.fields.destinationAccount))).toEqual([
      es.movements.fields.destinationAccountPlaceholder,
      'Dolares (USD)',
      'Ahorro (USD)',
    ]);
    expect(label(es.movements.fields.amountOut)).toBeDefined();
    expect(label(es.movements.fields.amountIn)).toBeDefined();
    expect(screen.queryByLabelText(es.movements.fields.rate)).toBeNull();
    expect(screen.queryByLabelText(es.movements.fields.category)).toBeNull();

    await user.selectOptions(label(es.movements.fields.account), 'a2');
    expect(optionNames(label(es.movements.fields.destinationAccount))).toEqual([
      es.movements.fields.destinationAccountPlaceholder,
      'Caja (ARS)',
      'Banco (ARS)',
    ]);
  });

  it('submits an exchange with both amounts and no rate (AC-04)', async () => {
    const { onSubmit } = form({ accounts: FOUR_ACCOUNTS });
    const user = userEvent.setup();
    await user.click(typeButton('exchange'));
    await user.selectOptions(label(es.movements.fields.account), 'a1');
    await user.selectOptions(label(es.movements.fields.destinationAccount), 'a2');
    // The money input groups thousands as the user types.
    await user.type(label(es.movements.fields.amountOut), '1000');
    await user.type(label(es.movements.fields.amountIn), '1');
    await user.click(screen.getByRole('button', { name: es.movements.form.submit }));

    const [values] = onSubmit.mock.calls[0] ?? [];
    expect(values).toMatchObject({
      type: 'exchange',
      accountId: 'a1',
      destinationAccountId: 'a2',
      amount: '1.000',
      destinationAmount: '1',
    });
  });

  it('shows a hint instead of an empty destination list when no account can be the destination (AC-02)', async () => {
    form({ accounts: ACCOUNTS });
    const user = userEvent.setup();
    await user.click(typeButton('transfer'));

    expect(screen.getByText(es.movements.fields.destinationHintTransfer)).toBeDefined();
    await user.click(typeButton('exchange'));
    expect(screen.queryByText(es.movements.fields.destinationHintTransfer)).toBeNull();
    expect(screen.queryByText(es.movements.fields.destinationHintExchange)).toBeNull();
  });

  it('shows the exchange hint when there is no ARS and USD pair (AC-04)', async () => {
    form({
      accounts: [
        { id: 'a1', name: 'Caja', currency: 'ARS' },
        { id: 'a3', name: 'Banco', currency: 'ARS' },
      ],
    });
    await userEvent.setup().click(typeButton('exchange'));

    expect(screen.getByText(es.movements.fields.destinationHintExchange)).toBeDefined();
  });

  it('shows the preview the container computes: empty, with a rate or out of range (AC-05, AC-14, AC-15)', async () => {
    const previewRate = vi
      .fn<NonNullable<MovementFormProps['previewRate']>>()
      .mockReturnValue({ kind: 'empty' });
    form({ accounts: FOUR_ACCOUNTS, previewRate });
    const user = userEvent.setup();
    await user.click(typeButton('exchange'));
    await user.selectOptions(label(es.movements.fields.account), 'a1');
    await user.selectOptions(label(es.movements.fields.destinationAccount), 'a2');
    expect(screen.getByText(es.movements.exchange.impliedRateEmpty)).toBeDefined();

    previewRate.mockReturnValue({ kind: 'rate', text: '1.557,3000' });
    await user.type(label(es.movements.fields.amountOut), '1');
    expect(screen.getByRole('status').textContent).toContain('1.557,3000');
    expect(previewRate).toHaveBeenLastCalledWith({
      accountId: 'a1',
      destinationAccountId: 'a2',
      amount: '1',
      destinationAmount: '',
    });

    previewRate.mockReturnValue({ kind: 'out-of-range' });
    await user.type(label(es.movements.fields.amountIn), '1');
    expect(screen.getByRole('status').textContent).toContain(
      es.movements.exchange.impliedRateOutOfRange,
    );
  });

  it('ties destination and amount errors to their controls (accessibility)', async () => {
    form({
      accounts: FOUR_ACCOUNTS,
      errors: {
        fields: {
          destinationAccount: 'errors.movementCurrencyMismatch',
          destinationAmount: 'errors.impliedRateOutOfRange',
        },
      },
    });
    await userEvent.setup().click(typeButton('exchange'));

    const destination = label(es.movements.fields.destinationAccount);
    const amountIn = label(es.movements.fields.amountIn);
    expect(destination.getAttribute('aria-invalid')).toBe('true');
    expect(amountIn.getAttribute('aria-invalid')).toBe('true');
    expect(
      document.getElementById(amountIn.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe(es.errors.impliedRateOutOfRange);
  });
});

describe('MovementSaved (DISC-001-03c)', () => {
  it('says what was saved and offers to edit or undo it', async () => {
    const onUndo = vi.fn();
    renderIntl(<MovementSaved {...SAVED} rate={undefined} onUndo={onUndo} />);

    expect(screen.getByRole('status').textContent).toContain('$ 1.500,00 · Comida · Banco');
    expect(screen.getByRole('link', { name: es.movements.saved.edit }).getAttribute('href')).toBe(
      '/es/movements/edit?id=m1',
    );
    await userEvent.setup().click(screen.getByRole('button', { name: es.movements.saved.undo }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('shows the frozen rate of an expense or income as before (AC-06)', () => {
    renderIntl(<MovementSaved {...SAVED} rate="1250,50" />);

    expect(screen.getByRole('status').textContent).toContain(
      es.movements.saved.rate.replace('{rate}', '1250,50'),
    );
    expect(screen.queryByText(/implícita/i)).toBeNull();
  });

  it('shows the implied rate of an exchange (AC-05)', () => {
    renderIntl(<MovementSaved {...SAVED} rate="1557,3000" implied />);

    const status = screen.getByRole('status').textContent;
    expect(status).toContain(es.movements.saved.impliedRate.replace('{rate}', '1557,3000'));
    expect(status).not.toContain(es.movements.saved.rate.replace('{rate}', '1557,3000'));
  });

  it('shows no rate for a transfer (AC-01)', () => {
    renderIntl(<MovementSaved {...SAVED} rate={undefined} />);

    const status = screen.getByRole('status');
    expect(status.textContent).toContain(es.movements.saved.title);
    expect(status.textContent).not.toMatch(/por USD/);
    expect(screen.getByRole('link', { name: es.movements.saved.back })).toBeDefined();
  });
});

describe('movementFailureErrors: transfers and exchanges (DISC-001-03c)', () => {
  function failure(code: ApiFailure['code']): ApiFailure {
    return { ok: false, code, messageKey: 'unexpected' };
  }

  it.each([
    ['MOVEMENT_SAME_ACCOUNT', 'destinationAccount', 'errors.movementSameAccount'],
    ['MOVEMENT_CURRENCY_MISMATCH', 'destinationAccount', 'errors.movementCurrencyMismatch'],
    ['EXCHANGE_SAME_CURRENCY', 'destinationAccount', 'errors.exchangeSameCurrency'],
    ['IMPLIED_RATE_OUT_OF_RANGE', 'destinationAmount', 'errors.impliedRateOutOfRange'],
  ] as const)('puts %s on the %s field (AC-02, AC-04, AC-15)', (code, field, message) => {
    expect(movementFailureErrors(failure(code))).toEqual({ fields: { [field]: message } });
  });
});

describe('tags are rendered as text, never as markup (R-07)', () => {
  it.each(['<b>x</b>', '<img src=x onerror=alert(1)>'])(
    'a movement row shows the tag %s literally',
    (payload) => {
      const { container } = list([
        listItem('m1', 'expense', '2026-10-02T15:30:00.000Z', {
          movement: {
            ...listItem('m1', 'expense', '2026-10-02T15:30:00.000Z').movement,
            tags: [payload],
          },
        }),
      ]);

      const group = within(container).getByRole('group', { name: es.movements.list.tags });
      expect(group.textContent).toBe(payload);
      expect(container.querySelector('img, b')).toBeNull();
      expect(group.children).toHaveLength(1);
    },
  );
});

describe('rows without tags (DISC-001-03d with 03c types)', () => {
  it.each([
    ['transfer', es.movements.list.transferTitle],
    ['exchange', es.movements.list.exchangeTitle],
  ] as const)('a %s row renders its title and no tag group', (type, title) => {
    const base = listItem('m1', 'expense', '2026-10-02T15:30:00.000Z');
    const { container } = list([
      {
        ...base,
        movement: {
          ...base.movement,
          type,
          categoryId: null,
          destinationAccountId: 'a2',
          destinationAmount: '150050',
        },
        categoryName: undefined,
        destinationAccountName: 'Dolares',
        destinationCurrency: 'ARS',
      },
    ]);

    expect(within(container).getByText(title)).toBeDefined();
    expect(within(container).queryByRole('group', { name: es.movements.list.tags })).toBeNull();
  });
});
