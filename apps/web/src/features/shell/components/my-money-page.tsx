import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui/page-header';
import { AccountsContainer } from '@/features/accounts/containers/accounts-container';
import { CreditCardsContainer } from '@/features/credit-cards/containers/credit-cards-container';

/**
 * "My money": the accounts where the money is and the cards it is owed on, on one page, so neither
 * hides behind "More". Each section keeps its own container and requests.
 */
export function MyMoneyPage() {
  const t = useTranslations('app');
  const tAccounts = useTranslations('accounts');
  const tCards = useTranslations('creditCards');

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 p-4 md:p-8">
      <PageHeader title={t('nav.myMoney')} description={t('myMoney.description')} />
      <section aria-labelledby="my-money-accounts" className="grid gap-4">
        {/* The accounts list brings its own visible "Active accounts" title. */}
        <h2 id="my-money-accounts" className="sr-only">
          {tAccounts('title')}
        </h2>
        <AccountsContainer />
      </section>
      <section aria-labelledby="my-money-cards" className="grid gap-4">
        <h2 id="my-money-cards" className="text-heading font-bold">
          {tCards('title')}
        </h2>
        <CreditCardsContainer />
      </section>
    </main>
  );
}
