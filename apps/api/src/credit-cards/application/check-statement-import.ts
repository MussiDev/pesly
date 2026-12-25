import { addDays, dateInTimeZone, localDayBounds, type CheckedStatementLine } from '@pesly/shared';
import { notFoundUnlessAllowed, type AccessScope } from '../../shared/access';
import {
  DUPLICATE_WINDOW_DAYS,
  findDuplicate,
  isSamePurchase,
  periodOfClosing,
  type ExpenseCandidate,
} from '../domain/statement-import';
import type { CreditCardDependencies } from './dependencies';
import { fingerprintLines } from './fingerprint-statement-lines';
import { identityOf, type StatementImportLineInput } from './import-card-statement';

export class CheckStatementImport {
  constructor(
    private readonly deps: Pick<
      CreditCardDependencies,
      'cards' | 'timeZones' | 'cardExpenses' | 'installments' | 'statementImports'
    >,
  ) {}

  /**
   * What importing the lines of a file would find on the card, one answer per line: already
   * imported (it will be skipped), maybe something typed by hand (the person decides) or new.
   * Stores nothing. A missing or foreign card is `ResourceNotFound`.
   */
  async execute(
    scope: AccessScope,
    cardId: string,
    input: { closingDate: string; lines: readonly StatementImportLineInput[] },
  ): Promise<CheckedStatementLine[]> {
    const card = notFoundUnlessAllowed(await this.deps.cards.findById(scope, cardId));
    const timeZone = await this.deps.timeZones.timeZoneOf(scope.userId);
    const statements = await this.deps.cards.listStatements(scope, cardId);
    const period = periodOfClosing(input.closingDate, statements, card);
    const fingerprints = fingerprintLines(input.lines.map(identityOf));
    const claimed = await this.deps.statementImports.claimed(scope, cardId, fingerprints);

    const days = input.lines.map((line) => line.date).sort();
    const bounds = localDayBounds(
      addDays(days[0] ?? input.closingDate, -DUPLICATE_WINDOW_DAYS),
      addDays(days.at(-1) ?? input.closingDate, DUPLICATE_WINDOW_DAYS),
      timeZone,
    );
    const [stored, purchases] = await Promise.all([
      this.deps.cardExpenses.list(scope, card, bounds.from, bounds.before),
      this.deps.installments.listPurchases(scope, cardId),
    ]);
    // An expense a file already billed is explained by its own line, never by another one.
    const expenses: ExpenseCandidate[] = stored
      .filter((expense) => !expense.billed)
      .map((expense) => ({ ...expense, day: dateInTimeZone(expense.occurredAt, timeZone) }));

    const take = (items: { id: string }[], id: string): void => {
      const index = items.findIndex((item) => item.id === id);
      if (index !== -1) items.splice(index, 1);
    };
    const imported = input.lines.map((line, index) => {
      if (claimed.has(fingerprints[index] ?? '')) return true;
      const same = purchases.find((purchase) => isSamePurchase(purchase, line, period));
      if (same) take(purchases, same.id);
      return same !== undefined;
    });
    return input.lines.map((line, index): CheckedStatementLine => {
      if (imported[index]) return { state: 'imported', match: null };
      const match = line.kind === 'refund' ? null : findDuplicate(line, expenses, purchases);
      if (match === null) return { state: 'new', match: null };
      take(expenses, match.id);
      take(purchases, match.id);
      return { state: 'possible_duplicate', match };
    });
  }
}
