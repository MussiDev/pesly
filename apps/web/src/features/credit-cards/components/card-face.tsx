import type { CreditCardResponse } from '@pesly/shared';
import { Wifi } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { BrandMark } from '@/components/ui/brand-mark';

/** The drawing of the card. Decorative: the row beside it says the same as text. */
export function CardFace({ card }: { card: CreditCardResponse }) {
  const app = useTranslations('app');
  const t = useTranslations('creditCards.plastic');
  return (
    <span
      aria-hidden="true"
      className="grid aspect-[1.78] w-full max-w-80 content-between justify-self-center rounded-card bg-plastic p-5 text-plastic-foreground"
    >
      <span className="flex items-center justify-between">
        <span className="flex items-center gap-2">
          <BrandMark />
          {app('brand')}
        </span>
        <Wifi className="size-5 rotate-90" />
      </span>
      {card.lastFour ? (
        <span className="text-body tracking-widest tabular-nums">
          {t('masked', { digits: card.lastFour })}
        </span>
      ) : null}
      <span className="flex min-w-0 items-end justify-between gap-3">
        <span className="truncate text-body">{card.name}</span>
        {card.network && card.network !== 'other' ? (
          <span className="shrink-0 text-heading">{t(`networks.${card.network}`)}</span>
        ) : null}
      </span>
    </span>
  );
}
