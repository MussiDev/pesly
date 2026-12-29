'use client';

import { formatMoney } from '@pesly/shared';
import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import type { Locale } from '@/i18n/routing';
import { figureStyle } from '@/lib/figure-em';
import { cn } from '@/lib/utils';
import { HIDDEN_AMOUNT, useAmountsHidden } from '@/lib/hidden-amounts';

type AmountKind = 'income' | 'expense' | 'neutral';

const SIGN = { income: '+', expense: '−' } as const;

const KIND_CLASS = { income: 'text-income', expense: 'text-expense', neutral: '' } as const;

interface AmountProps extends Omit<ComponentProps<'span'>, 'children'> {
  /** Minor units, never a float. */
  value: bigint;
  currency: string;
  locale: Locale;
  kind?: AmountKind;
  /** Already translated direction ("Income", "Expense"), read instead of the visual sign. */
  directionLabel?: string;
  /** Renders the cents lighter than the integer part, for large headline figures. */
  softDecimals?: boolean;
  /** Lets the currency code move to the next line in a narrow place; the number never splits. */
  wrap?: boolean;
  /** For headline figures: one line that shrinks to fit the surrounding `@container`. */
  fit?: boolean;
}

/**
 * Income and expense carry a sign as well as a colour, so the meaning never rests on colour alone.
 * For those two kinds the value is shown as a magnitude behind the sign; a neutral amount keeps
 * its own sign, and zero never gets a sign. The glyph is hidden from screen readers, which hear
 * `directionLabel` instead. On one line by default; with `wrap` the currency code may move to the
 * next line, but the number and the code never split.
 */
export function Amount({
  value,
  currency,
  locale,
  kind = 'neutral',
  directionLabel,
  softDecimals = false,
  wrap = false,
  fit = false,
  className,
  style,
  ...props
}: AmountProps) {
  const hidden = useAmountsHidden();
  // Hidden, neither the sign nor the colour may tell what the figure is about.
  const effectiveKind: AmountKind = value === 0n || hidden ? 'neutral' : kind;
  const signed = effectiveKind !== 'neutral';
  const text = formatMoney(signed && value < 0n ? -value : value, currency, locale);
  return (
    <span
      data-slot="amount"
      data-kind={effectiveKind}
      className={cn(
        wrap ? 'tabular-nums' : 'whitespace-nowrap tabular-nums',
        fit && 'fit-figure',
        KIND_CLASS[effectiveKind],
        className,
      )}
      style={fit ? { ...figureStyle(hidden ? HIDDEN_AMOUNT : text), ...style } : style}
      {...props}
    >
      {signed ? <span aria-hidden="true">{SIGN[effectiveKind]}</span> : null}
      {signed && directionLabel ? <span className="sr-only">{directionLabel}</span> : null}
      {hidden ? <HiddenAmount /> : softDecimals ? <SoftDecimals text={text} /> : text}
    </span>
  );
}

/** The dots are silent: a screen reader hears that the amount is hidden. */
function HiddenAmount() {
  const t = useTranslations('ui');
  return (
    <>
      <span aria-hidden="true">{HIDDEN_AMOUNT}</span>
      <span className="sr-only">{t('hiddenAmount')}</span>
    </>
  );
}

/**
 * Raises the cents next to the integer part, smaller; the decimal separator stays for screen readers
 * and for copying. No decimals, no split.
 */
export function SoftDecimals({ text }: { text: string }) {
  const match = /^(.*\d)([.,])(\d{2})$/.exec(text);
  if (!match) return <>{text}</>;
  return (
    <>
      {match[1]}
      <span className="sr-only">{match[2]}</span>
      <span className="ml-0.5 align-super text-[0.5em] tracking-normal">{match[3]}</span>
    </>
  );
}
