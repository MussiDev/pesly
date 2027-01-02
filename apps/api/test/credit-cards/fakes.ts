import { randomUUID } from 'node:crypto';
import { dateInTimeZone, type CardCategoryRule } from '@pesly/shared';
import type { AccountActivity } from '../../src/credit-cards/application/ports/account-activity';
import type { CardPayments } from '../../src/credit-cards/application/ports/card-payments';
import type {
  CardContents,
  CardContentsRange,
  CardContentsSummary,
} from '../../src/credit-cards/application/ports/card-contents';
import type {
  CardCredit,
  CardCreditRecorder,
} from '../../src/credit-cards/application/ports/card-credit-recorder';
import type {
  CardExpenseRow,
  CardExpenses,
  CardPurchases,
} from '../../src/credit-cards/application/ports/card-purchases';
import type { CardReceipts } from '../../src/credit-cards/domain/statement-payment';
import type {
  AutomaticDebitKey,
  AutomaticDebitLog,
  AutomaticDebitSettlement,
  ClaimResult,
} from '../../src/credit-cards/application/ports/automatic-debit-log';
import type {
  AutomaticDebitRecorder,
  AutomaticDebitTransfer,
} from '../../src/credit-cards/application/ports/automatic-debit-recorder';
import type {
  AutomaticDebitEntry,
  AutomaticDebitSource,
} from '../../src/credit-cards/application/ports/automatic-debit-source';
import type { Clock } from '../../src/credit-cards/application/ports/clock';
import type {
  StatementReminderInput,
  StatementReminderPublisher,
  StatementReminderRef,
} from '../../src/credit-cards/application/ports/statement-reminder-publisher';
import type {
  ReminderLanguage,
  StatementReminderEntry,
  StatementReminderSource,
} from '../../src/credit-cards/application/ports/statement-reminder-source';
import { settledKey } from '../../src/credit-cards/domain/automatic-debit';
import { reminderKey } from '../../src/credit-cards/domain/statement-reminder';
import type {
  DebitAccountInfo,
  DebitAccounts,
} from '../../src/credit-cards/application/ports/debit-accounts';
import type { Currency } from '../../src/credit-cards/domain/statement-payment';
import type { ExpenseCategoryGuard } from '../../src/credit-cards/application/ports/expense-category-guard';
import type {
  InstallmentPurchaseChange,
  InstallmentRepository,
  NewInstallmentPurchase,
} from '../../src/credit-cards/application/ports/installment-repository';
import type {
  InstallmentWriteLimit,
  WriteUnit,
} from '../../src/credit-cards/application/ports/installment-write-limit';
import type {
  InstallmentPurchase,
  InstallmentRow,
} from '../../src/credit-cards/domain/installment';
import type {
  ExpenseRecorder,
  StoredExpense,
  ExpenseToRecord,
} from '../../src/credit-cards/application/ports/expense-recorder';
import type {
  DailyPurchase,
  StatementTotals,
} from '../../src/credit-cards/domain/statement-assignment';
import type {
  CardChanges,
  CreateCreditCardData,
  CreditCardRepository,
  StatementDates,
} from '../../src/credit-cards/application/ports/credit-card-repository';
import type {
  PaymentToRecord,
  RecordedPaymentMovement,
  StatementPaymentRecorder,
  StoredPaymentMovement,
} from '../../src/credit-cards/application/ports/statement-payment-recorder';
import type { CardCategoryRules } from '../../src/credit-cards/application/ports/card-category-rules';
import type { StatementImportRepository } from '../../src/credit-cards/application/ports/statement-import-repository';
import type { UserTimeZone } from '../../src/credit-cards/application/ports/user-time-zone';
import {
  linkedAccountNames,
  type CreditCard,
  type Statement,
  type StatementDraft,
} from '../../src/credit-cards/domain/credit-card';
import { CardAccountNameTaken } from '../../src/credit-cards/domain/errors';
import type { AccessScope } from '../../src/shared/access';

export { readScopeFor, writeScopeFor } from '../accounts/fakes';

interface CardRow {
  ownerId: string;
  card: CreditCard;
}

/** In-memory repository: rows are visible only to their owner; taken account names collide. */
export class InMemoryCreditCards implements CreditCardRepository {
  readonly cards = new Map<string, CardRow>();
  readonly statements = new Map<string, Statement>();
  /** Lower-cased account names per owner, standing in for the accounts table. */
  readonly accountNames = new Map<string, Set<string>>();
  readonly deletedAccounts: string[] = [];

