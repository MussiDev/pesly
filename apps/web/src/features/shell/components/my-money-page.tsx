'use client';

import type { AccountResponse } from '@pesly/shared';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { CreateLink } from '@/components/ui/create-link';
import { PageHeader } from '@/components/ui/page-header';
import { AccountsContainer } from '@/features/accounts/containers/accounts-container';
import { CreditCardsContainer } from '@/features/credit-cards/containers/credit-cards-container';

/**
 * "My money": the accounts where the money is and the cards it is owed on, on one page, so neither
 * hides behind "More". Each section keeps its own container and requests; the balance of a card comes
 * from the accounts already read, so the card shows once and with what is owed on it.
 */
export function MyMoneyPage() {
  const t = useTranslations('app');
  const tAccounts = useTranslations('accounts');
  const tCards = useTranslations('creditCards');

  const [balances, setBalances] = useState<ReadonlyMap<string, string>>(new Map());
  const [pendingInstallments, setPendingInstallments] = useState<ReadonlyMap<string, string>>(
    new Map(),
  );
  const readBalances = useCallback(
    (accounts: readonly AccountResponse[], installments: Readonly<Record<string, string>>) => {
      setBalances(new Map(accounts.map((account) => [account.id, account.balance])));
      setPendingInstallments(new Map(Object.entries(installments)));
    },
    [],
  );

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 p-4 md:p-8">
      <PageHeader title={t('nav.myMoney')} description={t('myMoney.description')} />
      <section aria-labelledby="my-money-accounts" className="grid gap-4">
        {/* The accounts list brings its own visible "Active accounts" title. */}
        <h2 id="my-money-accounts" className="sr-only">
          {tAccounts('title')}
        </h2>
        <AccountsContainer cardsElsewhere onAccounts={readBalances} />
      </section>
      <section aria-labelledby="my-money-cards" className="grid gap-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id="my-money-cards" className="text-heading">
            {tCards('title')}
          </h2>
          <CreateLink href="/cards/new">{tCards('new')}</CreateLink>
        </div>
        <CreditCardsContainer balances={balances} pendingInstallments={pendingInstallments} />
      </section>
    </main>
  );
}
