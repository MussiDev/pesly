import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type DatabaseConnection } from '../../src/shared/db/client';
import { testDatabaseUrl } from '../helpers/test-database';
import { groupWorld, month, type GroupWorld } from './group-rule-world';

let connection: DatabaseConnection;
let w: GroupWorld;

beforeAll(() => {
  connection = createDatabase(testDatabaseUrl);
});
beforeEach(async () => {
  w = await groupWorld(connection);
});
afterAll(async () => {
  await connection.pool.end();
});

describe('an old debt is paid back after the rule starts', () => {
  it('raises the account and is not income: a dinner of 40,000 in December', async () => {
    await w.expense({ day: '2026-12-20', amount: 40000, others: 20000 });
    expect(await w.report('2027-02-20')).toEqual({ '2026-12': month({ spent: 20000 }) });

    await w.pay({ on: '2027-02-10', amount: 20000 });

    expect(await w.report('2027-02-20')).toEqual({
      '2026-12': month({ spent: 20000 }),
      '2027-02': month({ returned: 20000 }),
    });
  });

  it('covers the old debt first when a payment is for both', async () => {
    await w.expense({ day: '2026-12-20', amount: 40000, others: 20000 });
    await w.expense({ day: '2027-01-10', amount: 30000, others: 15000 });
    await w.pay({ on: '2027-02-10', amount: 25000 });
    await w.pay({ on: '2027-03-10', amount: 10000 });

    const report = await w.report('2027-03-20');
    expect(report).toEqual({
      '2026-12': month({ spent: 20000 }),
      '2027-01': month({ spent: 15000, paidForOthers: 15000 }),
      '2027-02': month({ income: 5000, returned: 20000 }),
      '2027-03': month({ income: 10000 }),
    });
    expect(Object.values(report).map(({ net }) => net)).toEqual([-20000n, -30000n, 5000n, 10000n]);
  });

  it('splits a payment again when an old expense changes, and no month before the start', async () => {
    const dinner = await w.expense({ day: '2026-12-20', amount: 40000, others: 20000 });
    await w.expense({ day: '2027-01-10', amount: 30000, others: 15000 });
    await w.pay({ on: '2027-02-10', amount: 25000 });
    await connection.pool.query('update group_expenses set amount = 3000000 where id = $1', [
      dinner.id,
    ]);
    await connection.pool.query(
      'update group_expense_shares set amount = 1500000 where expense_id = $1',
      [dinner.id],
    );

    const report = await w.report('2027-02-20');
    expect(report['2026-12']).toEqual(month({ spent: 15000 }));
    expect(report['2027-02']).toEqual(month({ income: 10000, returned: 15000 }));
  });

  it('only counts as old what was still owed when the rule started', async () => {
    await w.expense({ day: '2026-11-20', amount: 40000, others: 20000 });
    await w.pay({ on: '2026-12-10', amount: 12000 });
    await w.expense({ day: '2027-01-10', amount: 20000, others: 10000 });
    await w.pay({ on: '2027-01-15', amount: 18000 });

    expect(await w.report('2027-01-20')).toEqual({
      '2026-11': month({ spent: 20000 }),
      '2027-01': month({ spent: 10000, paidForOthers: 10000, income: 10000, returned: 8000 }),
    });
  });
});

