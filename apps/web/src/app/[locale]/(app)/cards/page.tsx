import { useTranslations } from 'next-intl';
import { CreateLink } from '@/components/ui/create-link';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { CreditCardsContainer } from '@/features/credit-cards/containers/credit-cards-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('creditCards.title');

export default function CreditCardsPage() {
  const t = useTranslations('creditCards');

  return (
    <PageMain>
      <PageHeader
        title={t('title')}
        actions={<CreateLink href="/cards/new">{t('new')}</CreateLink>}
      />
      <CreditCardsContainer />
    </PageMain>
  );
}
