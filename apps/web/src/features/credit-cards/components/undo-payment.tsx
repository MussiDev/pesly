'use client';

import { dateInTimeZone, type AppliedPayment, type StatementResponse } from '@pesly/shared';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { userTimeZone } from '@/features/home/time-zone';
import type { Locale } from '@/i18n/routing';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { formatCalendarDate, formatPeriod } from '../format-dates';

export type UndoCurrency = AppliedPayment['currency'];

/** The statement and currency whose payments are being undone. */
export interface UndoTarget {
  statementId: string;
  currency: UndoCurrency;
}

export interface UndoPaymentProps {
  statement: StatementResponse;
  target: UndoTarget | undefined;
  /** Names of the accounts that are not archived, by id. */
  accountNames: ReadonlyMap<string, string>;
  /** The currencies the card debits automatically. */
  autoDebit: Readonly<Record<UndoCurrency, boolean>>;
  pending: boolean;
  onAsk: (target: UndoTarget | undefined) => void;
  onUndo: (movementId: string) => void;
}

/** One "undo payment" action per currency that has payments, with its confirmation. */
export function UndoPayment({ statement, target, onAsk, ...confirmation }: UndoPaymentProps) {
  const t = useTranslations('creditCards.detail.undo');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const payments = statement.appliedPayments ?? [];
  const asked = target?.statementId === statement.id ? target.currency : undefined;
  const chosen = payments.filter((payment) => payment.currency === asked);

  if (asked !== undefined && chosen.length > 0) {
    return (
      <UndoConfirmation
        statement={statement}
        currency={asked}
        payments={chosen}
        onCancel={() => {
          onAsk(undefined);
        }}
        {...confirmation}
      />
    );
  }
  const currencies = (['ARS', 'USD'] as const).filter((currency) =>
    payments.some((payment) => payment.currency === currency),
  );
  if (currencies.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2 pb-3">
      {currencies.map((currency) => {
        const action = t(currency === 'ARS' ? 'ars' : 'usd');
        return (
          <Button
            key={currency}
            size="sm"
            variant="ghost"
            aria-label={t('buttonLabel', {
              action,
              period: formatPeriod(statement.period, locale),
            })}
            onClick={() => {
              onAsk({ statementId: statement.id, currency });
            }}
          >
            {action}
          </Button>
        );
      })}
    </div>
  );
}

function UndoConfirmation({
  statement,
  currency,
  payments,
  accountNames,
  autoDebit,
  pending,
  onCancel,
  onUndo,
}: Omit<UndoPaymentProps, 'target' | 'onAsk'> & {
  currency: UndoCurrency;
  payments: readonly AppliedPayment[];
  onCancel: () => void;
}) {
  const t = useTranslations('creditCards.detail.undo');
  const tDetail = useTranslations('creditCards.detail');
  const formatMoney = useMoneyFormatter();
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const timeZone = userTimeZone(useTimeZone());
  const [picked, setPicked] = useState<string | undefined>();
  // With one payment there is nothing to choose.
  const selected =
    payments.length === 1 ? payments[0] : payments.find((payment) => payment.movementId === picked);

  const nameOf = (id: string) => accountNames.get(id) ?? t('archivedAccount');
  const money = (amount: string, of: UndoCurrency) => formatMoney(BigInt(amount), of, locale);
  const describe = (payment: AppliedPayment) =>
    t('option', {
      date: formatCalendarDate(dateInTimeZone(new Date(payment.occurredAt), timeZone), locale),
      amount: money(payment.amount, currency),
      source:
        payment.sourceAccountId === null
          ? t('markedPaid')
          : t('fromAccount', { account: nameOf(payment.sourceAccountId) }),
    });
  const effect = (payment: AppliedPayment) => {
    const amount = money(payment.amount, currency);
    if (payment.sourceAccountId === null || payment.sourceAmount === null) {
      return t('settledEffect', { amount });
    }
    const account = nameOf(payment.sourceAccountId);
    return payment.kind === 'exchange'
      ? // Only pesos pay dollars with an exchange.
        t('exchangeEffect', {
          sourceAmount: money(payment.sourceAmount, 'ARS'),
          account,
          amount,
        })
      : t('transferEffect', { amount, account });
  };

  return (
    <div className="mb-3 grid gap-3 rounded-card border p-4 text-small">
      {payments.length > 1 ? (
        <fieldset className="grid gap-2">
          <legend className="mb-2 font-medium">{t('choose')}</legend>
          {payments.map((payment) => (
            <label key={payment.movementId} className="flex min-h-11 items-center gap-3">
              <input
                type="radio"
                name={`undo-${statement.id}-${currency}`}
                className="size-4 accent-primary"
                checked={picked === payment.movementId}
                onChange={() => {
                  setPicked(payment.movementId);
                }}
              />
              <span className="tabular-nums">{describe(payment)}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="font-medium tabular-nums">{selected ? describe(selected) : null}</p>
      )}
      <div className="grid gap-2" aria-live="polite">
        {selected ? <p>{effect(selected)}</p> : null}
        {selected && selected.alsoCovers.length > 0 ? (
          <p>
            {t('alsoCovers', {
              periods: selected.alsoCovers.map((period) => formatPeriod(period, locale)).join(', '),
            })}
          </p>
        ) : null}
        {autoDebit[currency] ? <p>{t('autoDebit')}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="destructive"
          disabled={pending || selected === undefined}
          onClick={() => {
            if (selected) onUndo(selected.movementId);
          }}
        >
          {t('submit')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {tDetail('cancel')}
        </Button>
      </div>
    </div>
  );
}
