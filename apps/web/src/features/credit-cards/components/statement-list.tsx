'use client';

import type { StatementResponse } from '@pesly/shared';
import { ChevronDown } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { ListRow } from '@/components/ui/list-row';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { formatCalendarDate, formatPeriod } from '../format-dates';
import { unpaidRemainders } from '../statement-remainder';
import { StatementDatesForm, type StatementDatesValues } from './statement-dates-form';
import { UndoPayment, type UndoPaymentProps } from './undo-payment';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { cn } from '@/lib/utils';

interface StatementListProps {
  cardId: string;
  statements: readonly StatementResponse[];
  editingId: string | undefined;
  /** The statement the person is confirming as already paid. */
  settlingId: string | undefined;
  pending: boolean;
  onEdit: (id: string) => void;
  onCancel: () => void;
  onSave: (id: string, values: StatementDatesValues) => void;
  onAskSettle: (id: string | undefined) => void;
  onSettle: (id: string) => void;
  undo: Omit<UndoPaymentProps, 'statement' | 'pending'>;
  /** The expenses of a statement, rendered only while the person has them open. */
  renderExpenses: (statement: StatementResponse) => ReactNode;
  /** The month of the statement whose expenses start open. */
  openPeriod?: string | undefined;
}

/** Closed until asked for: a statement can bill hundreds of expenses. */
function StatementExpensesFold({
  period,
  startOpen,
  children,
}: {
  period: string;
  startOpen: boolean;
  children: ReactNode;
}) {
  const t = useTranslations('creditCards.expenses');
  const [open, setOpen] = useState(startOpen);
  const panelId = useId();
  return (
    <div className="pb-3">
      <Button
        size="sm"
        variant="ghost"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t('toggleLabel', { period })}
        onClick={() => {
          setOpen((value) => !value);
        }}
      >
        {t('toggle')}
        <ChevronDown
          aria-hidden
          className={cn('transition-transform motion-reduce:transition-none', open && 'rotate-180')}
        />
      </Button>
      <div id={panelId} hidden={!open} className="pt-1">
        {open ? children : null}
      </div>
    </div>
  );
}

/** Newest first; only open statements can have their dates edited (FR-05, FR-07). */
export function StatementList({
  cardId,
  statements,
  editingId,
  settlingId,
  pending,
  onEdit,
  onCancel,
  onSave,
  onAskSettle,
  onSettle,
  undo,
  renderExpenses,
  openPeriod,
}: StatementListProps) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('creditCards.detail');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';

  return (
    <ul className="divide-y divide-border/70 rounded-card bg-card px-4">
      {statements.map((statement) => {
        const label = formatPeriod(statement.period, locale);
        const open = statement.status === 'open';
        const owed = unpaidRemainders(statement).length > 0;
        return (
          <li key={statement.id} aria-label={label}>
            <ListRow
              wrapDescription
              title={label}
              description={
                <>
                  <span>
                    {t('closes', { date: formatCalendarDate(statement.closingDate, locale) })}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>{t('due', { date: formatCalendarDate(statement.dueDate, locale) })}</span>
                  <span className="mt-1 flex flex-wrap gap-x-4">
                    {(['ARS', 'USD'] as const).map((currency) => {
                      const amount = formatMoney(
                        BigInt(statement.totals[currency]),
                        currency,
                        locale,
                      );
                      return (
                        <span
                          key={currency}
                          className="whitespace-nowrap tabular-nums"
                          aria-label={t(currency === 'ARS' ? 'totalArs' : 'totalUsd', { amount })}
                        >
                          {amount}
                        </span>
                      );
                    })}
                  </span>
                  {statement.payments
                    ? (['ARS', 'USD'] as const).map((currency) => {
                        const payment = statement.payments?.[currency];
                        if (payment === undefined) return null;
                        // A currency with no total and nothing paid has nothing to say (spec D3).
                        if (
                          BigInt(statement.totals[currency]) === 0n &&
                          BigInt(payment.paid) === 0n
                        ) {
                          return null;
                        }
                        return (
                          <span
                            key={`payment-${currency}`}
                            className="mt-1 block text-sm tabular-nums"
                          >
                            {t('paymentLine', {
                              currency,
                              status: t(`paymentStatus.${payment.status}`),
                              amount: formatMoney(BigInt(payment.paid), currency, locale),
                            })}
                          </span>
                        );
                      })
                    : null}
                </>
              }
              trailing={
                <span className="flex flex-col items-end gap-2 sm:flex-row sm:items-center">
                  <Badge variant={open ? 'info' : 'default'}>
                    {open ? t('open') : t('closed')}
                  </Badge>
                  {open && editingId !== statement.id ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        onEdit(statement.id);
                      }}
                    >
                      {t('edit')}
                    </Button>
                  ) : null}
                </span>
              }
            />
            <StatementExpensesFold period={label} startOpen={statement.period === openPeriod}>
              {renderExpenses(statement)}
            </StatementExpensesFold>
            {owed && settlingId !== statement.id ? (
              <div className="flex flex-wrap gap-2 pb-3">
                <Link
                  href={`/cards/${cardId}/payments/new?statement=${statement.id}`}
                  aria-label={t('payLabel', { period: label })}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  {t('pay')}
                </Link>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t('settleLabel', { period: label })}
                  onClick={() => {
                    onAskSettle(statement.id);
                  }}
                >
                  {t('settle')}
                </Button>
              </div>
            ) : null}
            {owed && settlingId === statement.id ? (
              <div className="mb-3 grid gap-3 rounded-card border p-4">
                <p className="text-small">{t('settleConfirm', { period: label })}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => {
                      onSettle(statement.id);
                    }}
                  >
                    {t('settleSubmit')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      onAskSettle(undefined);
                    }}
                  >
                    {t('cancel')}
                  </Button>
                </div>
              </div>
            ) : null}
            <UndoPayment statement={statement} pending={pending} {...undo} />
            {editingId === statement.id ? (
              <StatementDatesForm
                statement={statement}
                pending={pending}
                onCancel={onCancel}
                onSave={(values) => {
                  onSave(statement.id, values);
                }}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
