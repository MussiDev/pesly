// @vitest-environment happy-dom
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { GroupPaymentItem } from '../src/features/movements/components/group-payment-row';
import {
  MovementList,
  type MovementListItem,
} from '../src/features/movements/components/movement-list';
import { movementExportRows } from '../src/features/movements/movement-export';
import { renderApp } from './support/render-app';
import { uuid } from './support/category-fixtures';

const GROUP = uuid(51);
const LONG_NAME = 'Maximiliano Alejandro Fernández Etcheverry de la Torre';

const payment = (overrides: Partial<GroupPaymentItem['payment']> = {}): GroupPaymentItem => ({
  payment: {
    id: uuid(61),
    groupId: GROUP,
    groupName: 'Departamento de Palermo',
    payerName: LONG_NAME,
    accountId: uuid(1),
    currency: 'ARS',
    amount: '345678950',
    occurredAt: '2026-10-02T15:00:00.000Z',
    ...overrides,
  },
  accountName: 'Banco Nación',
});

const expense = (id: number, time: string): MovementListItem => ({
  movement: {
    id: uuid(id),
    type: 'expense',
    accountId: uuid(1),
    categoryId: uuid(11),
    destinationAccountId: null,
    amount: '100000000',
    destinationAmount: null,
    occurredAt: `2026-10-02T${time}:00.000Z`,
    note: `Gasto ${time}`,
    rate: null,
    rateSource: null,
    rateType: null,
    createdAt: '2026-10-02T15:00:00.000Z',
    tags: [],
  },
  accountName: 'Banco Nación',
  currency: 'ARS',
  categoryName: 'Comida',
  destinationAccountName: undefined,
  destinationCurrency: undefined,
});

const show = (
  groupPayments: GroupPaymentItem[],
  items: MovementListItem[] = [],
  timeZone = 'UTC',
) =>
  renderApp(
    <MovementList
      items={items}
      groupPayments={groupPayments}
      timeZone={timeZone}
      hasMore={false}
      loadingMore={false}
      moreError={undefined}
      onShowMore={() => undefined}
    />,
  );

describe('a received group payment among the movements', () => {
  it('is an income line that names who paid, the group and the account, and opens the group', () => {
    show([payment()]);
    const link = screen.getByRole('link', { name: new RegExp(`${LONG_NAME} te pagó`) });
    expect(link.getAttribute('href')).toContain(`/groups/${GROUP}/settlements?month=2026-10`);
    expect(link.textContent).toContain('En el grupo Departamento de Palermo');
    expect(link.textContent).toContain('Banco Nación');
    expect(link.textContent).toMatch(/\+Ingreso\$\s3\.456\.789,50/);
    expect(link.textContent).not.toContain('No suma');
  });

  it('says why the money of an older debt is not income, all of it or a part', () => {
    show([payment({ returned: '345678950' })]);
    expect(
      screen.getByText('No suma como ingreso: es de gastos anteriores al 1 de enero de 2027'),
    ).toBeTruthy();
    cleanup();
    show([payment({ returned: '200000000' })]);
    expect(
      screen.getByText(
        /2\.000\.000 no suman como ingreso: son de gastos anteriores al 1 de enero de 2027/,
      ),
    ).toBeTruthy();
  });

  it('has no link once the person left the group, and a name for an unnamed payer', () => {
    show([payment({ groupId: null, payerName: null })]);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Te pagaron')).toBeTruthy();
  });

  it('goes by its time between the movements of its day and counts in the figure of the day', () => {
    show([payment()], [expense(71, '18:00'), expense(72, '10:00')]);
    const rows = screen.getAllByRole('listitem').map((row) => row.textContent);
    expect(rows[0]).toContain('Gasto 18:00');
    expect(rows[1]).toContain('te pagó');
    expect(rows[2]).toContain('Gasto 10:00');
    expect(screen.getByRole('heading', { name: 'Movimientos (3)' })).toBeTruthy();
    // 3,456,789.50 in, two expenses of 1,000,000.00 out.
    expect(screen.getByText(/1\.456\.789,50/)).toBeTruthy();
  });

  it('never adds pesos and dollars in the figure of the day', () => {
    const dollars = payment({ id: uuid(62), currency: 'USD', amount: '1234567' });
    show([payment(), dollars]);
    expect(screen.getByText(/12\.345,67/)).toBeTruthy();
    expect(screen.queryByText(/3\.469\.135/)).toBeNull();
  });

  it("makes a day of its own in the person's time zone", () => {
    show(
      [payment({ occurredAt: '2026-10-02T01:00:00.000Z' })],
      [expense(71, '18:00')],
      'America/Argentina/Buenos_Aires',
    );
    expect(document.querySelectorAll('h3 time')).toHaveLength(2);
    expect(document.querySelector('time[datetime="2026-10-01"]')).toBeTruthy();
  });

  it('is found by the payer or the group in the search box', async () => {
    show([payment()], [expense(71, '18:00')]);
    const search = screen.getByRole('searchbox');
    await userEvent.type(search, 'palermo');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText(/te pagó/)).toBeTruthy();
    await userEvent.clear(search);
    await userEvent.type(search, 'gasto 18');
    expect(screen.queryByText(/te pagó/)).toBeNull();
  });

  it('goes to the exported file as money that came in', () => {
    const rows = movementExportRows([], [], [payment()], 'UTC', {
      header: (column) => column,
      type: (type) => type,
      installments: String,
      groupPayment: 'Pago de grupo',
    });
    expect(rows[1]?.slice(0, 7)).toEqual([
      '2026-10-02',
      'Pago de grupo',
      `${LONG_NAME} · Departamento de Palermo`,
      '',
      'Banco Nación',
      '3456789.50',
      'ARS',
    ]);
  });
});
