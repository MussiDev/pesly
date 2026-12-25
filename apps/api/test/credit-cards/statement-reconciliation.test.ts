import { describe, expect, it } from 'vitest';
import { AppError } from '@pesly/shared';
import { CheckStatementImport } from '../../src/credit-cards/application/check-statement-import';
import { CreateCreditCard } from '../../src/credit-cards/application/create-credit-card';
import { CreateInstallmentPurchase } from '../../src/credit-cards/application/create-installment-purchase';
import {
  ImportCardStatement,
  type StatementImportLineInput,
} from '../../src/credit-cards/application/import-card-statement';
import { ListStatements } from '../../src/credit-cards/application/list-statements';
import { RecordStatementPayment } from '../../src/credit-cards/application/record-statement-payment';
import { RestartCard } from '../../src/credit-cards/application/restart-card';
import { SettleStatement } from '../../src/credit-cards/application/settle-statement';
import { findDuplicate, periodOfClosing } from '../../src/credit-cards/domain/statement-import';
import { allocatePayments } from '../../src/credit-cards/domain/statement-payment';
import { ResourceNotFound } from '../../src/shared/access';
import {
  FakeActivity,
  FakeCardExpenses,
  FakeCardPurchases,
  FakeClock,
  FakeExpenseRecorder,
  FakeTimeZones,
  InMemoryCreditCards,
  installmentFakes,
  readScopeFor,
  writeScopeFor,
} from './fakes';

const ANA = 'ana';
const FOOD = 'food';

/** A card that closes on the 24th and is due on the 5th, seen on 2026-10-06 at midday. */
async function world(now = '2026-10-06T15:00:00.000Z') {
  const clock = new FakeClock(new Date(now));
  const recorder = new FakeExpenseRecorder(clock);
  const fakes = installmentFakes();
  const deps = {
    cards: new InMemoryCreditCards(),
    activity: new FakeActivity(),
    timeZones: new FakeTimeZones(),
    clock,
    expenses: recorder,
    purchases: new FakeCardPurchases(recorder, fakes.credits),
    cardExpenses: new FakeCardExpenses(recorder),
    ...fakes,
  };
  const scope = await writeScopeFor(ANA);
  const create = new CreateInstallmentPurchase(deps);
  const card = await new CreateCreditCard(deps).execute(scope, {
    name: 'Visa',
    closingDay: 24,
    dueDay: 5,
  });
  const importer = new ImportCardStatement(deps, create);
  const checker = new CheckStatementImport(deps);
  const lister = new ListStatements(deps);
  const statementOf = async (period: string) => {
    const found = (await lister.execute(scope, card.id)).find((view) => view.period === period);
    if (!found) throw new Error(`missing statement ${period}`);
    return found;
  };
  return {
    ...deps,
    scope,
    card,
    recorder,
    lister,
    statementOf,
    settle: new SettleStatement(deps),
    pay: new RecordStatementPayment(deps),
    restart: new RestartCard(deps),
    installment: create,
    importFile: (closingDate: string, dueDate: string, lines: StatementImportLineInput[]) =>
      importer.execute(scope, card.id, { closingDate, dueDate, categoryId: FOOD, lines }),
    check: async (closingDate: string, lines: StatementImportLineInput[]) =>
      checker.execute(await readScopeFor(ANA), card.id, { closingDate, lines }),
    typed: (amount: bigint, occurredAt: string) =>
      recorder.record(scope, {
        accountId: card.arsAccountId,
        categoryId: FOOD,
        amount,
        occurredAt: new Date(occurredAt),
        rate: { source: 'automatic' },
      }),
  };
}

const line = (overrides: Partial<StatementImportLineInput> = {}): StatementImportLineInput => ({
  date: '2026-09-10',
  description: 'Tienda',
  voucher: null,
  currency: 'ARS',
  amount: 10000n,
  installmentNumber: null,
  installmentCount: null,
  kind: 'purchase',
  ...overrides,
});