  private namesOf(ownerId: string): Set<string> {
    let names = this.accountNames.get(ownerId);
    if (!names) {
      names = new Set();
      this.accountNames.set(ownerId, names);
    }
    return names;
  }

  private visible(scope: AccessScope, id: string): CreditCard | null {
    const row = this.cards.get(id);
    return row && row.ownerId === scope.userId ? row.card : null;
  }

  create(
    scope: AccessScope<'write'>,
    data: CreateCreditCardData,
  ): Promise<{ card: CreditCard; statement: Statement }> {
    const names = linkedAccountNames(data.name);
    const taken = this.namesOf(scope.userId);
    if (taken.has(names.ARS.toLowerCase()) || taken.has(names.USD.toLowerCase())) {
      return Promise.reject(new CardAccountNameTaken());
    }
    taken.add(names.ARS.toLowerCase());
    taken.add(names.USD.toLowerCase());
    const card: CreditCard = {
      id: randomUUID(),
      name: data.name,
      closingDay: data.closingDay,
      dueDay: data.dueDay,
      reminderDays: data.reminderDays,
      lastFour: data.lastFour ?? null,
      network: data.network ?? null,
      creditLimit: data.creditLimit ?? null,
      arsAccountId: randomUUID(),
      usdAccountId: randomUUID(),
      debitAccounts: { ARS: null, USD: null },
      createdAt: new Date('2026-10-06T12:00:00.000Z'),
    };
    this.cards.set(card.id, { ownerId: scope.userId, card });
    const statement = this.store(card.id, data.firstStatement);
    return Promise.resolve({ card, statement });
  }

  private store(cardId: string, draft: StatementDraft): Statement {
    const statement: Statement = { id: randomUUID(), cardId, ...draft };
    this.statements.set(statement.id, statement);
    return statement;
  }

  list(scope: AccessScope): Promise<CreditCard[]> {
    return Promise.resolve(
      [...this.cards.values()].filter((row) => row.ownerId === scope.userId).map((row) => row.card),
    );
  }

  findById(scope: AccessScope, id: string): Promise<CreditCard | null> {
    return Promise.resolve(this.visible(scope, id));
  }

  listStatements(scope: AccessScope, cardId: string): Promise<Statement[]> {
    if (!this.visible(scope, cardId)) return Promise.resolve([]);
    return Promise.resolve(
      [...this.statements.values()]
        .filter((statement) => statement.cardId === cardId)
        .sort((a, b) => a.closingDate.localeCompare(b.closingDate)),
    );
  }

  insertStatements(
    scope: AccessScope<'write'>,
    cardId: string,
    drafts: readonly StatementDraft[],
  ): Promise<void> {
    if (!this.visible(scope, cardId)) return Promise.resolve();
    for (const draft of drafts) {
      const exists = [...this.statements.values()].some(
        (statement) => statement.cardId === cardId && statement.period === draft.period,
      );
      if (!exists) this.store(cardId, draft);
    }
    return Promise.resolve();
  }

  updateStatement(
    scope: AccessScope<'write'>,
    cardId: string,
    statementId: string,
    dates: StatementDates,
  ): Promise<Statement | null> {
    const statement = this.statements.get(statementId);
    if (!this.visible(scope, cardId) || statement?.cardId !== cardId) return Promise.resolve(null);
    const updated = { ...statement, ...dates };
    this.statements.set(statementId, updated);
    return Promise.resolve(updated);
  }

  updateDays(
    scope: AccessScope<'write'>,
    cardId: string,
    settings: CardChanges,
    statements: readonly Statement[],
  ): Promise<CreditCard | null> {
    const row = this.cards.get(cardId);
    if (!row || row.ownerId !== scope.userId) return Promise.resolve(null);
    row.card = { ...row.card, ...settings };
    for (const statement of statements) this.statements.set(statement.id, statement);
    return Promise.resolve(row.card);
  }

  updateDebitAccounts(
    scope: AccessScope<'write'>,
    cardId: string,
    links: CreditCard['debitAccounts'],
  ): Promise<CreditCard | null> {
    const row = this.cards.get(cardId);
    if (!row || row.ownerId !== scope.userId) return Promise.resolve(null);
    row.card = { ...row.card, debitAccounts: links };
    return Promise.resolve(row.card);
  }

