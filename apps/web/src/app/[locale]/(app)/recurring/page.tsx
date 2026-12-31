import { Repeat } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { CreateLink } from '@/components/ui/create-link';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { UpcomingContainer } from '@/features/recurring/containers/upcoming-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('recurring.title');

export default function RecurringPage() {
  const t = useTranslations('recurring');

  return (
    <PageMain>
      <PageHeader
        variant="banner"
        icon={<Repeat />}
        title={t('title')}
        description={t('description')}
        actions={<CreateLink href="/recurring/new">{t('list.newPayment')}</CreateLink>}
      />
      <UpcomingContainer />
    </PageMain>
  );
}