describe('an imported file and the statement it describes', () => {
  it('takes the dates of the file and holds every line of it, on a statement already stored', async () => {
    const w = await world('2026-09-10T15:00:00.000Z');
    await w.lister.execute(w.scope, w.card.id);
    w.clock.current = new Date('2026-10-06T15:00:00.000Z');

    await w.importFile('2026-09-29', '2026-10-09', [
      line(),
      line({ date: '2026-09-28', amount: 20000n }),
      line({ date: '2026-09-29', amount: 500n, kind: 'fee' }),
    ]);

    expect(await w.statementOf('2026-09')).toMatchObject({
      closingDate: '2026-09-29',
      dueDate: '2026-10-09',
      totals: { ARS: 30500n },
    });
    expect((await w.statementOf('2026-10')).totals.ARS).toBe(0n);
  });

  it('keeps a purchase the bank billed a cycle late on the statement that billed it', async () => {
    const w = await world();
    await w.importFile('2026-08-24', '2026-09-05', [line({ date: '2026-08-10' })]);
    await w.importFile('2026-09-24', '2026-10-05', [
      line({ date: '2026-08-23', amount: 7000n }),
      line({ amount: 3000n }),
    ]);

    expect((await w.statementOf('2026-08')).totals.ARS).toBe(10000n);
    expect((await w.statementOf('2026-09')).totals.ARS).toBe(10000n);
  });

  it('keeps the stored dates when those of the file would cross a neighbour (error path)', async () => {
    const w = await world();
    await w.importFile('2026-08-24', '2026-09-05', [line({ date: '2026-08-10' })]);
    const [august] = await w.cards.listStatements(w.scope, w.card.id);
    await w.cards.updateStatement(w.scope, w.card.id, august?.id ?? '', {
      closingDate: '2026-09-20',
      dueDate: '2026-09-30',
    });

    await w.importFile('2026-09-05', '2026-10-01', [line()]);

    expect(await w.statementOf('2026-09')).toMatchObject({
      closingDate: '2026-09-24',
      totals: { ARS: 10000n },
    });
  });

  it('lowers the total by a refund, which needs no category and is imported once', async () => {
    const w = await world();
    const lines = [line(), line({ kind: 'refund', amount: 4000n, description: 'Devolución' })];

    expect(await w.importFile('2026-09-24', '2026-10-05', lines)).toMatchObject({
      created: 2,
      createdExpenses: 1,
      createdRefunds: 1,
    });
    expect(await w.importFile('2026-09-24', '2026-10-05', lines)).toMatchObject({ created: 0 });
    expect((await w.statementOf('2026-09')).totals.ARS).toBe(6000n);
  });
});

describe('periodOfClosing', () => {
  const card = { closingDay: 30, dueDay: 10 };

  it('is the month of the closing, or the cycle whose closing drifted over the edge', () => {
    expect(periodOfClosing('2026-09-24', [], { closingDay: 24, dueDay: 5 })).toBe('2026-09');
    expect(periodOfClosing('2026-10-01', [], card)).toBe('2026-09');
    expect(periodOfClosing('2026-08-31', [], { closingDay: 1, dueDay: 10 })).toBe('2026-09');
  });

  it('is the stored statement that closes that very day', () => {
    const stored = [{ period: '2026-08', closingDate: '2026-09-02', dueDate: '2026-09-10' }];
    expect(periodOfClosing('2026-09-02', stored, { closingDay: 2, dueDay: 10 })).toBe('2026-08');
  });

  it('stays in the month when no usual closing is near it (error path)', () => {
    expect(periodOfClosing('2026-10-15', [], card)).toBe('2026-10');
  });
});

