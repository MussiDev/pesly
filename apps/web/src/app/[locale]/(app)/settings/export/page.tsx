import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui/page-header';
import { DataExportSettingsContainer } from '@/features/data-export/containers/data-export-settings-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('dataExport.title');

export default function DataExportSettingsPage() {
  const t = useTranslations('dataExport');

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 p-4 md:p-8">
      <PageHeader title={t('title')} description={t('subtitle')} />
      <DataExportSettingsContainer />
    </main>
  );
}
