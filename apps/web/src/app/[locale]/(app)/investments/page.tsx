import { TrendingUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { InvestmentsContainer } from '@/features/investments/containers/investments-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('investments.title');

export default function InvestmentsPage() {
  const t = useTranslations('investments');

  return (
    <PageMain>
      <PageHeader
        variant="banner"
        icon={<TrendingUp />}
        title={t('title')}
        description={t('description')}
      />
      <InvestmentsContainer />
    </PageMain>
  );
}
