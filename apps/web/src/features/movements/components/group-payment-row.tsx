'use client';

import type { ListedGroupPayment } from '@pesly/shared';
import { ChevronRight, HandCoins } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Amount } from '@/components/ui/amount';
import { Avatar } from '@/components/ui/avatar';
import { LedgerRow } from '@/components/ui/ledger-row';
import { useGroupRuleStart } from '@/components/group-money-notes';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { dayKey, formatTime } from './movement-row';

/** A payment of a group with the name of its account already resolved. */
export interface GroupPaymentItem {
  payment: ListedGroupPayment;
  accountName: string | undefined;
}

interface GroupPaymentRowProps extends GroupPaymentItem {
  timeZone: string;
}

/**
 * Money a group member paid the person, among the movements as the income it is for the account:
 * read only, and the whole row opens the payments of the group while the person is in it.
 */
export function GroupPaymentRow({ payment, accountName, timeZone }: GroupPaymentRowProps) {
  const t = useTranslations('movements.list');
  const tTypes = useTranslations('movements.types');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const formatMoney = useMoneyFormatter();
  const ruleStart = useGroupRuleStart();
  // The part of an older debt: it never counted as spending, so it is not income either.
  const returned = BigInt(payment.returned ?? '0');
  const row = (
    <>
      <LedgerRow
        leading={<Avatar fallback={<HandCoins />} />}
        title={
          payment.payerName === null
            ? t('groupPaymentUnknown')
            : t('groupPaymentTitle', { payer: payment.payerName })
        }
        wrapTitle
        cells={[
          t('inGroup', { name: payment.groupName }),
          accountName ?? t('unknownAccount'),
          <time key="time" dateTime={payment.occurredAt}>
            {formatTime(payment.occurredAt, locale, timeZone)}
          </time>,
        ]}
        trailing={
          <span className="flex items-center gap-1">
            <Amount
              value={BigInt(payment.amount)}
              currency={payment.currency}
              locale={locale}
              kind="income"
              directionLabel={tTypes('income')}
              className="text-small font-medium"
            />
            {payment.groupId === null ? null : (
              <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
            )}
          </span>
        }
      />
      {returned === 0n ? null : (
        <p className="-mt-1 pb-2.5 pl-14 text-caption text-muted-foreground">
          {returned === BigInt(payment.amount)
            ? t('groupPaymentReturned', { date: ruleStart })
            : t('groupPaymentPartReturned', {
                amount: formatMoney(returned, payment.currency, locale),
                date: ruleStart,
              })}
        </p>
      )}
    </>
  );

  return (
    <li className="grid text-card-foreground">
      {payment.groupId === null ? (
        row
      ) : (
        <Link
          href={`/groups/${payment.groupId}/settlements?month=${dayKey(payment.occurredAt, timeZone).slice(0, 7)}`}
          className="rounded-xl transition-colors outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
        >
          {row}
        </Link>
      )}
    </li>
  );
}
