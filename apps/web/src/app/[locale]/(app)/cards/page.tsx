import { useTranslations } from 'next-intl';
import { CreateLink } from '@/components/ui/create-link';
import { PageHeader } from '@/components/ui/page-header';
import { CreditCardsContainer } from '@/features/credit-cards/containers/credit-cards-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('creditCards.title');

export default function CreditCardsPage() {
  const t = useTranslations('creditCards');

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 md:p-8">
      <PageHeader
        title={t('title')}
        actions={<CreateLink href="/cards/new">{t('new')}</CreateLink>}
      />
      <CreditCardsContainer />
    </main>
  );
}
