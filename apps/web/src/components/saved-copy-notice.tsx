'use client';

import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { formatDateTime } from '@/lib/format-amount';

/** Says that the figures below come from this device, and when they were last true. */
export function SavedCopyNotice({ savedAt }: { savedAt: string }) {
  const t = useTranslations('app');
  const language = useLocale() === 'en' ? 'en' : 'es';
  const timeZone = useTimeZone() ?? 'UTC';
  return (
    <p role="status" className="rounded-card bg-card px-4 py-3 text-small text-muted-foreground">
      {t('savedCopy', { date: formatDateTime(savedAt, timeZone, language) })}
    </p>
  );
}
