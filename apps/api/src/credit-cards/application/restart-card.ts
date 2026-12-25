import { datesOfPeriod, localDayBounds } from '@pesly/shared';
import { notFoundUnlessAllowed, type AccessScope } from '../../shared/access';
import type { CreditCard } from '../domain/credit-card';
import { zoneAndToday, type CreditCardDependencies } from './dependencies';
import type { CardContentsRange, CardContentsSummary } from './ports/card-contents';

type RestartDependencies = Pick<
  CreditCardDependencies,
  'cards' | 'timeZones' | 'clock' | 'contents'
>;

/**
 * Empties a card to load it again, from the statement of `from` on or whole: the card, its days and
 * its accounts stay, and nothing of an earlier statement changes.
 */
export class RestartCard {
  constructor(private readonly deps: RestartDependencies) {}

  /** What `execute` would delete. */
  async preview(scope: AccessScope, cardId: string, from?: string): Promise<CardContentsSummary> {
    const card = notFoundUnlessAllowed(await this.deps.cards.findById(scope, cardId));
    const { timeZone } = await zoneAndToday(this.deps, scope.userId);
    return this.deps.contents.summarize(scope, card, await this.range(scope, card, timeZone, from));
  }

  async execute(scope: AccessScope<'write'>, cardId: string, from?: string): Promise<void> {
    const card = notFoundUnlessAllowed(await this.deps.cards.findById(scope, cardId));
    const { timeZone, today } = await zoneAndToday(this.deps, scope.userId);
    const range = await this.range(scope, card, timeZone, from);
    await this.deps.contents.erase(scope, card, range, today);
  }

  /** `null` is the whole card: no statement comes before `from`, so there is nothing to keep. */
  private async range(
    scope: AccessScope,
    card: CreditCard,
    timeZone: string,
    from: string | undefined,
  ): Promise<CardContentsRange | null> {
    if (from === undefined) return null;
    const statements = await this.deps.cards.listStatements(scope, card.id);
    const previous = statements.filter((statement) => statement.period < from).at(-1);
    if (previous === undefined) return null;
    const dayAfter = (date: string): Date => localDayBounds(date, date, timeZone).before;
    return {
      period: from,
      purchasesFrom: dayAfter(previous.closingDate),
      paymentsFrom: dayAfter(datesOfPeriod(from, statements, card).closingDate),
    };
  }
}
