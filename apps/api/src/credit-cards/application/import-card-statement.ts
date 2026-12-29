import {
  lineNeedsCategory,
  merchantKey,
  nextPeriod,
  previousPeriod,
  statementDatesFor,
  zonedLocalToInstant,
  type AccountCurrency,
  type CardCategoryRule,
} from '@pesly/shared';
import { notFoundUnlessAllowed, ResourceNotFound, type AccessScope } from '../../shared/access';
import type { CreditCard, Statement, StatementDraft } from '../domain/credit-card';
import {
  firstPeriodOfInstallment,
  isSamePurchase,
  noteFromDescription,
  periodOfClosing,
} from '../domain/statement-import';
import type { InstallmentPurchase } from '../domain/installment';
import type { CreateInstallmentPurchase } from './create-installment-purchase';
import { zoneAndToday, type CreditCardDependencies } from './dependencies';
import { ensureStatements } from './ensure-statements';
import { fingerprintLines } from './fingerprint-statement-lines';
import { RecordCardExpense } from './record-card-expense';

export interface StatementImportLineInput {
  /** Calendar day of the purchase, `YYYY-MM-DD`. */
  date: string;
  description: string;
  voucher: string | null;
  currency: AccountCurrency;
  kind: 'purchase' | 'fee' | 'refund';
  /** Minor units of this statement's installment (or of the whole purchase); a refund's too. */
  amount: bigint;
  installmentNumber: number | null;
  installmentCount: number | null;
  /** This line's own category (FEAT-016); the import's category when absent. */
  categoryId?: string;
  /** The expense or purchase of the card this line already is. */
  matchId?: string;
}

export interface StatementImportInput {
  /** Closing date of the imported statement. */
  closingDate: string;
  dueDate?: string;
  /** The category of the lines that carry none; the schema requires it when such a line exists. */
  categoryId?: string;
  lines: readonly StatementImportLineInput[];
}

export interface StatementImportResult {
  created: number;
  skipped: number;
  createdExpenses: number;
  createdInstallmentPurchases: number;
  createdRefunds: number;
  linked: number;
}

/** The most cycles an import may add around the stored statements. */
const MAX_ADDED_STATEMENTS = 36;

/**
 * Imports the lines of a parsed card statement, each with its own category or the import's one.
 *
 * - A missing or foreign card is `ResourceNotFound` and every category used is checked, both
 *   before anything is stored.
 * - The statement takes the dates of the file, and every line lands on it whatever its day is: a
 *   bank bills some purchases a cycle late (`periodOfClosing` tells which cycle the file is).
 * - A line the person recognised as something already on the card (`matchId`) moves it to this
 *   statement and creates nothing. A refund lowers the statement total.
 * - Each line that carries its own category teaches the merchant rule of its description
 *   (FEAT-016), once every line was created or skipped.
 * - The whole request spends ONE unit of the creation limit, not one per line (up to 300 lines).
 *   The unit is refunded when nothing was created.
 * - Lines are idempotent through their fingerprints: a line whose fingerprint exists is skipped,
 *   so importing the same file twice creates nothing the second time.
 * - An installment line of a purchase already on the card (the next month's statement repeats it
 *   as "cuota N+1 de M") is skipped too: each stored purchase absorbs at most one such line.
 * - Atomicity: each line is created on its own (an expense is a movement, an installment purchase
 *   has its own transaction), so a failure half way leaves the earlier lines created. The
 *   fingerprint is claimed before the line is created and given back when creating it fails, so
 *   retrying the same file only creates what is missing.
 */
export class ImportCardStatement {
  private readonly recordExpense: RecordCardExpense;

  constructor(
    private readonly deps: Pick<
      CreditCardDependencies,
      | 'cards'
      | 'timeZones'
      | 'clock'
      | 'expenses'
      | 'cardExpenses'
      | 'credits'
      | 'categories'
      | 'writeLimit'
      | 'statementImports'
      | 'categoryRules'
      | 'installments'
    >,
    private readonly createPurchase: CreateInstallmentPurchase,
  ) {
    // Expenses go through the same use case as `POST /credit-cards/:id/expenses`, on the recorder
    // path that does not spend a limit unit per line.
    const unmetered = (
      ...args: Parameters<typeof deps.expenses.recordUnmetered>
    ): ReturnType<typeof deps.expenses.recordUnmetered> => deps.expenses.recordUnmetered(...args);
    this.recordExpense = new RecordCardExpense({
      cards: deps.cards,
      timeZones: deps.timeZones,
      clock: deps.clock,
      expenses: {
        record: unmetered,
        recordUnmetered: unmetered,
        find: (...args) => deps.expenses.find(...args),
      },
    });
  }