describe('lines that may already be on the card', () => {
  it('points at an expense typed by hand, and matching it moves it instead of adding another', async () => {
    const w = await world();
    const typed = await w.typed(10000n, '2026-09-12T15:00:00Z');

    const [checked] = await w.check('2026-09-24', [line()]);
    expect(checked).toEqual({
      state: 'possible_duplicate',
      match: { id: typed.id, date: '2026-09-12', note: null },
    });

    const result = await w.importFile('2026-09-24', '2026-10-05', [line({ matchId: typed.id })]);
    expect(result).toMatchObject({ created: 0, linked: 1 });
    expect(w.recorder.expenses).toHaveLength(1);
    expect((await w.statementOf('2026-09')).totals.ARS).toBe(10000n);
    expect(await w.check('2026-09-24', [line()])).toEqual([{ state: 'imported', match: null }]);
  });

  it('explains one line with each expense, and none far away or of other amount', async () => {
    const w = await world();
    await w.typed(10000n, '2026-09-10T15:00:00Z');
    await w.typed(5000n, '2026-09-01T15:00:00Z');

    const states = (
      await w.check('2026-09-24', [
        line(),
        line(),
        line({ amount: 5000n }),
        line({ kind: 'refund' }),
      ])
    ).map((item) => item.state);

    expect(states).toEqual(['possible_duplicate', 'new', 'new', 'new']);
  });

  it('recognises an installment purchase typed by hand and keeps it', async () => {
    const w = await world();
    const purchase = await w.installment.createUnmetered(w.scope, w.card.id, {
      categoryId: FOOD,
      amount: 100000n,
      currency: 'ARS',
      installments: 3,
      purchasedOn: '2026-09-09',
      firstPeriod: '2026-10',
    });
    const bank = line({ amount: 33333n, installmentNumber: 1, installmentCount: 3 });

    const [checked] = await w.check('2026-09-24', [bank]);
    expect(checked).toMatchObject({ state: 'possible_duplicate', match: { id: purchase.id } });

    const result = await w.importFile('2026-09-24', '2026-10-05', [
      { ...bank, matchId: purchase.id },
    ]);
    expect(result).toMatchObject({ created: 0, linked: 1 });
    expect(w.installments.purchases.size).toBe(1);
  });

  it('answers not found for a match that is not on the card and stores nothing (sad path)', async () => {
    const w = await world();
    const bogus = '7c1f6a40-0000-4000-8000-00000000dead';
    await expect(
      w.importFile('2026-09-24', '2026-10-05', [line({ matchId: bogus })]),
    ).rejects.toBeInstanceOf(ResourceNotFound);
    await expect(
      w.importFile('2026-09-24', '2026-10-05', [
        line({ matchId: bogus, installmentNumber: 1, installmentCount: 3 }),
      ]),
    ).rejects.toBeInstanceOf(ResourceNotFound);
    expect(w.statementImports.stored.size).toBe(0);
    expect(w.recorder.expenses).toHaveLength(0);
  });

  it('takes the nearest day among several', () => {
    const expense = (id: string, day: string) => ({
      id,
      day,
      currency: 'ARS' as const,
      amount: 10000n,
      note: null,
    });
    const found = findDuplicate(
      line(),
      [expense('far', '2026-09-08'), expense('near', '2026-09-11')],
      [],
    );
    expect(found?.id).toBe('near');
  });
});

