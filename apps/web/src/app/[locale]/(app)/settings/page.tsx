import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { GeneralSettingsContainer } from '@/features/settings/containers/general-settings-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('settings.title');

export default function GeneralSettingsPage() {
  const t = useTranslations('settings');

  return (
    <PageMain>
      <PageHeader title={t('title')} description={t('description')} />
      <GeneralSettingsContainer />
    </PageMain>
  );
}