  async execute(
    scope: AccessScope<'write'>,
    cardId: string,
    input: StatementImportInput,
  ): Promise<StatementImportResult> {
    const card = notFoundUnlessAllowed(await this.deps.cards.findById(scope, cardId));
    const categoryOf = (line: StatementImportLineInput): string => {
      const categoryId = line.categoryId ?? input.categoryId;
      // The request schema refuses a line with no category and no import category.
      if (categoryId === undefined) throw new RangeError('A statement line has no category');
      return categoryId;
    };
    for (const categoryId of new Set(input.lines.filter(lineNeedsCategory).map(categoryOf))) {
      await this.deps.categories.assertOpenExpenseCategory(scope, categoryId);
    }

    const unit = await this.deps.writeLimit.take(scope);
    const result: StatementImportResult = {
      created: 0,
      skipped: 0,
      createdExpenses: 0,
      createdInstallmentPurchases: 0,
      createdRefunds: 0,
      linked: 0,
    };
    try {
      const { timeZone, today } = await zoneAndToday(this.deps, scope.userId);
      const period = await this.ensureImportedStatement(scope, card, input, today);

      const fingerprints = fingerprintLines(input.lines.map(identityOf));
      // Read before the loop, so purchases this file creates never absorb its own later lines.
      const known: InstallmentPurchase[] = await this.deps.installments.listPurchases(
        scope,
        card.id,
      );
      for (const [index, line] of input.lines.entries()) {
        const fingerprint = fingerprints[index];
        if (fingerprint === undefined) continue;
        if (!(await this.deps.statementImports.claim(scope, card.id, fingerprint, period))) {
          result.skipped += 1;
          continue;
        }
        const existing =
          line.matchId === undefined
            ? known.findIndex((purchase) => isSamePurchase(purchase, line, period))
            : -1;
        if (existing !== -1) {
          known.splice(existing, 1);
          result.skipped += 1;
          continue;
        }
        try {
          const note = noteFromDescription(line.description);
          const occurredAt = occurredAtOf(line.date, today, timeZone, this.deps.clock.now());
          if (line.matchId !== undefined) {
            await this.placeMatch(scope, card, line, line.matchId, known, period);
            result.linked += 1;
            continue;
          }
          if (line.kind === 'refund') {
            await this.deps.credits.record(scope, {
              accountId: line.currency === 'ARS' ? card.arsAccountId : card.usdAccountId,
              amount: line.amount,
              occurredAt,
              ...(note === undefined ? {} : { note }),
              statement: { cardId: card.id, period },
              kind: 'refund',
            });
            result.createdRefunds += 1;
          } else if (line.installmentCount !== null && line.installmentNumber !== null) {
            await this.createPurchase.createUnmetered(scope, card.id, {
              categoryId: categoryOf(line),
              currency: line.currency,
              amount: line.amount * BigInt(line.installmentCount),
              installments: line.installmentCount,
              purchasedOn: line.date,
              firstPeriod: firstPeriodOfInstallment(period, line.installmentNumber),
              ...(note === undefined ? {} : { note }),
            });
            result.createdInstallmentPurchases += 1;
          } else {
            await this.recordExpense.execute(scope, card.id, {
              currency: line.currency,
              categoryId: categoryOf(line),
              amount: line.amount,
              occurredAt,
              period,
              rate: { source: 'automatic' },
              ...(note === undefined ? {} : { note }),
            });
            result.createdExpenses += 1;
          }
          result.created += 1;
        } catch (error) {
          await this.deps.statementImports.release(scope, card.id, fingerprint);
          throw error;
        }
      }
      await this.deps.categoryRules.learn(scope, rulesOf(input.lines));
      return result;
    } catch (error) {
      // Lines already created keep their unit: only an import that created nothing is refunded.
      if (result.created + result.linked === 0) await unit.release();
      throw error;
    }
  }

