'use client';

import type { InstallmentPurchaseResponse } from '@pesly/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import type { Locale } from '@/i18n/routing';
import { formatCalendarDate } from '../format-dates';
import { useMoneyFormatter } from '@/lib/hidden-amounts';

interface InstallmentPurchaseListProps {
  purchases: readonly InstallmentPurchaseResponse[];
  /** Pending debt per currency in minor units, as the API sends it. */
  pendingDebt: { ARS: string; USD: string };
  confirmingId: string | undefined;
  pending: boolean;
  onAskDelete: (id: string) => void;
  onCancelDelete: () => void;
  onDelete: (id: string) => void;
}

/** The card's pending debt and its active installment purchases, with a confirmed delete (FR-07, FR-08). */
export function InstallmentPurchaseList({
  purchases,
  pendingDebt,
  confirmingId,
  pending,
  onAskDelete,
  onCancelDelete,
  onDelete,
}: InstallmentPurchaseListProps) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('creditCards.installments');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const debt = formatMoney(BigInt(pendingDebt.ARS), 'ARS', locale);
  const debtUsd =
    BigInt(pendingDebt.USD) === 0n ? null : formatMoney(BigInt(pendingDebt.USD), 'USD', locale);

  // The movement list and the statements link to one purchase (`#purchase-<id>`); it is only
  // compared with these ids.
  const [linked, setLinked] = useState<string | undefined>();
  useEffect(() => {
    const follow = () => {
      const id = window.location.hash.replace(/^#purchase-/, '');
      if (purchases.some((purchase) => purchase.id === id)) setLinked(id);
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => {
      window.removeEventListener('hashchange', follow);
    };
  }, [purchases]);
  useEffect(() => {
    if (linked === undefined) return;
    const row = document.getElementById(`purchase-${linked}`);
    row?.scrollIntoView({ block: 'center' });
    row?.focus({ preventScroll: true });
  }, [linked]);

  const debts = [debt, ...(debtUsd === null ? [] : [debtUsd])];
  if (purchases.length === 0) return <p className="text-muted-foreground">{t('empty')}</p>;
  const titleOf = (purchase: InstallmentPurchaseResponse) =>
    purchase.note ?? t('purchaseOn', { date: formatCalendarDate(purchase.purchasedOn, locale) });

  return (
    <DataTable
      label={t('heading')}
      rows={purchases}
      rowKey={(purchase) => purchase.id}
      rowProps={(purchase) => ({
        id: `purchase-${purchase.id}`,
        'aria-label': titleOf(purchase),
        ...(linked === purchase.id
          ? {
              'aria-current': 'true' as const,
              tabIndex: -1,
              className: 'rounded-card ring-2 ring-ring outline-none',
            }
          : {}),
      })}
      footer={{
        label: t('pendingDebt'),
        cells: {
          total: (
            <span className="grid">
              {debts.map((amount) => (
                <span key={amount} aria-label={t('pendingDebtLabel', { amount })}>
                  {amount}
                </span>
              ))}
            </span>
          ),
        },
      }}
      columns={[
        {
          key: 'purchase',
          header: t('columns.purchase'),
          phone: 'title',
          cell: titleOf,
        },
        {
          key: 'date',
          header: t('columns.date'),
          phone: 'hidden',
          cell: (purchase) => formatCalendarDate(purchase.purchasedOn, locale),
        },
        {
          key: 'count',
          header: t('columns.count'),
          cell: (purchase) => {
            const open = purchase.installments.filter((item) => item.status === 'open').length;
            return (
              <span className="grid">
                <span>
                  {t('progress', {
                    number: purchase.installmentCount - open,
                    count: purchase.installmentCount,
                  })}
                </span>
                <span className="text-caption text-muted-foreground">
                  {t('openCount', { count: open })}
                </span>
              </span>
            );
          },
        },
        {
          key: 'monthly',
          header: t('columns.monthly'),
          align: 'end',
          cell: (purchase) => {
            const next =
              purchase.installments.find((item) => item.status === 'open') ??
              purchase.installments.at(-1);
            return next === undefined
              ? '—'
              : formatMoney(BigInt(next.amount), purchase.currency, locale);
          },
        },
        {
          key: 'total',
          header: t('columns.total'),
          align: 'end',
          phone: 'value',
          cell: (purchase) => formatMoney(BigInt(purchase.amount), purchase.currency, locale),
        },
        {
          key: 'actions',
          header: t('columns.actions'),
          align: 'end',
          cell: (purchase) =>
            confirmingId === purchase.id ? (
              <span className="grid justify-items-end gap-2">
                <span className="text-muted-foreground">{t('deleteHint')}</span>
                <span className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={pending}
                    onClick={() => {
                      onDelete(purchase.id);
                    }}
                  >
                    {t('confirmDelete')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={onCancelDelete}>
                    {t('cancel')}
                  </Button>
                </span>
              </span>
            ) : (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  onAskDelete(purchase.id);
                }}
              >
                {t('delete')}
              </Button>
            ),
        },
      ]}
    />
  );
}
