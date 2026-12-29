import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui/page-header';
import { SecuritySettingsContainer } from '@/features/two-factor/containers/security-settings-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('security.title');

export default function SecuritySettingsPage() {
  const t = useTranslations('security');

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 p-4 md:p-8">
      <PageHeader title={t('title')} description={t('subtitle')} />
      <SecuritySettingsContainer />
    </main>
  );
}