  isCardAccount(scope: AccessScope, accountId: string): Promise<boolean> {
    return Promise.resolve(
      [...this.cards.values()].some(
        (row) =>
          row.ownerId === scope.userId &&
          (row.card.arsAccountId === accountId || row.card.usdAccountId === accountId),
      ),
    );
  }

  delete(scope: AccessScope<'write'>, card: CreditCard): Promise<boolean> {
    if (!this.visible(scope, card.id)) return Promise.resolve(false);
    this.cards.delete(card.id);
    for (const [id, statement] of this.statements) {
      if (statement.cardId === card.id) this.statements.delete(id);
    }
    this.deletedAccounts.push(card.arsAccountId, card.usdAccountId);
    return Promise.resolve(true);
  }
}

export class FakeActivity implements AccountActivity {
  readonly withMovements = new Set<string>();

  hasMovements(accountId: string): Promise<boolean> {
    return Promise.resolve(this.withMovements.has(accountId));
  }
}

export class FakeTimeZones implements UserTimeZone {
  zone = 'America/Argentina/Buenos_Aires';

  timeZoneOf(): Promise<string> {
    return Promise.resolve(this.zone);
  }
}

export interface RecordedExpense {
  ownerId: string;
  id: string;
  accountId: string;
  categoryId: string;
  amount: bigint;
  occurredAt: Date;
  note?: string;
  rate: ExpenseToRecord['rate'];
  statement?: ExpenseToRecord['statement'];
}

/** Stores expenses in memory; refuses a future date like the movements rules do. */
export class FakeExpenseRecorder implements ExpenseRecorder {
  readonly expenses: RecordedExpense[] = [];
  /** When set, the next call rejects with it and stores nothing. */
  failWith: Error | null = null;

  /** How many expenses came through the path that spends no creation limit unit. */
  unmetered = 0;

  constructor(private readonly clock: Clock) {}

  recordUnmetered(
    scope: AccessScope<'write'>,
    expense: ExpenseToRecord,
  ): Promise<{ id: string; occurredAt: Date }> {
    this.unmetered += 1;
    return this.record(scope, expense);
  }

  find(scope: AccessScope, id: string): Promise<StoredExpense | null> {
    const found = this.expenses.find((e) => e.id === id && e.ownerId === scope.userId);
    return Promise.resolve(
      found === undefined
        ? null
        : {
            type: 'expense',
            accountId: found.accountId,
            categoryId: found.categoryId,
            amount: found.amount,
            occurredAt: found.occurredAt,
            note: found.note ?? null,
            rate: {
              source: found.rate.source,
              value: found.rate.source === 'manual' ? found.rate.value : 0n,
            },
          },
    );
  }

  record(
    scope: AccessScope<'write'>,
    expense: ExpenseToRecord,
    requestedId?: string,
  ): Promise<{ id: string; occurredAt: Date }> {
    if (this.failWith) return Promise.reject(this.failWith);
    if (expense.occurredAt.getTime() > this.clock.now().getTime()) {
      return Promise.reject(new Error('MOVEMENT_DATE_IN_FUTURE'));
    }
    const id = requestedId ?? randomUUID();
    this.expenses.push({ ownerId: scope.userId, id, ...expense });
    return Promise.resolve({ id, occurredAt: expense.occurredAt });
  }
}

/** Derives the daily sums from the expenses a `FakeExpenseRecorder` stored, as the SQL adapter does. */
export class FakeCardPurchases implements CardPurchases {
  constructor(
    private readonly recorder: FakeExpenseRecorder,
    private readonly credits?: FakeCardCredits,
  ) {}

  dailyPurchases(scope: AccessScope, card: CreditCard, timeZone: string): Promise<DailyPurchase[]> {
    const sums = new Map<string, DailyPurchase>();
    for (const expense of this.recorder.expenses) {
      if (expense.ownerId !== scope.userId) continue;
      const currency =
        expense.accountId === card.arsAccountId
          ? 'ARS'
          : expense.accountId === card.usdAccountId
            ? 'USD'
            : null;
      if (!currency) continue;
      const day = dateInTimeZone(expense.occurredAt, timeZone);
      const period = expense.statement?.period;
      const key = `${day}|${currency}|${period ?? ''}`;
      const previous = sums.get(key);
      sums.set(key, {
        day,
        currency,
        amount: (previous?.amount ?? 0n) + expense.amount,
        ...(period === undefined ? {} : { period }),
      });
    }
    for (const credit of this.credits?.credits ?? []) {
      if (credit.kind !== 'refund' || credit.statement.cardId !== card.id) continue;
      sums.set(credit.id, {
        day: dateInTimeZone(credit.occurredAt, timeZone),
        currency: credit.accountId === card.arsAccountId ? 'ARS' : 'USD',
        amount: -credit.amount,
        period: credit.statement.period,
      });
    }
    return Promise.resolve([...sums.values()]);
  }
}

