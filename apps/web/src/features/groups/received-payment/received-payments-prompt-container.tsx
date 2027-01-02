'use client';

import type { GroupDetailResponse } from '@pesly/shared';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { formatDateTime } from '@/lib/format-amount';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { readSessionPointer } from '@/lib/local-store/session-pointer';
import { dismissPayment } from './dismissed-payments';
import { PaymentAccountContainer } from './payment-account-container';
import { useOwnAccounts } from './use-own-accounts';
import type { UnplacedPayments } from './use-unplaced-payments';

const SHOWN = 3;

/** The cash other members recorded as paid to the person, asking which account it entered. */
export function ReceivedPaymentsPromptContainer({
  group,
  unplaced,
}: {
  group: GroupDetailResponse;
  unplaced: UnplacedPayments;
}) {
  const t = useTranslations('groups.receivedPayment');
  const tHistory = useTranslations('groups.settlements');
  const tDetail = useTranslations('groups.detail');
  const formatMoney = useMoneyFormatter();
  const language = useLocale() === 'en' ? 'en' : 'es';
  const timeZone = useTimeZone() ?? 'UTC';
  const accounts = useOwnAccounts();
  const [done, setDone] = useState<string>();
  const status = useRef<HTMLParagraphElement>(null);
  const { payments } = unplaced;

  // The answered payment leaves with its buttons: the focus goes to what happened with it.
  useEffect(() => {
    if (done !== undefined) status.current?.focus();
  }, [done, payments]);

  if (payments.length === 0 && done === undefined) return null;

  function finish(id: string, message: string) {
    unplaced.remove(id);
    setDone(message);
  }

  const names = new Map(
    [...group.members, ...group.formerMembers].map((member) => [member.id, member.displayName]),
  );
  const history = `/groups/${encodeURIComponent(group.id)}/settlements`;

  return (
    <section
      aria-labelledby="received-payments"
      className="grid grid-cols-1 gap-3 rounded-card border border-info/40 bg-card p-4"
    >
      <h2 id="received-payments" className="text-body font-semibold">
        {t('title')}
      </h2>
      {done === undefined ? null : (
        <p ref={status} role="status" tabIndex={-1} className="text-small outline-none">
          {done}
        </p>
      )}
      {payments.length === 0 ? null : (
        <p className="text-small text-muted-foreground">{t('question')}</p>
      )}
      {payments.length === 0 ? null : (
        <ul role="list" className="grid grid-cols-1 divide-y divide-border/70">
          {payments.slice(0, SHOWN).map((payment) => {
            const payer = names.get(payment.fromMemberId) ?? tDetail('unnamed');
            const title = tHistory('partiesToYou', { payer, payee: '' });
            const amount = formatMoney(BigInt(payment.amount), payment.currency, language);
            return (
              <li key={payment.id} className="grid grid-cols-1 gap-2 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="min-w-0 text-small font-semibold break-words">{title}</span>
                  <span className="font-semibold tabular-nums">{amount}</span>
                  <span className="w-full text-caption text-muted-foreground">
                    {formatDateTime(payment.occurredAt, timeZone, language)}
                  </span>
                </div>
                <PaymentAccountContainer
                  settlement={payment}
                  subject={`${title} ${amount}`}
                  accounts={accounts}
                  asking
                  onSaved={(saved) => {
                    const account =
                      accounts.state.kind === 'ready'
                        ? accounts.state.items.find((item) => item.id === saved.receiverAccountId)
                        : undefined;
                    finish(
                      payment.id,
                      account === undefined
                        ? t('savedUnnamed', { amount })
                        : t('saved', { amount, account: account.name }),
                    );
                  }}
                  onDismiss={() => {
                    dismissPayment(readSessionPointer()?.userId, payment.id);
                    finish(payment.id, t('dismissed'));
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}
      {payments.length > SHOWN || done !== undefined ? (
        <div>
          <Link href={history} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            {t('history')}
          </Link>
        </div>
      ) : null}
    </section>
  );
}
