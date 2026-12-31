'use client';

import { cardDebt, type CreditCardResponse, type NextStatementDue } from '@pesly/shared';
import { CalendarDays, ChevronRight, CreditCard } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { CreateLink } from '@/components/ui/create-link';
import { EmptyState } from '@/components/ui/empty-state';
import { Link } from '@/i18n/navigation';
import { parseMinor } from '@/features/accounts/totals';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { cn } from '@/lib/utils';
import { formatShortDate } from '../format-dates';
import { CardFace } from './card-face';

interface CreditCardListProps {
  cards: readonly CreditCardResponse[];
  /** The balance of each card account, by account id, when the screen already has them. */
  balances?: ReadonlyMap<string, string> | undefined;
  /** The installments of each card account, which its balance does not hold. */
  pendingInstallments?: ReadonlyMap<string, string> | undefined;
  /** The statement to pay next of each card, by card id. */
  nextDue?: ReadonlyMap<string, NextStatementDue> | undefined;
}

interface CurrencyDebt {
  currency: 'ARS' | 'USD';
  debt: bigint;
}

/** What the card owes per currency; a card nobody used in dollars has nothing to say about them. */
function debtsOf(
  card: CreditCardResponse,
  balances: CreditCardListProps['balances'],
  pendingInstallments: CreditCardListProps['pendingInstallments'],
): CurrencyDebt[] {
  return (
    [
      ['ARS', card.arsAccountId],
      ['USD', card.usdAccountId],
    ] as const
  ).flatMap(([currency, accountId]) => {
    const balance = parseMinor(balances?.get(accountId));
    if (balance === undefined) return [];
    const debt = cardDebt(parseMinor(pendingInstallments?.get(accountId)) ?? 0n, balance);
    return currency === 'USD' && debt === 0n ? [] : [{ currency, debt }];
  });
}

/** What a card owes in a currency, positive when it is a debt. */
export { debtsOf as cardDebtsOf };

/** The cards with their default days and what is owed on them; each row opens the card page. */
export function CreditCardList({
  cards,
  balances,
  pendingInstallments,
  nextDue,
}: CreditCardListProps) {
  const t = useTranslations('creditCards');
  const locale = useLocale() === 'en' ? 'en' : 'es';
  const formatMoney = useMoneyFormatter();

  if (cards.length === 0) {
    return (
      <EmptyState
        icon={<CreditCard aria-hidden="true" />}
        title={t('list.emptyTitle')}
        description={t('list.emptyDescription')}
        action={<CreateLink href="/cards/new">{t('new')}</CreateLink>}
      />
    );
  }

  return (
    <section className="grid gap-3" aria-label={t('list.label')}>
      <ul className="grid gap-4">
        {cards.map((card) => {
          const debts = debtsOf(card, balances, pendingInstallments);
          const next = nextDue?.get(card.id);
          return (
            <li
              key={card.id}
              className="grid min-w-0 gap-3 lg:grid-cols-[20rem_minmax(0,1fr)]"
              aria-label={card.name}
            >
              <Link
                href={`/cards/${card.id}`}
                aria-hidden="true"
                tabIndex={-1}
                className="grid rounded-card"
              >
                <CardFace card={card} />
              </Link>
              <div className="grid min-w-0 content-between gap-3 rounded-card bg-card p-4 md:p-5">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="grid min-w-0 gap-0.5">
                    <Link
                      href={`/cards/${card.id}`}
                      className="text-heading wrap-anywhere outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {card.name}
                    </Link>
                    <p className="text-small text-muted-foreground">
                      {t('list.days', { closing: card.closingDay, due: card.dueDay })}
                    </p>
                  </div>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                </div>
                {debts.length === 0 && next === undefined ? null : (
                  <dl className="grid gap-3 sm:grid-cols-2 sm:gap-0 sm:divide-x sm:divide-border">
                    {debts.length === 0 ? null : (
                      <div className="grid content-start gap-0.5 sm:pr-5">
                        <dt className="text-small text-muted-foreground">
                          {t(
                            debts.some(({ debt }) => debt > 0n)
                              ? 'list.totalDebt'
                              : 'list.inCredit',
                          )}
                        </dt>
                        {debts.map(({ currency, debt }, index) => (
                          <dd
                            key={currency}
                            className={cn(
                              'wrap-anywhere tabular-nums',
                              index === 0 ? 'text-title' : 'text-small',
                            )}
                          >
                            {formatMoney(debt < 0n ? -debt : debt, currency, locale)}
                          </dd>
                        ))}
                      </div>
                    )}
                    {next === undefined ? null : (
                      <div className="grid content-start gap-0.5 sm:pl-5">
                        <dt className="flex items-center gap-2 text-small text-muted-foreground">
                          <CalendarDays aria-hidden className="size-4" />
                          {t('list.next')}
                        </dt>
                        <dd className="text-heading wrap-anywhere tabular-nums">
                          {(['ARS', 'USD'] as const)
                            .filter((currency) => next[currency] !== 0n)
                            .map((currency) => formatMoney(next[currency], currency, locale))
                            .join(' + ')}
                        </dd>
                        <dd className="text-small text-muted-foreground">
                          {t('list.due', { date: formatShortDate(next.dueDate, locale) })}
                        </dd>
                      </div>
                    )}
                  </dl>
                )}
                {debts.some(({ debt }) => debt > 0n) ? (
                  <Link
                    href={`/cards/${card.id}/payments/new`}
                    aria-label={t('list.payStatementFor', { name: card.name })}
                    className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'w-full')}
                  >
                    {t('list.payStatement')}
                  </Link>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