/** The expenses of a `FakeExpenseRecorder` one by one. */
export class FakeCardExpenses implements CardExpenses {
  constructor(private readonly recorder: FakeExpenseRecorder) {}

  list(scope: AccessScope, card: CreditCard, from: Date, before: Date): Promise<CardExpenseRow[]> {
    return Promise.resolve(
      this.recorder.expenses
        .filter((expense) => expense.ownerId === scope.userId)
        .filter((expense) => [card.arsAccountId, card.usdAccountId].includes(expense.accountId))
        .filter((expense) => expense.occurredAt >= from && expense.occurredAt < before)
        .map((expense) => ({
          id: expense.id,
          currency: expense.accountId === card.arsAccountId ? 'ARS' : 'USD',
          amount: expense.amount,
          occurredAt: expense.occurredAt,
          note: expense.note ?? null,
          billed: expense.statement !== undefined,
        })),
    );
  }

  entries(): Promise<never[]> {
    return Promise.reject(
      new Error('Read through the database in list-statement-expenses.test.ts'),
    );
  }

  bill(
    scope: AccessScope<'write'>,
    card: CreditCard,
    { id, currency }: { id: string; currency: 'ARS' | 'USD' },
    period: string,
  ): Promise<boolean> {
    const accountId = currency === 'ARS' ? card.arsAccountId : card.usdAccountId;
    const expense = this.recorder.expenses.find(
      (item) => item.id === id && item.ownerId === scope.userId && item.accountId === accountId,
    );
    if (expense) expense.statement = { cardId: card.id, period };
    return Promise.resolve(expense !== undefined);
  }
}

/** Stores credits in memory; one id is stored once, like the primary key. */
export class FakeCardCredits implements CardCreditRecorder {
  readonly credits: (CardCredit & { id: string; ownerId: string })[] = [];

  record(scope: AccessScope<'write'>, credit: CardCredit, id?: string): Promise<void> {
    if (id === undefined || !this.credits.some((stored) => stored.id === id)) {
      this.credits.push({ ...credit, id: id ?? randomUUID(), ownerId: scope.userId });
    }
    return Promise.resolve();
  }
}

/** Remembers the ranges it was asked for; the SQL adapter has its own tests. */
export class FakeCardContents implements CardContents {
  readonly summarized: (CardContentsRange | null)[] = [];
  readonly erased: { range: CardContentsRange | null; today: string }[] = [];

  summarize(
    _scope: AccessScope,
    _card: CreditCard,
    range: CardContentsRange | null,
  ): Promise<CardContentsSummary> {
    this.summarized.push(range);
    return Promise.resolve({
      expenses: 0,
      installmentPurchases: 0,
      payments: 0,
      adjustments: 0,
      keptGroupExpenses: 0,
    });
  }

  erase(
    _scope: AccessScope<'write'>,
    _card: CreditCard,
    range: CardContentsRange | null,
    today: string,
  ): Promise<void> {
    this.erased.push({ range, today });
    return Promise.resolve();
  }
}

export class FakeClock implements Clock {
  constructor(public current: Date) {}

  now(): Date {
    return this.current;
  }
}

interface PurchaseRow {
  ownerId: string;
  purchase: InstallmentPurchase;
  cancelled: boolean;
}

/** In-memory installments: rows are visible only to their owner and card, like the SQL scope. */
export class InMemoryInstallments implements InstallmentRepository {
  readonly purchases = new Map<string, PurchaseRow>();

  create(scope: AccessScope<'write'>, data: NewInstallmentPurchase): Promise<InstallmentPurchase> {
    const purchase: InstallmentPurchase = {
      id: data.id ?? randomUUID(),
      cardId: data.cardId,
      categoryId: data.categoryId,
      totalAmount: data.totalAmount,
      currency: data.currency,
      installmentCount: data.installments.length,
      purchasedOn: data.purchasedOn,
      note: data.note,
      createdAt: new Date('2026-10-06T12:00:00.000Z'),
      installments: data.installments.map((installment) => ({ ...installment })),
    };
    this.purchases.set(purchase.id, { ownerId: scope.userId, purchase, cancelled: false });
    return Promise.resolve(purchase);
  }

