import { ChartColumn } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { ReportTabsBar } from '@/features/reports/components/report-tabs';

export default function ReportsLayout({ children }: { children: ReactNode }) {
  const t = useTranslations('reports');

  return (
    <PageMain>
      <PageHeader
        variant="banner"
        icon={<ChartColumn />}
        title={t('title')}
        description={t('description')}
      />
      <ReportTabsBar />
      {children}
    </PageMain>
  );
}
