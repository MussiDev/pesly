import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { NoticesContainer } from '@/features/notices/containers/notices-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('notices.title');

export default function NoticesPage() {
  const t = useTranslations('notices');

  return (
    <PageMain>
      <PageHeader title={t('title')} description={t('description')} />
      <NoticesContainer />
    </PageMain>
  );
}