describe('one installment of an older purchase', () => {
  const bought = {
    day: '2026-11-05',
    periods: ['2026-12', '2027-01', '2027-02'],
    installment: 10000,
  };

  async function sent(others = 5000) {
    const purchaseId = await w.purchase(bought);
    await w.sendInstallment({ purchaseId, number: 2, amount: 10000, others, on: '2027-01-08' });
    return purchaseId;
  }

  it('leaves the purchase month only when its statement is paid', async () => {
    await sent();
    expect(await w.report('2027-01-30')).toEqual({ '2026-11': month({ spent: 30000 }) });

    await w.payCard({ period: '2026-12', amount: 10000, on: '2027-01-09' });
    expect(await w.report('2027-01-30')).toEqual({ '2026-11': month({ spent: 30000 }) });

    await w.payCard({ period: '2027-01', amount: 10000, on: '2027-01-28' });
    expect(await w.report('2027-01-30')).toEqual({
      '2026-11': month({ spent: 25000 }),
      '2027-01': month({ paidForOthers: 5000 }),
    });

    await w.pay({ on: '2027-02-05', amount: 5000 });
    expect(await w.report('2027-02-10')).toEqual({
      '2026-11': month({ spent: 25000 }),
      '2027-01': month({ paidForOthers: 5000 }),
      '2027-02': month({ income: 5000 }),
    });
  });

  it.each([false, true])(
    'goes back when the payment is undone (marked as paid: %s)',
    async (settled) => {
      await sent();
      const payment = { period: '2027-01', amount: 10000, on: '2027-01-28', settled };
      const before = await w.report('2027-01-30');
      await w.payCard({ period: '2026-12', amount: 10000, on: '2027-01-09' });
      const movementId = await w.payCard(payment);
      const paid = await w.report('2027-01-30');
      expect(paid['2026-11']).toEqual(month({ spent: 25000 }));

      await w.undo(movementId);
      expect(await w.report('2027-01-30')).toEqual(before);

      await w.payCard(payment);
      expect(await w.report('2027-01-30')).toEqual(paid);
    },
  );

  it('takes the whole installment out when the other person owes all of it', async () => {
    await sent(10000);
    await w.payCard({ period: '2026-12', amount: 10000, on: '2027-01-09' });
    await w.payCard({ period: '2027-01', amount: 10000, on: '2027-01-28' });
    await w.pay({ on: '2027-02-05', amount: 4000 });
    await w.pay({ on: '2027-02-06', amount: 6000 });

    const report = await w.report('2027-02-10');
    expect(report).toEqual({
      '2026-11': month({ spent: 20000 }),
      '2027-01': month({ paidForOthers: 10000 }),
      '2027-02': month({ income: 10000 }),
    });
    expect(Object.values(report).reduce((sum, { net }) => sum + net, 0n)).toBe(-20000n);
  });

  it('uses the real shares: 190,000 of 570,000 are hers and 380,000 of the others', async () => {
    const purchaseId = await w.purchase({ ...bought, installment: 570000 });
    await w.sendInstallment({
      purchaseId,
      number: 2,
      amount: 570000,
      others: 380000,
      on: '2027-01-08',
    });
    await w.payCard({ period: '2026-12', amount: 570000, on: '2027-01-09' });
    expect(await w.report('2027-01-30')).toEqual({ '2026-11': month({ spent: 1710000 }) });
    await w.payCard({ period: '2027-01', amount: 570000, on: '2027-01-28' });
    await w.pay({ on: '2027-02-05', amount: 380000 });
    expect(await w.report('2027-02-10')).toEqual({
      '2026-11': month({ spent: 1330000 }),
      '2027-01': month({ paidForOthers: 380000 }),
      '2027-02': month({ income: 380000 }),
    });
  });

  it('takes nothing out with a partial payment', async () => {
    await sent();
    await w.payCard({ period: '2026-12', amount: 10000, on: '2027-01-09' });
    await w.payCard({ period: '2027-01', amount: 9999, on: '2027-01-28' });
    expect(await w.report('2027-01-30')).toEqual({ '2026-11': month({ spent: 30000 }) });
  });

  it('counts at once in the month of the payment when the statement was already paid', async () => {
    const purchaseId = await w.purchase(bought);
    await w.payCard({ period: '2026-12', amount: 10000, on: '2027-01-09' });
    await w.payCard({ period: '2027-01', amount: 10000, on: '2027-01-28' });
    await w.sendInstallment({
      purchaseId,
      number: 2,
      amount: 10000,
      others: 5000,
      on: '2027-02-08',
    });
    expect(await w.report('2027-02-10')).toEqual({
      '2026-11': month({ spent: 25000 }),
      '2027-01': month({ paidForOthers: 5000 }),
    });
  });

  it('counts on the day it is sent when the statement was paid before the rule started', async () => {
    const purchaseId = await w.purchase({ ...bought, periods: ['2026-11', '2026-12', '2027-01'] });
    await w.payCard({ period: '2026-11', amount: 10000, on: '2026-12-05' });
    await w.sendInstallment({
      purchaseId,
      number: 1,
      amount: 10000,
      others: 5000,
      on: '2027-02-08',
    });
    expect(await w.report('2027-02-10')).toEqual({
      '2026-11': month({ spent: 25000 }),
      '2027-02': month({ paidForOthers: 5000 }),
    });
  });

  it('follows each currency on its own', async () => {
    const pesos = await sent();
    const dollars = await w.purchase({ ...bought, installment: 30, currency: 'USD' });
    await w.sendInstallment({
      purchaseId: dollars,
      number: 2,
      amount: 30,
      others: 15,
      on: '2027-01-08',
      currency: 'USD',
    });
    expect(pesos).not.toBe(dollars);
    await w.payCard({ period: '2026-12', amount: 30, on: '2027-01-09', currency: 'USD' });
    await w.payCard({ period: '2027-01', amount: 30, on: '2027-01-28', currency: 'USD' });

    const inDollars = await w.report('2027-01-30', { display: 'USD' });
    expect(inDollars).toEqual({
      '2026-11': month({ spent: 75 }),
      '2027-01': month({ paidForOthers: 15 }),
    });
    // The pesos of the same statement are still to be paid.
    expect(await w.report('2027-01-30')).toEqual({ '2026-11': month({ spent: 30000 }) });
  });

  it('keeps every cent of amounts in millions', async () => {
    const purchaseId = await w.purchase({ ...bought, installment: 123456789 });
    await w.sendInstallment({
      purchaseId,
      number: 2,
      amount: 123456789,
      others: 61728394,
      on: '2027-01-08',
    });
    await w.payCard({ period: '2026-12', amount: 123456789, on: '2027-01-09' });
    await w.payCard({ period: '2027-01', amount: 123456789, on: '2027-01-28' });
    expect(await w.report('2027-01-30')).toEqual({
      '2026-11': month({ spent: 370370367 - 61728394 }),
      '2027-01': month({ paidForOthers: 61728394 }),
    });
  });
});

