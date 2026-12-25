'use client';

import { useTranslations } from 'next-intl';

export interface SettlementSummary {
  payer: string;
  payee: string;
  /** Already formatted with the currency. */
  amount: string;
  /** The side the caller is on, when they are one of the two. */
  self?: 'payer' | 'payee' | undefined;
}

const SUMMARY_KEY = {
  payer: 'summaryByYou',
  payee: 'summaryToYou',
  none: 'summary',
} as const;

/** "A pays B amount" in words, so the direction is read before anything is sent. */
export function SettlementDirectionSummary({ summary }: { summary: SettlementSummary | null }) {
  const t = useTranslations('groups.settlement');
  return (
    <p aria-live="polite" className="rounded-xl bg-muted px-3 py-2 text-body font-semibold">
      {summary === null
        ? t('summaryIncomplete')
        : t(SUMMARY_KEY[summary.self ?? 'none'], {
            payer: summary.payer,
            payee: summary.payee,
            amount: summary.amount,
          })}
    </p>
  );
}
