import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { AccountsContainer } from '@/features/accounts/containers/accounts-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('accounts.title');

export default function AccountsPage() {
  const t = useTranslations('accounts');

  return (
    <PageMain>
      <PageHeader title={t('title')} />
      <AccountsContainer />
    </PageMain>
  );
}