  findAnyPurchase(scope: AccessScope, purchaseId: string): Promise<InstallmentPurchase | null> {
    const row = this.purchases.get(purchaseId);
    return Promise.resolve(row && row.ownerId === scope.userId ? row.purchase : null);
  }

  private active(scope: AccessScope, cardId: string, purchaseId: string): PurchaseRow | null {
    const row = this.purchases.get(purchaseId);
    return row && row.ownerId === scope.userId && row.purchase.cardId === cardId && !row.cancelled
      ? row
      : null;
  }

  listPurchases(scope: AccessScope, cardId: string): Promise<InstallmentPurchase[]> {
    return Promise.resolve(
      [...this.purchases.values()]
        .filter((row) => row.ownerId === scope.userId && row.purchase.cardId === cardId)
        .filter((row) => !row.cancelled)
        .map((row) => row.purchase),
    );
  }

  findPurchase(
    scope: AccessScope,
    cardId: string,
    purchaseId: string,
  ): Promise<InstallmentPurchase | null> {
    return Promise.resolve(this.active(scope, cardId, purchaseId)?.purchase ?? null);
  }

  updatePurchase(
    scope: AccessScope<'write'>,
    cardId: string,
    purchaseId: string,
    change: InstallmentPurchaseChange,
  ): Promise<InstallmentPurchase | null> {
    const row = this.active(scope, cardId, purchaseId);
    if (!row) return Promise.resolve(null);
    row.purchase = {
      ...row.purchase,
      ...(change.categoryId === undefined ? {} : { categoryId: change.categoryId }),
      ...(change.note === undefined ? {} : { note: change.note }),
    };
    return Promise.resolve(row.purchase);
  }

  removeInstallments(
    scope: AccessScope<'write'>,
    cardId: string,
    purchaseId: string,
    numbers: readonly number[],
  ): Promise<boolean> {
    const row = this.active(scope, cardId, purchaseId);
    if (!row) return Promise.resolve(false);
    row.purchase = {
      ...row.purchase,
      installments: row.purchase.installments.filter((i) => !numbers.includes(i.number)),
    };
    if (row.purchase.installments.length === 0) this.purchases.delete(purchaseId);
    else row.cancelled = true;
    return Promise.resolve(true);
  }

  listRows(scope: AccessScope, cardId?: string): Promise<InstallmentRow[]> {
    return Promise.resolve(
      [...this.purchases.values()]
        .filter((row) => row.ownerId === scope.userId)
        .filter((row) => cardId === undefined || row.purchase.cardId === cardId)
        .flatMap((row) =>
          row.purchase.installments.map((installment) => ({
            cardId: row.purchase.cardId,
            purchaseId: row.purchase.id,
            number: installment.number,
            count: row.purchase.installmentCount,
            period: installment.period,
            amount: installment.amount,
            currency: row.purchase.currency,
            categoryId: row.purchase.categoryId,
            note: row.purchase.note,
            purchasedOn: row.purchase.purchasedOn,
          })),
        ),
    );
  }

  cardHasPurchases(scope: AccessScope, cardId: string): Promise<boolean> {
    return Promise.resolve(
      [...this.purchases.values()].some(
        (row) => row.ownerId === scope.userId && row.purchase.cardId === cardId,
      ),
    );
  }
}

/** Accepts any category except the ids put in `rejected`, which throw the error given. */
export class FakeCategoryGuard implements ExpenseCategoryGuard {
  readonly rejected = new Map<string, Error>();

  assertOpenExpenseCategory(_scope: AccessScope<'write'>, categoryId: string): Promise<void> {
    const error = this.rejected.get(categoryId);
    return error ? Promise.reject(error) : Promise.resolve();
  }
}

/** Allows `limit` creations, then throws the error given; counts refunds. */
export class FakeWriteLimit implements InstallmentWriteLimit {
  taken = 0;
  released = 0;
  limit = Number.POSITIVE_INFINITY;
  exhausted: Error = new Error('RATE_LIMITED');

