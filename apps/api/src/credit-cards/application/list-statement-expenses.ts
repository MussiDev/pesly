import { dateInTimeZone, localDayBounds } from '@pesly/shared';
import { notFoundUnlessAllowed, ResourceNotFound, type AccessScope } from '../../shared/access';
import { statementOfPurchase } from '../domain/statement-assignment';
import type { CreditCardDependencies } from './dependencies';
import type { CardStatementEntry } from './ports/card-purchases';

export interface StatementExpenseView extends Omit<CardStatementEntry, 'occurredAt' | 'period'> {
  /** The day of the movement in the user's time zone, `YYYY-MM-DD`. */
  day: string;
}

export class ListStatementExpenses {
  constructor(
    private readonly deps: Pick<CreditCardDependencies, 'cards' | 'timeZones' | 'cardExpenses'>,
  ) {}

  /**
   * The purchases in one payment and the refunds of a statement, newest first, placed by the rule
   * that adds up its total: with the installments the statement lists, they are the whole total.
   * A missing or foreign card or statement is `ResourceNotFound`.
   */
  async execute(
    scope: AccessScope,
    cardId: string,
    statementId: string,
  ): Promise<StatementExpenseView[]> {
    const card = notFoundUnlessAllowed(await this.deps.cards.findById(scope, cardId));
    const statements = await this.deps.cards.listStatements(scope, card.id);
    const index = statements.findIndex((statement) => statement.id === statementId);
    const statement = statements[index];
    if (statement === undefined) throw new ResourceNotFound();

    const timeZone = await this.deps.timeZones.timeZoneOf(scope.userId);
    const previous = statements[index - 1];
    const endOf = (day: string) => localDayBounds(day, day, timeZone).before;
    const entries = await this.deps.cardExpenses.entries(scope, card, {
      period: statement.period,
      // Everything older than the first statement belongs to it.
      from: previous === undefined ? null : endOf(previous.closingDate),
      before: endOf(statement.closingDate),
    });
    return entries.flatMap(({ occurredAt, period, ...entry }) => {
      const day = dateInTimeZone(occurredAt, timeZone);
      const placed = statementOfPurchase(
        { day, ...(period === undefined ? {} : { period }) },
        statements,
      );
      return placed?.id === statement.id ? [{ ...entry, day }] : [];
    });
  }
}
