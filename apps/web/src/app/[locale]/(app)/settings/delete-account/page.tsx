import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { DeleteUserContainer } from '@/features/profile/containers/delete-user-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('deleteUser.title');

export default function DeleteAccountPage() {
  const t = useTranslations('deleteUser');

  return (
    <PageMain width="reading">
      <PageHeader title={t('title')} description={t('subtitle')} />
      <DeleteUserContainer />
    </PageMain>
  );
}
