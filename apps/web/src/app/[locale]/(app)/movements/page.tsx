import { useTranslations } from 'next-intl';
import { Suspense } from 'react';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { MovementsContainer } from '@/features/movements/containers/movements-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('movements.title');

export default function MovementsPage() {
  const t = useTranslations('movements');

  return (
    <PageMain>
      <PageHeader title={t('title')} />
      {/* useSearchParams needs a Suspense boundary to keep the page prerenderable. */}
      <Suspense>
        <MovementsContainer />
      </Suspense>
    </PageMain>
  );
}
