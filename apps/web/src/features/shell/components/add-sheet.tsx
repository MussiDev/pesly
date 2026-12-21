'use client';

import { ChevronRight, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { listRowVariants } from '@/components/ui/list-row';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { ADD_OPTIONS } from '../add-options';

export interface AddSheetProps {
  open: boolean;
  onClose: () => void;
}

/**
 * "What happened?": the add action's choices in plain words, as a sheet from the bottom on a phone
 * and a centred dialog from the desk breakpoint. A native modal dialog, so focus stays inside it and
 * Escape closes it.
 */
export function AddSheet({ open, onClose }: AddSheetProps) {
  const t = useTranslations('app.addSheet');
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="add-sheet-title"
      data-slot="add-sheet"
      onClose={onClose}
      onClick={(event) => {
        // A tap on the backdrop lands on the dialog itself, not on its content.
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-x-0 top-auto bottom-0 m-0 w-full max-w-none rounded-t-3xl bg-card p-0 text-foreground backdrop:bg-foreground/40 desk:inset-0 desk:m-auto desk:max-w-md desk:rounded-3xl"
    >
      <div className="grid gap-2 px-4 pt-3 pb-safe">
        <span aria-hidden className="mx-auto h-1.5 w-10 rounded-pill bg-muted desk:hidden" />
        <div className="flex items-center justify-between gap-2 pt-1">
          <h2 id="add-sheet-title" className="text-heading font-bold">
            {t('title')}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('close')}
            onClick={onClose}
          >
            <X aria-hidden />
          </Button>
        </div>
        <ul className="grid gap-1 pb-4">
          {ADD_OPTIONS.map((option) => {
            const Icon = option.icon;
            return (
              <li key={option.key}>
                <Link
                  href={option.href}
                  onClick={onClose}
                  className={cn(
                    listRowVariants({ interactive: true }),
                    'min-h-16 px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  )}
                >
                  <span
                    aria-hidden
                    className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-foreground"
                  >
                    <Icon className="size-5.5" />
                  </span>
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="text-body font-semibold">
                      {t(`options.${option.key}.title`)}
                    </span>
                    <span className="text-caption text-muted-foreground">
                      {t(`options.${option.key}.hint`)}
                    </span>
                  </span>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </dialog>
  );
}
