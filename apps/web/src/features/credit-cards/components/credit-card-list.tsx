'use client';

import { cardDebt, type CreditCardResponse, type NextStatementDue } from '@pesly/shared';
import { ChevronRight, CreditCard, Wifi } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { CreateLink } from '@/components/ui/create-link';
import { EmptyState } from '@/components/ui/empty-state';
import { ListRow } from '@/components/ui/list-row';
import { Link } from '@/i18n/navigation';
import { parseMinor } from '@/features/accounts/totals';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { cn } from '@/lib/utils';
import { formatShortDate } from '../format-dates';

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

/** The cards with their default days and what is owed on them; each row opens the card page. */
export function CreditCardList({
  cards,
  balances,
  pendingInstallments,
  nextDue,
}: CreditCardListProps) {
  const app = useTranslations('app');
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
              className="grid min-w-0 gap-3 rounded-card bg-card p-4 lg:grid-cols-[18rem_1fr]"
              aria-label={card.name}
            >
              <Link
                href={`/cards/${card.id}`}
                className="rounded-md focus-visible:outline-2 lg:contents"
              >
                <span
                  aria-hidden
                  className="grid aspect-[1.78] w-full max-w-80 content-between justify-self-center rounded-card bg-plastic p-5 text-plastic-foreground lg:row-span-3"
                >
                  <span className="flex items-center justify-between">
                    {app('brand')}
                    <Wifi className="size-5 rotate-90" />
                  </span>
                  <CreditCard className="size-8" />
                  <span className="truncate text-heading">{card.name}</span>
                </span>
                <ListRow
                  interactive
                  leading={
                    <span
                      aria-hidden="true"
                      className="flex size-10 items-center justify-center rounded-pill bg-accent text-accent-foreground"
                    >
                      <CreditCard className="size-5" />
                    </span>
                  }
                  title={card.name}
                  wrapDescription
                  description={t('list.days', { closing: card.closingDay, due: card.dueDay })}
                  trailing={
                    <span className="flex items-center gap-2">
                      <span className="grid justify-items-end text-small font-bold">
                        {debts.map(({ currency, debt }) => (
                          <span key={currency} className="grid justify-items-end">
                            <span className="text-caption font-normal text-muted-foreground">
                              {t(debt < 0n ? 'list.inCredit' : 'list.totalDebt')}
                            </span>
                            <span className="tabular-nums">
                              {formatMoney(debt < 0n ? -debt : debt, currency, locale)}
                            </span>
                          </span>
                        ))}
                      </span>
                      <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                    </span>
                  }
                />
              </Link>
              {next === undefined ? null : (
                <p className="pb-2 text-small text-muted-foreground">
                  {t('list.nextStatement', {
                    amount: (['ARS', 'USD'] as const)
                      .filter((currency) => next[currency] !== 0n)
                      .map((currency) => formatMoney(next[currency], currency, locale))
                      .join(' + '),
                    date: formatShortDate(next.dueDate, locale),
                  })}
                </p>
              )}
              {debts.some(({ debt }) => debt > 0n) ? (
                <Link
                  href={`/cards/${card.id}/payments/new`}
                  aria-label={t('list.payStatementFor', { name: card.name })}
                  className={cn(
                    buttonVariants({ variant: 'secondary', size: 'sm' }),
                    'mb-3 w-full',
                  )}
                >
                  {t('list.payStatement')}
                </Link>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
