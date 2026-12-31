import { Download } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { DataExportSettingsContainer } from '@/features/data-export/containers/data-export-settings-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('dataExport.title');

export default function DataExportSettingsPage() {
  const t = useTranslations('dataExport');

  return (
    <PageMain>
      <PageHeader
        variant="banner"
        icon={<Download />}
        title={t('title')}
        description={t('subtitle')}
      />
      <DataExportSettingsContainer />
    </PageMain>
  );
}