describe('a card purchase in one payment', () => {
  it('made before the start and sent after it waits for its statement, and is not old debt', async () => {
    await w.expense({
      day: '2026-12-20',
      amount: 20000,
      others: 10000,
      with: 'card',
      sentOn: '2027-01-05',
    });
    expect(await w.report('2027-01-07')).toEqual({ '2026-12': month({ spent: 20000 }) });

    const payment = await w.payCard({ period: '2026-12', amount: 20000, on: '2027-01-09' });
    const paid = {
      '2026-12': month({ spent: 10000 }),
      '2027-01': month({ paidForOthers: 10000 }),
    };
    expect(await w.report('2027-01-10')).toEqual(paid);

    await w.undo(payment);
    expect(await w.report('2027-01-10')).toEqual({ '2026-12': month({ spent: 20000 }) });

    await w.payCard({ period: '2026-12', amount: 20000, on: '2027-01-09' });
    await w.pay({ on: '2027-02-05', amount: 10000 });
    expect(await w.report('2027-02-10')).toEqual({ ...paid, '2027-02': month({ income: 10000 }) });
  });

  it('uses the real shares: 190,000 of 570,000 are hers and 380,000 of the others', async () => {
    await w.expense({
      day: '2026-12-20',
      amount: 570000,
      others: 380000,
      with: 'card',
      sentOn: '2027-01-05',
    });
    expect(await w.report('2027-01-07')).toEqual({ '2026-12': month({ spent: 570000 }) });
    await w.payCard({ period: '2026-12', amount: 570000, on: '2027-01-09' });
    await w.pay({ on: '2027-02-05', amount: 380000 });
    expect(await w.report('2027-02-10')).toEqual({
      '2026-12': month({ spent: 190000 }),
      '2027-01': month({ paidForOthers: 380000 }),
      '2027-02': month({ income: 380000 }),
    });
  });

  it('sent before the start keeps the previous rule, paid or not', async () => {
    await w.expense({
      day: '2026-12-20',
      amount: 20000,
      others: 10000,
      with: 'card',
      sentOn: '2026-12-22',
    });
    const before = { '2026-12': month({ spent: 10000 }) };
    expect(await w.report('2027-01-07')).toEqual(before);
    await w.payCard({ period: '2026-12', amount: 20000, on: '2027-01-09' });
    expect(await w.report('2027-01-10')).toEqual(before);
    await w.pay({ on: '2027-02-05', amount: 10000 });
    expect(await w.report('2027-02-10')).toEqual({
      ...before,
      '2027-02': month({ returned: 10000 }),
    });
  });

  it('sent after the start with its statement paid before it counts on the day it is sent', async () => {
    await w.payCard({ period: '2026-11', amount: 20000, on: '2026-12-05' });
    await w.expense({
      day: '2026-11-20',
      amount: 20000,
      others: 10000,
      with: 'card',
      sentOn: '2027-01-05',
    });
    expect(await w.report('2027-01-07')).toEqual({
      '2026-11': month({ spent: 10000 }),
      '2027-01': month({ paidForOthers: 10000 }),
    });
  });

  it('counts whole until it is paid, and the group expense of a bank account never waits', async () => {
    await w.expense({ day: '2027-01-10', amount: 20000, others: 10000, with: 'card' });
    await w.expense({ day: '2027-01-11', amount: 6000, others: 3000 });
    expect(await w.report('2027-01-12')).toEqual({
      '2027-01': month({ spent: 23000, paidForOthers: 3000 }),
    });
  });
});