describe('payments and their statement', () => {
  const statements = [
    { id: 'old', period: '2026-08', totals: { ARS: 10000n, USD: 0n } },
    { id: 'new', period: '2026-09', totals: { ARS: 8000n, USD: 0n } },
  ];

  it('covers the statement it names, and only the excess goes to the oldest debt', () => {
    const views = allocatePayments(statements, {
      unassigned: { ARS: 0n, USD: 0n },
      byPeriod: new Map([['2026-09', { ARS: 9000n, USD: 0n }]]),
    });
    expect(views.get('new')?.ARS).toEqual({ paid: 8000n, status: 'paid' });
    expect(views.get('old')?.ARS).toEqual({ paid: 1000n, status: 'partially_paid' });
  });

  it('needs no payment for a total that refunds took below zero (error path)', () => {
    const views = allocatePayments(
      [
        { id: 'credit', period: '2026-08', totals: { ARS: -500n, USD: 0n } },
        ...statements.slice(1),
      ],
      { unassigned: { ARS: 8000n, USD: 0n }, byPeriod: new Map() },
    );
    expect(views.get('credit')?.ARS.paid).toBe(0n);
    expect(views.get('new')?.ARS.status).toBe('paid');
  });

  it('records a payment on the chosen statement and refuses one of another card (sad path)', async () => {
    const w = await world();
    await w.importFile('2026-08-24', '2026-09-05', [line({ date: '2026-08-10' })]);
    await w.importFile('2026-09-24', '2026-10-05', [line({ amount: 8000n })]);
    const september = await w.statementOf('2026-09');
    const payment = {
      currency: 'ARS' as const,
      sourceAccountId: 'bank',
      amount: 8000n,
      occurredAt: new Date('2026-10-05T15:00:00Z'),
    };

    await w.pay.execute(w.scope, w.card.id, { ...payment, statementId: september.id });

    expect((await w.statementOf('2026-09')).payments?.ARS.status).toBe('paid');
    expect((await w.statementOf('2026-08')).payments?.ARS.status).toBe('unpaid');
    await expect(
      w.pay.execute(w.scope, w.card.id, { ...payment, statementId: 'other' }),
    ).rejects.toBeInstanceOf(ResourceNotFound);
  });
});

describe('SettleStatement', () => {
  it('marks what is left as paid without touching a bank account, once', async () => {
    const w = await world();
    await w.importFile('2026-08-24', '2026-09-05', [line({ date: '2026-08-10' })]);
    const august = await w.statementOf('2026-08');

    const settled = await w.settle.execute(w.scope, w.card.id, august.id, 'Antes de Pesly');
    await w.settle.execute(w.scope, w.card.id, august.id);

    expect(settled.payments?.ARS).toEqual({ paid: 10000n, status: 'paid' });
    expect(w.credits.credits).toHaveLength(1);
    expect(w.credits.credits[0]).toMatchObject({
      amount: 10000n,
      kind: 'payment',
      note: 'Antes de Pesly',
      occurredAt: new Date('2026-09-05T15:00:00.000Z'),
    });
    expect(w.paymentRecorder.payments).toHaveLength(0);
  });

  it('refuses an open statement and one that does not exist (sad path)', async () => {
    const w = await world();
    const open = await w.statementOf('2026-10');
    await expect(w.settle.execute(w.scope, w.card.id, open.id)).rejects.toBeInstanceOf(AppError);
    await expect(w.settle.execute(w.scope, w.card.id, 'missing')).rejects.toBeInstanceOf(
      ResourceNotFound,
    );
  });
});

describe('RestartCard', () => {
  it('starts after the previous closing for purchases and after its own for payments', async () => {
    const w = await world();
    await w.importFile('2026-08-24', '2026-09-05', [line({ date: '2026-08-10' })]);
    await w.lister.execute(w.scope, w.card.id);

    await w.restart.execute(w.scope, w.card.id, '2026-09');

    expect(w.contents.erased).toEqual([
      {
        range: {
          period: '2026-09',
          purchasesFrom: new Date('2026-08-25T03:00:00.000Z'),
          paymentsFrom: new Date('2026-09-25T03:00:00.000Z'),
        },
        today: '2026-10-06',
      },
    ]);
  });

  it('is the whole card without a month, or when no statement is earlier', async () => {
    const w = await world();
    await w.restart.preview(await readScopeFor(ANA), w.card.id);
    await w.restart.preview(await readScopeFor(ANA), w.card.id, '2026-01');
    expect(w.contents.summarized).toEqual([null, null]);
  });

  it('answers not found for the card of someone else (sad path)', async () => {
    const w = await world();
    const bob = await writeScopeFor('bob');
    await expect(w.restart.execute(bob, w.card.id)).rejects.toBeInstanceOf(ResourceNotFound);
    await expect(w.restart.preview(bob, w.card.id)).rejects.toBeInstanceOf(ResourceNotFound);
    expect(w.contents.erased).toHaveLength(0);
  });
});
