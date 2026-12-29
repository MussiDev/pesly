import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui/page-header';
import { AccountsContainer } from '@/features/accounts/containers/accounts-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('accounts.title');

export default function AccountsPage() {
  const t = useTranslations('accounts');

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 md:p-8">
      <PageHeader title={t('title')} />
      <AccountsContainer />
    </main>
  );
}
