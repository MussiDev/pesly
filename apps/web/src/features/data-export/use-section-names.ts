'use client';

import type { DataExportSection } from '@pesly/shared';
import { useTranslations } from 'next-intl';

/** Each section by the name its screen has in the app. */
export function useSectionNames(): Record<DataExportSection, string> {
  const tNav = useTranslations('app.nav');
  const t = useTranslations('fynix');
  return {
    accounts: tNav('accounts'),
    categories: tNav('categories'),
    movements: tNav('movements'),
    creditCards: tNav('cards'),
    statements: t('statements'),
    installmentPurchases: t('installmentPurchases'),
    groupExpenses: t('groupExpenses'),
    recurringPayments: tNav('recurring'),
    budgets: tNav('budgets'),
    goals: tNav('goals'),
  };
}
