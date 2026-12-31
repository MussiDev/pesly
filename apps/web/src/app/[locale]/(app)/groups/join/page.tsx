import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { JoinGroupContainer } from '@/features/groups/containers/join-group-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('groups.join.join.title');

export default function JoinGroupPage() {
  const t = useTranslations('groups.join.join');

  return (
    <PageMain width="reading">
      <PageHeader title={t('title')} />
      <JoinGroupContainer />
    </PageMain>
  );
}