  /** The person said the line is already on the card: nothing is created, it is only placed. */
  private async placeMatch(
    scope: AccessScope<'write'>,
    card: CreditCard,
    line: StatementImportLineInput,
    matchId: string,
    known: InstallmentPurchase[],
    period: string,
  ): Promise<void> {
    if (line.installmentCount !== null) {
      // The installments of a purchase already name their statements.
      const index = known.findIndex((purchase) => purchase.id === matchId);
      if (index === -1) throw new ResourceNotFound();
      known.splice(index, 1);
      return;
    }
    const expense = { id: matchId, currency: line.currency };
    if (!(await this.deps.cardExpenses.bill(scope, card, expense, period))) {
      throw new ResourceNotFound();
    }
  }

  /**
   * Makes sure the statement of the file exists with the dates of the file, and returns its period.
   * The cycles between it and the stored ones are created with the card's default days. Dates that
   * would break the order of the statements are left as they were: the lines name their statement,
   * so its total does not depend on them.
   */
  private async ensureImportedStatement(
    scope: AccessScope<'write'>,
    card: CreditCard,
    input: StatementImportInput,
    today: string,
  ): Promise<string> {
    const statements = await ensureStatements(this.deps.cards, scope, card, today);
    const period = periodOfClosing(input.closingDate, statements, card);
    const first = statements[0];
    const last = statements.at(-1);
    if (first === undefined || last === undefined) return period;

    const dates =
      input.dueDate === undefined
        ? undefined
        : { closingDate: input.closingDate, dueDate: input.dueDate };
    const stored = statements.findIndex((statement) => statement.period === period);
    if (stored !== -1) {
      if (dates !== undefined) await this.takeDates(scope, card, statements, stored, dates);
      return period;
    }

    const drafts: StatementDraft[] = [];
    const [from, to] =
      period < first.period
        ? [period, previousPeriod(first.period)]
        : [nextPeriod(last.period), period];
    for (let next = from; next <= to; next = nextPeriod(next)) {
      if (drafts.length >= MAX_ADDED_STATEMENTS) return period;
      drafts.push({
        period: next,
        ...(next === period && dates !== undefined
          ? dates
          : statementDatesFor(next, card.closingDay, card.dueDay)),
      });
    }
    await this.deps.cards.insertStatements(scope, card.id, drafts);
    return period;
  }

  private async takeDates(
    scope: AccessScope<'write'>,
    card: CreditCard,
    statements: readonly Statement[],
    index: number,
    dates: { closingDate: string; dueDate: string },
  ): Promise<void> {
    const statement = statements[index];
    if (statement === undefined) return;
    if (statement.closingDate === dates.closingDate && statement.dueDate === dates.dueDate) return;
    const previous = statements[index - 1]?.closingDate;
    const next = statements[index + 1]?.closingDate;
    if (previous !== undefined && dates.closingDate <= previous) return;
    if (next !== undefined && dates.closingDate >= next) return;
    await this.deps.cards.updateStatement(scope, card.id, statement.id, dates);
  }
}

/** A refund is told from a purchase of the same amount by its sign, as in the file. */
export function identityOf<T extends { kind: string; amount: bigint }>(line: T): T {
  return line.kind === 'refund' ? { ...line, amount: -line.amount } : line;
}

/** One rule per merchant of the lines with their own category; the last line of a merchant wins. */
function rulesOf(lines: readonly StatementImportLineInput[]): CardCategoryRule[] {
  const rules = new Map<string, string>();
  for (const line of lines) {
    const key = merchantKey(line.description);
    if (key !== null && line.categoryId !== undefined) rules.set(key, line.categoryId);
  }
  return [...rules].map(([key, categoryId]) => ({ merchantKey: key, categoryId }));
}

/** Midday of the line's day in the user's zone, or now for today so it is never in the future. */
function occurredAtOf(date: string, today: string, timeZone: string, now: Date): Date {
  if (date === today) return now;
  return zonedLocalToInstant(`${date}T12:00`, timeZone) ?? new Date(`${date}T12:00:00Z`);
}
