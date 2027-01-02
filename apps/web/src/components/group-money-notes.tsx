'use client';

import { GROUP_RULE_START } from '@pesly/shared';
import { useFormatter, useTranslations } from 'next-intl';
import type { GroupAmounts } from '@/lib/group-amounts';

/** The day the group payments started to count, as text. */
export function useGroupRuleStart(): string {
  const format = useFormatter();
  return format.dateTime(new Date(`${GROUP_RULE_START}T00:00:00Z`), {
    dateStyle: 'long',
    timeZone: 'UTC',
  });
}

/**
 * Why what the groups paid back and what counts as income are not the same number, in one sentence
 * each. Draws nothing when there is nothing to explain.
 */
export function GroupMoneyNotes({
  amounts,
  money,
  className,
}: {
  /** One per currency, or one in the display currency. */
  amounts: readonly { currency: 'ARS' | 'USD'; amounts: GroupAmounts }[];
  money: (amount: bigint, currency: 'ARS' | 'USD') => string;
  className?: string;
}) {
  const t = useTranslations('groupMoney');
  const date = useGroupRuleStart();
  const textOf = (field: keyof GroupAmounts): string =>
    amounts
      .filter((entry) => entry.amounts[field] !== 0n)
      .map((entry) => money(entry.amounts[field], entry.currency))
      .join(' + ');
  const received = textOf('received');
  const returned = textOf('returned');
  const withoutAccount = textOf('withoutAccount');
  if (received === '' && returned === '') return null;
  return (
    <div role="note" className={className}>
      {received === '' ? null : <p>{t('receivedNote', { amount: received })}</p>}
      {returned === '' ? null : <p>{t('returnedNote', { amount: returned, date })}</p>}
      {withoutAccount === '' ? null : <p>{t('withoutAccountNote', { amount: withoutAccount })}</p>}
    </div>
  );
}
