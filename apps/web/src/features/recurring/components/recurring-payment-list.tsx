'use client';

import type { RecurringPaymentResponse } from '@pesly/shared';
import { ChevronRight, Repeat } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { IconTile } from '@/components/ui/icon-tile';
import { Switch } from '@/components/ui/switch';
import { ListRow } from '@/components/ui/list-row';
import { formatCalendarDate } from '@/features/credit-cards/format-dates';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { formatAmount } from '@/lib/format-amount';
import type { RecurringLookups } from './recurring-lookups';
import { HIDDEN_AMOUNT, useAmountsHidden, useMoneyFormatter } from '@/lib/hidden-amounts';

interface RecurringPaymentListProps {
  pending?: boolean;
  onToggle?: (p: RecurringPaymentResponse) => void;
  payments: readonly RecurringPaymentResponse[];
  lookups: RecurringLookups;
}

/** Every recurring payment with its status and next date; each row opens the payment. */
export function RecurringPaymentList({
  payments,
  lookups,
  pending,
  onToggle,
}: RecurringPaymentListProps) {
  const formatMoney = useMoneyFormatter();
  const hidden = useAmountsHidden();
  const t = useTranslations('recurring');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';

  return (
    <ul className="divide-y divide-border/70" aria-label={t('list.paymentsLabel')}>
      {payments.map((payment) => {
        const currency = lookups.accounts[payment.accountId]?.currency;
        const amount =
          currency === undefined
            ? hidden
              ? HIDDEN_AMOUNT
              : formatAmount(BigInt(payment.amount), locale)
            : formatMoney(BigInt(payment.amount), currency, locale);
        return (
          <li className="flex items-center gap-2" key={payment.id} aria-label={payment.name}>
            <Link
              href={`/recurring/${payment.id}`}
              className="block min-w-0 flex-1 rounded-md focus-visible:outline-2"
            >
              <ListRow
                wrapDescription
                interactive
                leading={
                  <IconTile>
                    <Repeat />
                  </IconTile>
                }
                title={payment.name}
                description={
                  <>
                    <span className="tabular-nums">{amount}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{t(`frequency.${payment.frequency}`)}</span>
                    <span className="block">
                      {payment.nextDueDate === null
                        ? t('list.noNextDue')
                        : t('list.nextDue', {
                            date: formatCalendarDate(payment.nextDueDate, locale),
                          })}
                    </span>
                  </>
                }
                trailing={
                  <span className="flex items-center gap-2">
                    <Badge variant={payment.status === 'paused' ? 'default' : 'success'}>
                      {t(`status.${payment.status}`)}
                    </Badge>
                    <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                  </span>
                }
              />
            </Link>
            {onToggle ? (
              <Switch
                disabled={pending}
                checked={payment.status === 'active'}
                onChange={() => {
                  onToggle(payment);
                }}
                aria-label={payment.name}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
