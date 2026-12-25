'use client';

import { PiggyBank } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { CreateLink } from '@/components/ui/create-link';
import { EmptyState } from '@/components/ui/empty-state';

/** Shown when the month has no budgets; it offers to create one (FR-05). */
export function BudgetsEmptyState() {
  const t = useTranslations('budgets.list.empty');
  return (
    <EmptyState
      icon={<PiggyBank aria-hidden="true" />}
      title={t('title')}
      description={t('description')}
      action={<CreateLink href="/budgets/new">{t('action')}</CreateLink>}
    />
  );
}
