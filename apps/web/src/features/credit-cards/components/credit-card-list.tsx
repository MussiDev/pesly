'use client';

import type { CreditCardResponse } from '@pesly/shared';
import { ChevronRight, CreditCard } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { CreateLink } from '@/components/ui/create-link';
import { EmptyState } from '@/components/ui/empty-state';
import { ListRow } from '@/components/ui/list-row';
import { MinorAmount } from '@/features/accounts/components/accounts-headline';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

interface CreditCardListProps {
  cards: readonly CreditCardResponse[];
  /** The balance of each card account, by account id, when the screen already has them. */
  balances?: ReadonlyMap<string, string> | undefined;
}

/** A card account below zero owes something, in either currency. */
function owes(card: CreditCardResponse, balances: ReadonlyMap<string, string> | undefined) {
  return [card.arsAccountId, card.usdAccountId].some(
    (accountId) => balances?.get(accountId)?.startsWith('-') === true,
  );
}

/** The cards with their default days and what is owed on them; each row opens the card page. */
export function CreditCardList({ cards, balances }: CreditCardListProps) {
  const t = useTranslations('creditCards');
  const locale = useLocale() === 'en' ? 'en' : 'es';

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
      <ul className="divide-y divide-border/70 rounded-card bg-card px-4">
        {cards.map((card) => (
          <li key={card.id} aria-label={card.name}>
            <Link href={`/cards/${card.id}`} className="block rounded-md focus-visible:outline-2">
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
                      {(
                        [
                          ['ARS', card.arsAccountId],
                          ['USD', card.usdAccountId],
                        ] as const
                      ).map(([currency, accountId]) => {
                        const balance = balances?.get(accountId);
                        // A card nobody used in dollars has nothing to say about them.
                        if (balance === undefined || (currency === 'USD' && balance === '0')) {
                          return null;
                        }
                        return (
                          <MinorAmount
                            key={currency}
                            value={balance}
                            currency={currency}
                            locale={locale}
                          />
                        );
                      })}
                    </span>
                    <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                  </span>
                }
              />
            </Link>
            {owes(card, balances) ? (
              <Link
                href={`/cards/${card.id}/payments/new`}
                aria-label={t('list.payStatementFor', { name: card.name })}
                className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'mb-3 w-full')}
              >
                {t('list.payStatement')}
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
