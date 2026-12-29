'use client';

import type { CreatableMovementType } from '@pesly/shared';
import { Wallet } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { CreateLink } from '@/components/ui/create-link';
import { EmptyState } from '@/components/ui/empty-state';

/** A movement needs an account: creating one brings the person back to the movement. */
export function NoAccountState({ type }: { type: CreatableMovementType }) {
  const t = useTranslations('movements.noAccount');
  return (
    <EmptyState
      headingAs="h1"
      icon={<Wallet aria-hidden="true" />}
      title={t('title')}
      description={t('description')}
      action={<CreateLink href={`/accounts/new?for=${type}`}>{t('action')}</CreateLink>}
    />
  );
}