  take(): Promise<WriteUnit> {
    if (this.taken >= this.limit) return Promise.reject(this.exhausted);
    this.taken += 1;
    return Promise.resolve({
      release: () => {
        this.released += 1;
        return Promise.resolve();
      },
    });
  }
}

export interface RecordedPayment extends PaymentToRecord {
  ownerId: string;
  id: string;
}

/** Stores transfers in memory; the movements rules (currency, archived, future) are the adapter's. */
export class FakePaymentRecorder implements StatementPaymentRecorder {
  readonly payments: RecordedPayment[] = [];
  /** When set, the next call rejects with it and stores nothing. */
  failWith: Error | null = null;

  find(scope: AccessScope<'write'>, id: string): Promise<StoredPaymentMovement | null> {
    const found = this.payments.find((item) => item.id === id && item.ownerId === scope.userId);
    if (!found) return Promise.resolve(null);
    return Promise.resolve({
      id,
      type: found.pesosDebited === undefined ? 'transfer' : 'exchange',
      sourceAccountId: found.sourceAccountId,
      destinationAccountId: found.destinationAccountId,
      amount: found.amount,
      occurredAt: found.occurredAt,
      note: found.note ?? null,
      statement: found.statement ?? null,
      exchange: exchangeOf(found),
    });
  }

  record(
    scope: AccessScope<'write'>,
    payment: PaymentToRecord,
    chosenId?: string,
  ): Promise<RecordedPaymentMovement | null> {
    if (this.failWith) return Promise.reject(this.failWith);
    if (this.payments.some((item) => item.id === chosenId)) return Promise.resolve(null);
    const id = chosenId ?? randomUUID();
    this.payments.push({ ownerId: scope.userId, id, ...payment });
    return Promise.resolve({ id, occurredAt: payment.occurredAt, exchange: exchangeOf(payment) });
  }
}

const exchangeOf = (payment: PaymentToRecord) =>
  payment.pesosDebited === undefined
    ? null
    : { pesosAmount: payment.pesosDebited, rate: 15_350_000n };

/** Sums the transfers a `FakePaymentRecorder` stored per linked account, as the SQL adapter does. */
export class FakeCardPayments implements CardPayments {
  constructor(
    private readonly recorder: FakePaymentRecorder,
    private readonly credits?: FakeCardCredits,
  ) {}

  listByCard(): Promise<[]> {
    return Promise.resolve([]);
  }

  receivedByCard(scope: AccessScope, card: CreditCard): Promise<CardReceipts> {
    const unassigned: StatementTotals = { ARS: 0n, USD: 0n };
    const byPeriod = new Map<string, StatementTotals>();
    const add = (accountId: string, amount: bigint, period: string | undefined) => {
      let totals = unassigned;
      if (period !== undefined) {
        totals = byPeriod.get(period) ?? { ARS: 0n, USD: 0n };
        byPeriod.set(period, totals);
      }
      if (accountId === card.arsAccountId) totals.ARS += amount;
      if (accountId === card.usdAccountId) totals.USD += amount;
    };
    for (const payment of this.recorder.payments) {
      if (payment.ownerId !== scope.userId) continue;
      add(payment.destinationAccountId, payment.amount, payment.statement?.period);
    }
    for (const credit of this.credits?.credits ?? []) {
      if (credit.ownerId !== scope.userId || credit.kind !== 'payment') continue;
      add(credit.accountId, credit.amount, credit.statement.period);
    }
    return Promise.resolve({ unassigned, byPeriod });
  }
}

/** In-memory fingerprints, scoped by owner and card like the SQL table. */
export class InMemoryStatementImports implements StatementImportRepository {
  readonly stored = new Set<string>();

  claim(scope: AccessScope<'write'>, cardId: string, fingerprint: string): Promise<boolean> {
    const key = `${scope.userId}|${cardId}|${fingerprint}`;
    if (this.stored.has(key)) return Promise.resolve(false);
    this.stored.add(key);
    return Promise.resolve(true);
  }

  claimed(
    scope: AccessScope,
    cardId: string,
    fingerprints: readonly string[],
  ): Promise<ReadonlySet<string>> {
    return Promise.resolve(
      new Set(fingerprints.filter((item) => this.stored.has(`${scope.userId}|${cardId}|${item}`))),
    );
  }

  release(scope: AccessScope<'write'>, cardId: string, fingerprint: string): Promise<void> {
    this.stored.delete(`${scope.userId}|${cardId}|${fingerprint}`);
    return Promise.resolve();
  }
}

