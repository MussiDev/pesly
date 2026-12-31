import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { ClaimSeatContainer } from '@/features/groups/containers/claim-seat-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('groups.join.claim.title');

export default function ClaimSeatPage() {
  const t = useTranslations('groups.join.claim');

  return (
    <PageMain width="reading">
      <PageHeader title={t('title')} />
      <ClaimSeatContainer />
    </PageMain>
  );
}
