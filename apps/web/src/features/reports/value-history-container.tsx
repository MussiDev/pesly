'use client';

import { useLocale } from 'next-intl';
import { useCallback } from 'react';
import { Remote } from '@/components/ui/remote';
import type { Locale } from '@/i18n/routing';
import { useApiClient } from '@/lib/api-client-provider';
import { ValueHistory, type HistoryPart } from './components/value-history';

/** Reads the month-end values once its panel is in view; the page never waits for them. */
export function ValueHistoryContainer({
  part,
  title,
  description,
}: {
  part: HistoryPart;
  title: string;
  description: string;
}) {
  const api = useApiClient();
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const load = useCallback(async () => {
    const result = await api.getNetWorthSeries();
    return result.ok ? result.data : null;
  }, [api]);
  return (
    <Remote load={load}>
      {(response) => (
        <ValueHistory
          response={response}
          part={part}
          title={title}
          description={description}
          locale={locale}
        />
      )}
    </Remote>
  );
}