/** In-memory merchant rules, keyed by owner and merchant like the SQL table. */
export class InMemoryCardCategoryRules implements CardCategoryRules {
  readonly rules = new Map<string, CardCategoryRule & { ownerId: string }>();

  list(scope: AccessScope): Promise<CardCategoryRule[]> {
    return Promise.resolve(
      [...this.rules.values()]
        .filter((rule) => rule.ownerId === scope.userId)
        .map(({ merchantKey, categoryId }) => ({ merchantKey, categoryId }))
        .sort((a, b) => a.merchantKey.localeCompare(b.merchantKey)),
    );
  }

  learn(scope: AccessScope<'write'>, rules: readonly CardCategoryRule[]): Promise<void> {
    for (const rule of rules) {
      this.rules.set(`${scope.userId}|${rule.merchantKey}`, { ownerId: scope.userId, ...rule });
    }
    return Promise.resolve();
  }
}

/** In-memory accounts for debit link validation; rows are visible only to their owner. */
export class FakeDebitAccounts implements DebitAccounts {
  readonly accounts = new Map<string, { ownerId: string } & DebitAccountInfo>();
  /** How many lookups reached the store. */
  reads = 0;

  add(ownerId: string, currency: Currency, options: { archived?: boolean } = {}): string {
    return this.addExisting(ownerId, randomUUID(), currency, options.archived ?? false);
  }

  addExisting(ownerId: string, id: string, currency: Currency, archived = false): string {
    this.accounts.set(id, { ownerId, currency, archived });
    return id;
  }

  archive(id: string): void {
    const account = this.accounts.get(id);
    if (account) account.archived = true;
  }

  find(scope: AccessScope, accountId: string): Promise<DebitAccountInfo | null> {
    this.reads += 1;
    const account = this.accounts.get(accountId);
    if (!account || account.ownerId !== scope.userId) return Promise.resolve(null);
    return Promise.resolve({ currency: account.currency, archived: account.archived });
  }
}

/** Lists the cards with a debit account of an `InMemoryCreditCards`, in the zone of `FakeTimeZones`. */
export class FakeAutomaticDebitSource implements AutomaticDebitSource {
  /** When set, `page` rejects with it. */
  failWith: Error | null = null;

  constructor(
    private readonly cards: InMemoryCreditCards,
    private readonly timeZones: FakeTimeZones,
  ) {}

  page(afterId: string | null, limit: number): Promise<AutomaticDebitEntry[]> {
    if (this.failWith) return Promise.reject(this.failWith);
    const entries = [...this.cards.cards.values()]
      .filter(({ card }) => card.debitAccounts.ARS !== null || card.debitAccounts.USD !== null)
      .filter(({ card }) => afterId === null || card.id > afterId)
      .sort((a, b) => a.card.id.localeCompare(b.card.id))
      .slice(0, limit)
      .map(({ ownerId, card }) => ({ ownerId, timeZone: this.timeZones.zone, card }));
    return Promise.resolve(entries);
  }
}

/** Lists every card of an `InMemoryCreditCards`, in the zone of `FakeTimeZones`. */
export class FakeStatementReminderSource implements StatementReminderSource {
  /** Language per owner; `es` when absent. */
  readonly languages = new Map<string, ReminderLanguage>();
  /** When set, `page` rejects with it. */
  failWith: Error | null = null;

  constructor(
    private readonly cards: InMemoryCreditCards,
    private readonly timeZones: FakeTimeZones,
  ) {}

  page(afterId: string | null, limit: number): Promise<StatementReminderEntry[]> {
    if (this.failWith) return Promise.reject(this.failWith);
    const entries = [...this.cards.cards.values()]
      .filter(({ card }) => afterId === null || card.id > afterId)
      .sort((a, b) => a.card.id.localeCompare(b.card.id))
      .slice(0, limit)
      .map(({ ownerId, card }) => ({
        ownerId,
        timeZone: this.timeZones.zone,
        language: this.languages.get(ownerId) ?? ('es' as const),
        card,
      }));
    return Promise.resolve(entries);
  }
}

/** In-memory notices keyed by (owner, statement, due date), like the unique key of the table. */
export class FakeStatementReminderPublisher implements StatementReminderPublisher {
  readonly created = new Map<string, StatementReminderInput>();
  /** Owners whose `published` read rejects. */
  readonly failingOwners = new Set<string>();
  publishCalls = 0;

