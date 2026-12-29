'use client';

import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Button } from '@/components/ui/button';
import { listRowVariants } from '@/components/ui/list-row';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { ADD_OPTIONS, type AddOptionKey } from '../add-options';
import type { AddTargets } from '../use-add-targets';

const ROW = cn(
  listRowVariants({ interactive: true }),
  'min-h-16 px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring',
);

export interface AddSheetProps {
  open: boolean;
  onClose: () => void;
  /** The cards and groups already known; none while unknown, which keeps the list links. */
  targets?: AddTargets;
}

/**
 * "What happened?": the add action's choices in plain words, as a sheet from the bottom on a phone
 * and a centred dialog from the desk breakpoint. A native modal dialog, so focus stays inside it and
 * Escape closes it. A choice with one card or group behind it opens its form; with several, they are
 * listed here to pick from.
 */
export function AddSheet({ open, onClose, targets = {} }: AddSheetProps) {
  const t = useTranslations('app.addSheet');
  const dialog = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState<AddOptionKey | null>(null);
  // Closing forgets the step, so the sheet always opens on its first question.
  if (!open && chosen !== null) setChosen(null);
  const choices = chosen === null ? undefined : targets[chosen];
  const picking = choices !== undefined && choices.length > 1 ? chosen : null;
  const firstChoice = useRef<HTMLAnchorElement>(null);
  const options = useRef(new Map<AddOptionKey, HTMLAnchorElement>());
  const returnTo = useRef<AddOptionKey | null>(null);

  // Each step replaces the list, so focus follows: to the first choice, then back to what opened it.
  useEffect(() => {
    if (picking !== null) firstChoice.current?.focus();
    else if (returnTo.current !== null) options.current.get(returnTo.current)?.focus();
    returnTo.current = picking;
  }, [picking]);

  /** Lists the choices instead of following the link; a new tab still gets the full list. */
  function pickHere(event: MouseEvent, key: AddOptionKey) {
    const several = (targets[key]?.length ?? 0) > 1;
    if (!several || event.ctrlKey || event.metaKey || event.shiftKey) {
      onClose();
      return;
    }
    event.preventDefault();
    setChosen(key);
  }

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
          {picking === null ? null : (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('back')}
              onClick={() => {
                setChosen(null);
              }}
            >
              <ChevronLeft aria-hidden />
            </Button>
          )}
          <h2 id="add-sheet-title" className="flex-1 text-heading font-bold">
            {picking === null ? t('title') : t(picking === 'card' ? 'pickCard' : 'pickGroup')}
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
        {picking === null ? (
          <ul key="options" className="grid gap-1 pb-4">
            {ADD_OPTIONS.map((option) => {
              const Icon = option.icon;
              const only = targets[option.key]?.length === 1 ? targets[option.key]?.[0] : undefined;
              return (
                <li key={option.key}>
                  <Link
                    ref={(node) => {
                      if (node) options.current.set(option.key, node);
                    }}
                    href={only?.href ?? option.href}
                    onClick={(event) => {
                      pickHere(event, option.key);
                    }}
                    className={ROW}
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
        ) : (
          <ul key="choices" className="grid max-h-96 short:max-h-40 gap-1 overflow-y-auto pb-4">
            {choices?.map((target, index) => (
              <li key={target.id}>
                <Link
                  ref={index === 0 ? firstChoice : undefined}
                  href={target.href}
                  onClick={onClose}
                  className={cn(ROW, 'focus-visible:ring-inset')}
                >
                  <span className="min-w-0 flex-1 text-body font-semibold break-words">
                    {target.name}
                  </span>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  );
}
