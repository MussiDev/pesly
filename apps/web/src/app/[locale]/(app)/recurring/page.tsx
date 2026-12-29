import { useTranslations } from 'next-intl';
import { CreateLink } from '@/components/ui/create-link';
import { PageHeader } from '@/components/ui/page-header';
import { UpcomingContainer } from '@/features/recurring/containers/upcoming-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('recurring.title');

export default function RecurringPage() {
  const t = useTranslations('recurring');

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 md:p-8">
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={<CreateLink href="/recurring/new">{t('list.newPayment')}</CreateLink>}
      />
      <UpcomingContainer />
    </main>
  );
}