  private keyOf(ownerId: string, statementId: string, dueDate: string): string {
    return `${ownerId}|${reminderKey(statementId, dueDate)}`;
  }

  published(ownerId: string, refs: readonly StatementReminderRef[]): Promise<Set<string>> {
    if (this.failingOwners.has(ownerId)) {
      return Promise.reject(new Error(`storage down for ${ownerId} Visa 4000000 es`));
    }
    const keys = refs
      .filter((ref) => this.created.has(this.keyOf(ownerId, ref.statementId, ref.dueDate)))
      .map((ref) => reminderKey(ref.statementId, ref.dueDate));
    return Promise.resolve(new Set(keys));
  }

  publishMany(inputs: readonly StatementReminderInput[]): Promise<number> {
    this.publishCalls += 1;
    let created = 0;
    for (const input of inputs) {
      const key = this.keyOf(input.ownerId, input.statementId, input.dueDate);
      if (this.created.has(key)) continue;
      this.created.set(key, input);
      created += 1;
    }
    return Promise.resolve(created);
  }
}

/** In-memory claim rows: a throw in `settle` stores nothing, like the rolled-back transaction. */
export class InMemoryAutomaticDebitLog implements AutomaticDebitLog {
  readonly rows = new Map<string, AutomaticDebitSettlement>();
  /** Card ids whose `settledKeys` read rejects. */
  readonly failingCards = new Set<string>();

  private keyOf(scope: AccessScope, key: AutomaticDebitKey): string {
    return `${scope.userId}|${key.cardId}|${key.period}|${key.currency}`;
  }

  settledKeys(scope: AccessScope<'write'>, cardId: string): Promise<ReadonlySet<string>> {
    if (this.failingCards.has(cardId)) return Promise.reject(new Error('storage down'));
    const prefix = `${scope.userId}|${cardId}|`;
    const keys = new Set<string>();
    for (const row of this.rows.keys()) {
      if (row.startsWith(prefix)) {
        const [period, currency] = row.slice(prefix.length).split('|');
        keys.add(settledKey(period ?? '', (currency ?? 'ARS') as Currency));
      }
    }
    return Promise.resolve(keys);
  }

  async withClaim(
    scope: AccessScope<'write'>,
    key: AutomaticDebitKey,
    settle: () => Promise<AutomaticDebitSettlement | null>,
  ): Promise<ClaimResult> {
    const id = this.keyOf(scope, key);
    if (this.rows.has(id)) return { claimed: false };
    const settlement = await settle();
    if (settlement) this.rows.set(id, settlement);
    return { claimed: true, settlement };
  }
}

/**
 * Stores the transfers in a `FakePaymentRecorder` (so `FakeCardPayments` sees them) keyed by the
 * movement id: recording an id again returns the stored one.
 */
export class FakeAutomaticDebitRecorder implements AutomaticDebitRecorder {
  /** Errors to raise, keyed by source account id; nothing is stored for them. */
  readonly failures = new Map<string, Error>();
  /** How many calls reached the recorder. */
  calls = 0;

  constructor(private readonly store: FakePaymentRecorder) {}

  recordOnce(
    scope: AccessScope<'write'>,
    movementId: string,
    transfer: AutomaticDebitTransfer,
  ): Promise<{ id: string }> {
    this.calls += 1;
    const failure = this.failures.get(transfer.sourceAccountId);
    if (failure) return Promise.reject(failure);
    const stored = this.store.payments.find((payment) => payment.id === movementId);
    if (!stored) this.store.payments.push({ ownerId: scope.userId, id: movementId, ...transfer });
    return Promise.resolve({ id: movementId });
  }
}

/** The collaborators of the installment use cases, with in-memory stand-ins. */
export function installmentFakes() {
  const paymentRecorder = new FakePaymentRecorder();
  const credits = new FakeCardCredits();
  return {
    paymentRecorder,
    credits,
    contents: new FakeCardContents(),
    cardPayments: new FakeCardPayments(paymentRecorder, credits),
    installments: new InMemoryInstallments(),
    categories: new FakeCategoryGuard(),
    writeLimit: new FakeWriteLimit(),
    statementImports: new InMemoryStatementImports(),
    categoryRules: new InMemoryCardCategoryRules(),
    debitAccounts: new FakeDebitAccounts(),
  };
}
