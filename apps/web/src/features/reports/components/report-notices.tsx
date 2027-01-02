import { Info } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Alert, AlertDescription } from '@/components/ui/alert';

export interface ReportNoticesProps {
  unconvertedShares: number;
  unconvertedInstallments: number;
  unconvertedRefunds: number;
  /** Group payments and debts of others, which only the income report has. */
  unconvertedGroups?: number;
  /** An account or tag filter is active. */
  filtered: boolean;
}

/** What the figures leave out: unconverted items, and installments and shares under a filter. */
export function ReportNotices({
  unconvertedShares,
  unconvertedInstallments,
  unconvertedRefunds,
  unconvertedGroups = 0,
  filtered,
}: ReportNoticesProps) {
  const t = useTranslations('reports.notices');
  const tGroups = useTranslations('groupMoney');
  const tReports = useTranslations('reports');
  const showCounts = unconvertedShares > 0 || unconvertedInstallments > 0;
  if (!showCounts && unconvertedRefunds === 0 && unconvertedGroups === 0 && !filtered) return null;
  return (
    <div className="grid gap-2">
      {showCounts ? (
        <Alert role="status" variant="info">
          <Info aria-hidden />
          <AlertDescription>
            {t('unconverted', { shares: unconvertedShares, installments: unconvertedInstallments })}
          </AlertDescription>
        </Alert>
      ) : null}
      {unconvertedRefunds > 0 ? (
        <Alert role="status" variant="info">
          <Info aria-hidden />
          <AlertDescription>
            {tReports('unconvertedRefunds', { count: unconvertedRefunds })}
          </AlertDescription>
        </Alert>
      ) : null}
      {unconvertedGroups > 0 ? (
        <Alert role="status" variant="info">
          <Info aria-hidden />
          <AlertDescription>
            {tGroups('unconverted', { count: unconvertedGroups })}
          </AlertDescription>
        </Alert>
      ) : null}
      {filtered ? (
        <Alert role="status" variant="info">
          <Info aria-hidden />
          <AlertDescription>{t('filtered')}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
