'use client';

import { CircleCheck, Pencil, Undo2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { FormAlert } from '@/features/auth/components/form-alert';
import type { ErrorMessageKey } from '@/features/auth/form-errors';
import { Link } from '@/i18n/navigation';

export interface MovementSavedProps {
  /** What was saved, already formatted: the amount first, then the category and the account. */
  details: readonly string[];
  /** The stored rate (already formatted); absent when it says nothing about this movement. */
  rate: string | undefined;
  /** `true` for the implied rate of an exchange, `false` for the frozen rate of an expense or income. */
  implied?: boolean;
  /** The movement was kept on this device and still has to be sent: no rate was stored yet. */
  pending?: boolean;
  editHref: string;
  /** The list, on the month of the movement. */
  listHref: string;
  /** An undo is in flight. */
  undoing: boolean;
  undoError: ErrorMessageKey | undefined;
  onUndo: () => void;
}

/**
 * Shown above a fresh entry form after a save: what was saved, so a slip is seen at once, with the
 * ways to correct it. The form stays right below, ready for the next movement.
 */
export function MovementSaved({
  details,
  rate,
  implied = false,
  pending = false,
  editHref,
  listHref,
  undoing,
  undoError,
  onUndo,
}: MovementSavedProps) {
  const t = useTranslations('movements.saved');

  return (
    <Alert variant="success" role="status">
      <CircleCheck aria-hidden />
      <AlertDescription>
        <p className="font-medium text-foreground">{t(pending ? 'titleOffline' : 'title')}</p>
        <p className="text-foreground">{details.join(' · ')}</p>
        {pending ? <p>{t('pendingBody')}</p> : null}
        {rate === undefined || pending ? null : (
          <p>{t(implied ? 'impliedRate' : 'rate', { rate })}</p>
        )}
        <FormAlert error={undoError} />
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button type="button" size="sm" variant="outline" disabled={undoing} onClick={onUndo}>
            <Undo2 aria-hidden />
            {t('undo')}
          </Button>
          <Link href={editHref} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
            <Pencil aria-hidden />
            {t('edit')}
          </Link>
          <Link href={listHref} className={buttonVariants({ size: 'sm', variant: 'link' })}>
            {t('back')}
          </Link>
        </div>
      </AlertDescription>
    </Alert>
  );
}
