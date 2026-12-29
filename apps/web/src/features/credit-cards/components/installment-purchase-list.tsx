'use client';

import type { InstallmentPurchaseResponse } from '@pesly/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ListRow } from '@/components/ui/list-row';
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

  // The movement list links to one purchase (`#purchase-<id>`); it is only compared with these ids.
  const [linked, setLinked] = useState<string | undefined>();
  useEffect(() => {
    const id = window.location.hash.replace(/^#purchase-/, '');
    if (purchases.some((purchase) => purchase.id === id)) setLinked(id);
  }, [purchases]);
  useEffect(() => {
    if (linked === undefined) return;
    const row = document.getElementById(`purchase-${linked}`);
    row?.scrollIntoView({ block: 'center' });
    row?.focus({ preventScroll: true });
  }, [linked]);

  return (
    <div className="grid gap-3">
      <p className="text-body" aria-label={t('pendingDebtLabel', { amount: debt })}>
        <span>{t('pendingDebt')}</span> <span className="tabular-nums font-medium">{debt}</span>
      </p>
      {debtUsd === null ? null : (
        <p className="text-body" aria-label={t('pendingDebtLabel', { amount: debtUsd })}>
          <span>{t('pendingDebt')}</span>{' '}
          <span className="tabular-nums font-medium">{debtUsd}</span>
        </p>
      )}
      {purchases.length === 0 ? (
        <p className="text-muted-foreground">{t('empty')}</p>
      ) : (
        <ul className="divide-y divide-border/70 rounded-card bg-card px-4">
          {purchases.map((purchase) => {
            const date = formatCalendarDate(purchase.purchasedOn, locale);
            const title = purchase.note ?? t('purchaseOn', { date });
            const open = purchase.installments.filter((i) => i.status === 'open').length;
            return (
              <li
                key={purchase.id}
                id={`purchase-${purchase.id}`}
                aria-label={title}
                {...(linked === purchase.id
                  ? {
                      'aria-current': 'true' as const,
                      tabIndex: -1,
                      className: 'rounded-card ring-2 ring-ring outline-none',
                    }
                  : {})}
              >
                <ListRow
                  wrapDescription
                  title={title}
                  description={
                    <>
                      <span>
                        {t('summary', {
                          count: purchase.installmentCount,
                          total: formatMoney(BigInt(purchase.amount), purchase.currency, locale),
                        })}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{t('openCount', { count: open })}</span>
                    </>
                  }
                  trailing={
                    confirmingId === purchase.id ? (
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
                    )
                  }
                />
                {confirmingId === purchase.id ? (
                  <p className="pb-3 text-sm text-muted-foreground">{t('deleteHint')}</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
