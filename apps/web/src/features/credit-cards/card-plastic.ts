import {
  cardLastFourSchema,
  cardNetworkSchema,
  movementAmountSchema,
  parseAmountInput,
  type CreditCardResponse,
  type UpdateCreditCardRequest,
} from '@pesly/shared';
import { formatAmount } from '@/lib/format-amount';
import type { Locale } from '@/i18n/routing';

/** What the person writes down from the card, as typed; every one can stay empty. */
export interface CardPlasticValues {
  lastFour: string;
  network: string;
  creditLimit: string;
}

export const NO_PLASTIC: CardPlasticValues = { lastFour: '', network: '', creditLimit: '' };

export type CardPlasticMessage =
  'creditCards.errors.lastFourInvalid' | 'creditCards.errors.creditLimitInvalid';

export type CardPlasticErrors = Partial<Record<keyof CardPlasticValues, CardPlasticMessage>>;

type CardPlasticBody = Required<
  Pick<UpdateCreditCardRequest, 'lastFour' | 'network' | 'creditLimit'>
>;

/** The saved values the way the fields show them. */
export function plasticValuesOf(card: CreditCardResponse, locale: Locale): CardPlasticValues {
  return {
    lastFour: card.lastFour ?? '',
    network: card.network ?? '',
    creditLimit: card.creditLimit ? formatAmount(BigInt(card.creditLimit), locale) : '',
  };
}

/** The three values to send, `null` for an empty one, or why they cannot be sent. */
export function buildPlastic(
  values: CardPlasticValues,
  locale: Locale,
): { body: CardPlasticBody; errors?: undefined } | { body?: undefined; errors: CardPlasticErrors } {
  const errors: CardPlasticErrors = {};
  const digits = values.lastFour.trim();
  const lastFour = digits === '' ? null : cardLastFourSchema.safeParse(digits);
  if (lastFour?.success === false) errors.lastFour = 'creditCards.errors.lastFourInvalid';

  const network = values.network === '' ? null : cardNetworkSchema.safeParse(values.network);

  let creditLimit: string | null = null;
  if (values.creditLimit.trim() !== '') {
    const typed = parseAmountInput(values.creditLimit, locale);
    const parsed = typed === null ? null : movementAmountSchema.safeParse(typed.toString());
    if (parsed?.success) creditLimit = parsed.data;
    else errors.creditLimit = 'creditCards.errors.creditLimitInvalid';
  }
  if (Object.keys(errors).length > 0) return { errors };
  return {
    body: {
      lastFour: lastFour?.data ?? null,
      network: network?.success ? network.data : null,
      creditLimit,
    },
  };
}

/** How much of the limit is taken: whole percent, rounded down, never below zero. */
export function limitUse(limit: bigint, debt: bigint): { available: bigint; percent: number } {
  const used = debt < 0n ? 0n : debt;
  return {
    available: limit - used,
    percent: Number.parseInt(((used * 100n) / limit).toString(), 10),
  };
}
