import { ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { SecurityContainer } from '@/features/security/containers/security-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('security.title');

export default function SecuritySettingsPage() {
  const t = useTranslations('security');

  return (
    <PageMain>
      <PageHeader
        variant="banner"
        icon={<ShieldCheck />}
        title={t('title')}
        description={t('subtitle')}
      />
      <SecurityContainer />
    </PageMain>
  );
}
