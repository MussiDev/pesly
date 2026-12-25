import { AppError, zonedLocalToInstant } from '@pesly/shared';
import { notFoundUnlessAllowed, type AccessScope } from '../../shared/access';
import { settledMovementId, unpaidRemainder } from '../domain/automatic-debit';
import type { StatementView } from '../domain/credit-card';
import { zoneAndToday, type CreditCardDependencies } from './dependencies';
import { buildStatementViews } from './statement-views';

export class SettleStatement {
  constructor(
    private readonly deps: Pick<
      CreditCardDependencies,
      'cards' | 'timeZones' | 'clock' | 'purchases' | 'installments' | 'cardPayments' | 'credits'
    >,
  ) {}

  /**
   * Marks a closed statement as paid when no account of the app paid it (it was paid before Pesly,
   * or from an account that is not here): what is left of it is credited to the card, so its debt
   * goes and no account loses money. Repeating it changes nothing. A missing or foreign statement:
   * `ResourceNotFound`.
   */
  async execute(
    scope: AccessScope<'write'>,
    cardId: string,
    statementId: string,
    note?: string,
  ): Promise<StatementView> {
    const card = notFoundUnlessAllowed(await this.deps.cards.findById(scope, cardId));
    const { timeZone, today } = await zoneAndToday(this.deps, scope.userId);
    const statements = await this.deps.cards.listStatements(scope, cardId);
    const read = async (): Promise<StatementView> => {
      const views = await buildStatementViews(this.deps, scope, card, statements, timeZone, today);
      return notFoundUnlessAllowed(views.find((view) => view.id === statementId));
    };
    const view = await read();
    if (view.payments === null) {
      throw new AppError('VALIDATION_FAILED', 'an open statement cannot be marked as paid');
    }
    const now = this.deps.clock.now();
    const due = zonedLocalToInstant(`${view.dueDate}T12:00`, timeZone) ?? now;
    for (const currency of ['ARS', 'USD'] as const) {
      const total = view.totals[currency];
      const { paid } = view.payments[currency];
      const amount = unpaidRemainder(total, paid);
      if (amount === 0n) continue;
      await this.deps.credits.record(
        scope,
        {
          accountId: currency === 'ARS' ? card.arsAccountId : card.usdAccountId,
          amount,
          occurredAt: due < now ? due : now,
          ...(note === undefined ? {} : { note }),
          statement: { cardId: card.id, period: view.period },
          kind: 'payment',
        },
        settledMovementId(card.id, view.period, currency, { total, paid }),
      );
    }
    return read();
  }
}
