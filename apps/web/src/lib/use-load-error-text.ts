'use client';

import { useTranslations } from 'next-intl';
import type { ErrorMessageKey } from '@/features/auth/form-errors';

/**
 * The body under a "could not load" title: what to do. A known failure says so itself; the generic
 * one would only repeat that something failed.
 */
export function useLoadErrorText() {
  const tErrors = useTranslations('errors');
  const tUi = useTranslations('ui.error');
  return (key: ErrorMessageKey) => (key === 'unexpected' ? tUi('advice') : tErrors(key));
}
