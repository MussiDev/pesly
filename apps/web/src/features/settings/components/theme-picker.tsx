'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { useTheme } from '@/components/theme-provider';
import { THEME_CHOICES, type ThemeChoice } from '@/lib/theme';
import { cn } from '@/lib/utils';

/** The bars of the miniature, tallest last: a drawing, not data. */
const BARS = ['h-3', 'h-5', 'h-4', 'h-7', 'h-9'] as const;

/** The app in miniature, painted with the theme it stands for whatever the current one is. */
function Miniature({ choice }: { choice: ThemeChoice }) {
  const half = (dark: boolean) => (
    <span className={cn('flex min-w-0 flex-1 gap-2 bg-background p-3', dark ? 'dark' : 'light')}>
      <span className="grid w-1/4 content-start gap-1.5 rounded-md bg-surface p-1.5">
        <span className="size-3 rounded-sm bg-brand" />
        <span className="h-1.5 rounded-pill bg-border" />
        <span className="h-1.5 rounded-pill bg-border" />
        <span className="h-1.5 rounded-pill bg-border" />
      </span>
      <span className="grid min-w-0 flex-1 content-start gap-2">
        <span className="h-5 rounded-md bg-hero" />
        <span className="flex h-14 items-end gap-1 rounded-md bg-card p-2">
          {BARS.map((height) => (
            <span key={height} className={cn('flex-1 rounded-xs bg-chart-1', height)} />
          ))}
        </span>
      </span>
    </span>
  );
  return (
    <span aria-hidden="true" className="flex overflow-hidden rounded-xl border">
      {choice === 'dark' ? null : half(false)}
      {choice === 'light' ? null : half(true)}
    </span>
  );
}

/** Light, dark or the system's own, each shown as it looks. The choice applies at once. */
export function ThemePicker() {
  const t = useTranslations();
  const { choice, setTheme } = useTheme();
  const name = useId();
  return (
    <div role="radiogroup" aria-label={t('theme.label')} className="grid gap-3 md:grid-cols-3">
      {THEME_CHOICES.map((option) => (
        <label
          key={option}
          className={cn(
            'grid cursor-pointer content-start gap-3 rounded-card border p-3 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring motion-reduce:transition-none',
            choice === option ? 'border-ring bg-accent/40' : 'hover:bg-surface',
          )}
        >
          <Miniature choice={option} />
          <span className="flex items-start gap-3">
            <input
              type="radio"
              name={name}
              value={option}
              checked={choice === option}
              aria-describedby={`${name}-${option}`}
              onChange={() => {
                setTheme(option);
              }}
              className="mt-0.5 size-4.5 shrink-0 accent-primary"
            />
            <span className="grid gap-0.5">
              <span className="text-small font-medium">{t(`theme.${option}`)}</span>
              <span id={`${name}-${option}`} className="text-caption text-muted-foreground">
                {t(`settings.themeHints.${option}`)}
              </span>
            </span>
          </span>
        </label>
      ))}
    </div>
  );
}