describe('debts in both directions', () => {
  const scenario = async () => {
    const purchaseId = await w.purchase({
      day: '2026-11-05',
      periods: ['2026-12', '2027-01'],
      installment: 10000,
    });
    await w.sendInstallment({
      purchaseId,
      number: 1,
      amount: 10000,
      others: 5000,
      on: '2027-01-02',
    });
    await w.payCard({ period: '2026-12', amount: 10000, on: '2027-01-09' });
    await w.expense({ day: '2027-01-10', amount: 40000, others: 20000 });
    await w.expense({ day: '2027-01-11', amount: 16000, others: 8000, paidBy: 'bruno' });
  };
  const january = { spent: 28000, paidForOthers: 25000 };

  it('adds what was compensated, so net ends in what the person consumed', async () => {
    await scenario();
    const november = month({ spent: 15000 });
    expect(await w.report('2027-01-12')).toEqual({
      '2026-11': november,
      '2027-01': month(january),
    });

    await w.pay({ on: '2027-01-13', amount: 10000 });
    expect((await w.report('2027-01-14'))['2027-01']).toEqual(
      month({ ...january, income: 10000, compensated: 8000 }),
    );
    await w.pay({ on: '2027-01-15', amount: 7000 });
    const report = await w.report('2027-01-16');
    expect(report['2027-01']).toEqual(month({ ...january, income: 17000, compensated: 8000 }));
    // Nothing is left to pay: 15,000 of the purchase, 20,000 of the dinner and 8,000 of the taxi.
    expect(Object.values(report).reduce((sum, { net }) => sum + net, 0n)).toBe(-43000n);
  });

  it('paying the other person is neither an expense nor income', async () => {
    await w.expense({ day: '2027-01-11', amount: 16000, others: 8000, paidBy: 'bruno' });
    const before = await w.report('2027-01-20');
    await w.pay({ on: '2027-01-15', amount: 8000, from: 'ana' });
    expect(await w.report('2027-01-20')).toEqual(before);
    expect(before).toEqual({ '2027-01': month({ spent: 8000 }) });
  });

  it('a payment that joins pesos and dollars counts the cash that came in', async () => {
    await w.expense({ day: '2027-01-10', amount: 40000, others: 20000 });
    await w.expense({
      day: '2027-01-11',
      amount: 20,
      others: 10,
      paidBy: 'bruno',
      currency: 'USD',
    });
    await w.pay({
      on: '2027-01-15',
      amount: 10000,
      consolidated: { rate: 10000000n, legs: { ARS: 20000, USD: -10 } },
    });
    const report = await w.report('2027-01-20');
    expect(report['2027-01']).toMatchObject({
      paidForOthers: 20000n,
      income: 10000n,
      compensated: 10000n,
    });
  });
});

describe('the filters of the report', () => {
  it('keeps what entered the account, and nothing of a group with a tag', async () => {
    await w.expense({ day: '2027-01-10', amount: 30000, others: 15000 });
    await w.pay({ on: '2027-01-12', amount: 9000 });
    await w.pay({ on: '2027-01-13', amount: 6000, withoutAccount: true });
    expect((await w.report('2027-01-20'))['2027-01']).toEqual(
      month({ spent: 15000, paidForOthers: 15000, income: 15000 }),
    );
    expect(await w.report('2027-01-20', { accountId: w.bank.ARS })).toEqual({
      '2027-01': month({ income: 9000 }),
    });
    expect(await w.report('2027-01-20', { accountId: w.cardAccounts.ARS })).toEqual({});
    expect(await w.report('2027-01-20', { tag: 'trip' })).toEqual({});
  });
});
