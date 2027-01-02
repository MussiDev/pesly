'use client';

import type { SettlementResponse } from '@pesly/shared';
import { useEffect, useState } from 'react';
import { useApiClient } from '@/lib/api-client-provider';
import { readSessionPointer } from '@/lib/local-store/session-pointer';
import { readDismissedPayments } from './dismissed-payments';

const DAY_MS = 86_400_000;
/** Older payments keep the choice on their own row, without asking. */
const ASKED_DAYS = 30;

/** Since when a payment is asked about, as the start of a UTC day. */
export function askedSince(now: Date): string {
  return `${new Date(now.getTime() - ASKED_DAYS * DAY_MS).toISOString().slice(0, 10)}T00:00:00.000Z`;
}

export interface UnplacedPayments {
  payments: readonly SettlementResponse[];
  /** The payment was answered: it is not asked about again. */
  remove: (id: string) => void;
}

/**
 * The cash other members recorded as paid to the person that has no account yet. It is an extra:
 * any failure (an API that does not know the question included) leaves it empty.
 */
export function useUnplacedPayments(groupId: string): UnplacedPayments {
  const api = useApiClient();
  const [payments, setPayments] = useState<SettlementResponse[]>([]);

  useEffect(() => {
    let active = true;
    void api
      .listSettlements(groupId, { limit: 20, from: askedSince(new Date()), missingAccount: true })
      .then((result) => {
        if (!active || !result.ok) return;
        const dismissed = new Set(readDismissedPayments(readSessionPointer()?.userId));
        setPayments(result.data.items.filter((payment) => !dismissed.has(payment.id)));
      });
    return () => {
      active = false;
    };
  }, [api, groupId]);

  return {
    payments,
    remove: (id) => {
      setPayments((current) => current.filter((payment) => payment.id !== id));
    },
  };
}
