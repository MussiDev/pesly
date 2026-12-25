'use client';

import { Target } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { CreateLink } from '@/components/ui/create-link';
import { EmptyState } from '@/components/ui/empty-state';

/** Shown when the user has no goals; it offers to create the first one. */
export function GoalsEmptyState() {
  const t = useTranslations('goals.list.empty');
  return (
    <EmptyState
      icon={<Target aria-hidden="true" />}
      title={t('title')}
      description={t('description')}
      action={<CreateLink href="/goals/new">{t('action')}</CreateLink>}
    />
  );
}
