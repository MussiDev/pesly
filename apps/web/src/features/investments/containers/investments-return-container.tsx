'use client';

import { useLocale } from 'next-intl';
import { useCallback } from 'react';
import { Remote } from '@/components/ui/remote';
import type { Locale } from '@/i18n/routing';
import { useApiClient } from '@/lib/api-client-provider';
import { InvestmentsReturn } from '../components/investments-return';

/** Reads the 30-day return once its panel is in view; the page never waits for it. */
export function InvestmentsReturnContainer() {
  const api = useApiClient();
  // The routing config only allows these two locales, so the cast cannot lie.
  const language = useLocale() as Locale;
  const load = useCallback(async () => {
    const result = await api.getInvestmentsReturn();
    return result.ok ? result.data : null;
  }, [api]);
  return (
    <Remote load={load}>
      {(response) => <InvestmentsReturn response={response} language={language} />}
    </Remote>
  );
}
