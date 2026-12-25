import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import type { Locale } from '@/i18n/routing';
import { cn } from '@/lib/utils';
import { formatWholePercent } from '../format';

export type DeltaKind = 'expense' | 'income' | 'net';

type Tone = 'favorable' | 'unfavorable' | 'noChange' | 'noComparison';

const VARIANT = {
  favorable: 'success',
  unfavorable: 'destructive',
  noChange: 'outline',
  noComparison: 'outline',
} as const;

function toneOf(change: number | null, kind: DeltaKind): Tone {
  if (change === null) return 'noComparison';
  if (change === 0) return 'noChange';
  // A rise in spending is bad news; a rise in income or in the net result is good news.
  const rising = change > 0;
  return rising === (kind !== 'expense') ? 'favorable' : 'unfavorable';
}

export function DeltaChip({
  change,
  kind,
  locale,
  onHero = false,
}: {
  change: number | null;
  kind: DeltaKind;
  locale: Locale;
  /** On the navy hero the tinted variants lack contrast: an outline in the hero's text colour. */
  onHero?: boolean;
}) {
  const t = useTranslations('dashboard.delta');
  const tone = toneOf(change, kind);
  // Said in words: "37% more" needs no sign to decode and no verdict next to it.
  const text =
    change === null || change === 0
      ? t(tone === 'noChange' ? 'noChange' : 'noComparison')
      : t(change > 0 ? 'more' : 'less', { percent: formatWholePercent(Math.abs(change), locale) });
  return (
    <Badge
      variant={onHero ? 'outline' : VARIANT[tone]}
      className={cn(
        'max-w-full min-w-0 whitespace-normal break-words',
        onHero && 'border-hero-foreground/40 bg-hero-foreground/10 text-hero-foreground',
      )}
    >
      {text}
    </Badge>
  );
}
