import { useLocale, useTranslations } from 'next-intl';
import type { AccountCurrency } from '@pesly/shared';
import { Button } from '@/components/ui/button';
import { MemberAvatarStack } from '../components/member-avatar';
import type { PaymentRow } from '../settlements/balance-view';
import { PaymentText } from './payment-text';
import { useMoneyFormatter } from '@/lib/hidden-amounts';

interface SuggestedPaymentsProps {
  currency: AccountCurrency;
  payments: PaymentRow[];
  /** The caller's member id: a payment of theirs reads "you pay", not their own name. */
  selfMemberId?: string | undefined;
  onRecord: (payment: PaymentRow) => void;
  /** False when the caller already titles the list, e.g. one list per currency under one heading. */
  showTitle?: boolean;
  /** An accessible name for a Record button; absent, the button keeps its visible text as its name. */
  recordLabel?: (payment: PaymentRow) => string;
}

/** Which wording a payment takes, by the side the caller is on. */
export function paymentKey(
  payment: Pick<PaymentRow, 'fromMemberId' | 'toMemberId'>,
  selfMemberId: string | undefined,
): 'payment' | 'paymentByYou' | 'paymentToYou' {
  if (selfMemberId === undefined) return 'payment';
  if (payment.fromMemberId === selfMemberId) return 'paymentByYou';
  return payment.toMemberId === selfMemberId ? 'paymentToYou' : 'payment';
}

/** The payments that would settle the currency, each with a button that opens the form on it. */
export function SuggestedPayments({
  currency,
  payments,
  selfMemberId,
  onRecord,
  showTitle = true,
  recordLabel,
}: SuggestedPaymentsProps) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('groups.balances');
  const tDetail = useTranslations('groups.detail');
  const language = useLocale() === 'en' ? 'en' : 'es';

  if (payments.length === 0) return null;

  return (
    <div className="grid grid-cols-1 gap-2">
      {showTitle ? <h3 className="text-base font-semibold">{t('suggestedTitle')}</h3> : null}
      <ul className="divide-y divide-border/70">
        {payments.map((payment) => {
          const payer = payment.fromName ?? tDetail('unnamed');
          const payee = payment.toName ?? tDetail('unnamed');
          const amount = formatMoney(payment.amount, currency, language);
          // Of a payment of one's own, only the other person needs a face.
          const people = [
            { id: payment.fromMemberId, name: payer },
            { id: payment.toMemberId, name: payee },
          ].filter((person) => person.id !== selfMemberId);
          return (
            <li
              key={`${payment.fromMemberId}-${payment.toMemberId}`}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3"
            >
              <span className="flex w-12 shrink-0 justify-center">
                <MemberAvatarStack members={people} />
              </span>
              <PaymentText
                text={t(paymentKey(payment, selfMemberId), { payer, payee, amount })}
                amount={amount}
              />
              <Button
                variant="outline"
                size="sm"
                className="ml-auto shrink-0"
                aria-label={recordLabel?.(payment)}
                onClick={() => {
                  onRecord(payment);
                }}
              >
                {t('record')}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
