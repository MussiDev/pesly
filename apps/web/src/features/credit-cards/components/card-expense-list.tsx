'use client';

import type { CategoryResponse } from '@pesly/shared';
import { Pencil, Users } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Amount } from '@/components/ui/amount';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { ListRow } from '@/components/ui/list-row';
import { categoryLabel } from '@/features/categories/category-display';
import { MovementAvatar } from '@/features/movements/components/movement-avatar';
import { canOfferSendToGroup } from '@/features/movements/send-to-group/eligibility';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import type { CardPurchase } from '../card-spending';
import { formatCalendarDate } from '../format-dates';

/** A bank file can bring hundreds of lines; the first ones, and more on request. */
const STEP = 25;

export interface CardExpenseListProps {
  /** The accessible name of the list. */
  label: string;
  cardId: string;
  expenses: readonly CardPurchase[];
  categories: ReadonlyMap<string, CategoryResponse>;
  /** By group id; a group missing here is one the person is no longer in. */
  groupNames: ReadonlyMap<string, string>;
  online: boolean;
  /** The currencies of the statement that are paid; absent outside a statement. */
  paid?: Record<'ARS' | 'USD', boolean>;
}

/** What was bought with the card, one by one: what each thing is, whose it is, and its send action. */
export function CardExpenseList({ label, expenses, ...row }: CardExpenseListProps) {
  const t = useTranslations('creditCards.expenses');
  const [shown, setShown] = useState(STEP);
  return (
    <div className="grid gap-2">
      <ul aria-label={label} className="divide-y divide-border/70">
        {expenses.slice(0, shown).map((expense) => (
          <CardExpenseRow
            key={`${expense.id}-${String(expense.installmentNumber ?? 0)}`}
            expense={expense}
            {...row}
          />
        ))}
      </ul>
      {expenses.length > shown ? (
        <Button
          size="sm"
          variant="ghost"
          className="justify-self-center"
          onClick={() => {
            setShown((count) => count + STEP);
          }}
        >
          {t('more', { count: expenses.length - shown })}
        </Button>
      ) : null}
    </div>
  );
}

function CardExpenseRow({
  expense,
  cardId,
  categories,
  groupNames,
  online,
  paid,
}: { expense: CardPurchase } & Omit<CardExpenseListProps, 'label' | 'expenses'>) {
  const t = useTranslations('creditCards.expenses');
  const tList = useTranslations('movements.list');
  const tTypes = useTranslations('movements.types');
  const formatMoney = useMoneyFormatter();
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const category = expense.categoryId === null ? undefined : categories.get(expense.categoryId);
  const categoryName = category === undefined ? undefined : categoryLabel(category, locale);
  const refund = expense.refund === true;
  const inInstallments = expense.installments !== null;
  // Groups get installments one by one, so the whole purchase does not say whose it is.
  const wholePurchase = inInstallments && expense.installmentNumber === undefined;
  const title = expense.title ?? (refund ? tList('cardRefund') : t('untitled'));
  const day = expense.day === null ? undefined : formatCalendarDate(expense.day, locale);
  // Two rows with no description would otherwise offer two links with the same name.
  const subject = expense.title ?? [title, categoryName, day].filter(Boolean).join(', ');
  const details = [
    refund ? undefined : (categoryName ?? tList('unknownCategory')),
    day,
    expense.installments === null
      ? undefined
      : expense.installmentNumber === undefined
        ? t('installments', { count: expense.installments })
        : t('installment', { number: expense.installmentNumber, count: expense.installments }),
  ].filter((detail) => detail !== undefined);

  const link = expense.groupExpense ?? null;
  const groupName = link === null ? undefined : groupNames.get(link.groupId);
  const offerSend =
    !refund &&
    (!inInstallments || expense.sendable === true) &&
    canOfferSendToGroup({
      movement: { type: 'expense' },
      groupExpense: link,
      queued: expense.queued === true,
      online,
    });

  return (
    <li className="py-1">
      <ListRow
        className="py-2"
        wrapTitle
        wrapDescription
        leading={
          <MovementAvatar
            type={refund ? 'adjustment' : 'expense'}
            note={expense.title}
            categoryName={categoryName}
            categoryIcon={category?.icon}
            categoryColor={category?.color}
          />
        }
        title={title}
        description={details.join(' · ')}
        trailing={
          <Amount
            value={expense.amount}
            currency={expense.currency}
            locale={locale}
            kind={refund ? 'income' : 'neutral'}
            directionLabel={tTypes('income')}
            className="text-small font-medium"
          />
        }
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-2 pl-1 sm:pl-14">
        {refund ? (
          <Badge variant="info">{t('refund')}</Badge>
        ) : wholePurchase ? null : link === null ? (
          <Badge>{t('onlyYours')}</Badge>
        ) : groupName === undefined ? (
          <Badge variant="info">
            <Users aria-hidden />
            {tList('inGroupUnknown')}
          </Badge>
        ) : (
          <Link
            href={`/groups/${link.groupId}/expenses`}
            className="inline-flex min-h-11 max-w-full items-center rounded-pill outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Badge variant="info" className="underline underline-offset-2 wrap-anywhere">
              <Users aria-hidden />
              {tList('inGroup', { name: groupName })}
            </Badge>
          </Link>
        )}
        {offerSend ? (
          <Link
            href={
              expense.installmentNumber === undefined
                ? `/movements/send?id=${expense.id}`
                : `/movements/send?card=${cardId}&purchase=${expense.id}&number=${String(expense.installmentNumber)}`
            }
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
          >
            <Users aria-hidden />
            <ActionLabel
              action={tList('actions.sendToGroup')}
              subject={inInstallments ? [title, ...details].join(', ') : subject}
            />
          </Link>
        ) : null}
        {expense.title === null && !refund && !inInstallments ? (
          <Link
            href={`/movements/edit?id=${expense.id}`}
            className={buttonVariants({ size: 'sm', variant: 'ghost' })}
          >
            <Pencil aria-hidden />
            <ActionLabel action={t('describe')} subject={subject} />
          </Link>
        ) : null}
        {inInstallments ? (
          <a
            href={`/${locale}/cards/${cardId}#purchase-${expense.id}`}
            className={buttonVariants({ size: 'sm', variant: 'ghost' })}
          >
            <ActionLabel action={t('seePurchase')} subject={subject} />
          </a>
        ) : null}
      </div>
      {paid === undefined || expense.othersAmount === undefined ? null : (
        <p className="pb-2 pl-1 text-caption text-muted-foreground tabular-nums sm:pl-14">
          {paid[expense.currency]
            ? t('sharedPaid', {
                own: formatMoney(expense.amount - expense.othersAmount, expense.currency, locale),
                others: formatMoney(expense.othersAmount, expense.currency, locale),
              })
            : t('sharedWaiting', {
                others: formatMoney(expense.othersAmount, expense.currency, locale),
              })}
        </p>
      )}
    </li>
  );
}

/** A visible action word whose accessible name also names the expense. */
function ActionLabel({ action, subject }: { action: string; subject: string }) {
  return (
    <>
      <span aria-hidden="true">{action}</span>
      <span className="sr-only">{`${action}: ${subject}`}</span>
    </>
  );
}
