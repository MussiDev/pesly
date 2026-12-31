import { UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { ProfileContainer } from '@/features/profile/containers/profile-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('profile.title');

export default function ProfileSettingsPage() {
  const t = useTranslations('profile');

  return (
    <PageMain>
      <PageHeader
        variant="banner"
        icon={<UserRound />}
        title={t('title')}
        description={t('subtitle')}
      />
      <ProfileContainer />
    </PageMain>
  );
}
