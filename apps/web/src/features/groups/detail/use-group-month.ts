'use client';

import type { GroupExpenseSummaryResponse, SettlementResponse } from '@pesly/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiClient } from '@/lib/api-client';
import { useApiClient } from '@/lib/api-client-provider';
import { monthBounds } from '../category-views/months';
import type { FatalCode } from './use-recent-expenses';

/** Settlements are read newest first, a page at a time, until one is older than the month. */
export const MONTH_SETTLEMENTS_PAGE_SIZE = 50;
export const MONTH_SETTLEMENTS_MAX_PAGES = 4;

export type GroupMonthState =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | {
      kind: 'ready';
      summary: GroupExpenseSummaryResponse;
      /** Cash settlements inside the month, newest first. */
      settlements: SettlementResponse[];
      /** The page cap was reached before the start of the month: older ones may be missing. */
      settlementsPartial: boolean;
    };

type SettlementsResult =
  { ok: true; items: SettlementResponse[]; partial: boolean } | { ok: false; code: string };

async function monthSettlements(
  api: ApiClient,
  groupId: string,
  bounds: { from: string; to: string },
): Promise<SettlementsResult> {
  const from = Date.parse(bounds.from);
  const to = Date.parse(bounds.to);
  const items: SettlementResponse[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MONTH_SETTLEMENTS_MAX_PAGES; page += 1) {
    const result = await api.listSettlements(groupId, {
      limit: MONTH_SETTLEMENTS_PAGE_SIZE,
      ...(cursor === undefined ? {} : { cursor }),
    });
    if (!result.ok) return { ok: false, code: result.code };
    for (const item of result.data.items) {
      const at = Date.parse(item.occurredAt);
      if (at < from) return { ok: true, items, partial: false };
      // A consolidated settlement moves no cash: nothing went from one to the other.
      if (at <= to && item.amount !== '0') items.push(item);
    }
    if (result.data.nextCursor === null) return { ok: true, items, partial: false };
    cursor = result.data.nextCursor;
  }
  return { ok: true, items, partial: true };
}

/**
 * One month of a group: what was spent, by whom and on what, and the money members passed each
 * other. A 401 or 404 goes to `onFatal`; any other failure is a `failed` state of this section.
 */
export function useGroupMonth(
  groupId: string,
  month: string,
  timeZone: string,
  onFatal: (code: FatalCode) => void,
) {
  const api = useApiClient();
  const [state, setState] = useState<GroupMonthState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const fatal = useRef(onFatal);
  fatal.current = onFatal;

  useEffect(() => {
    let active = true;
    setState({ kind: 'loading' });
    const bounds = monthBounds(month, timeZone);
    void Promise.all([
      api.getGroupExpenseSummary(groupId, bounds),
      monthSettlements(api, groupId, bounds),
    ]).then(([summary, settlements]) => {
      if (!active) return;
      if (summary.ok && settlements.ok) {
        setState({
          kind: 'ready',
          summary: summary.data,
          settlements: settlements.items,
          settlementsPartial: settlements.partial,
        });
        return;
      }
      const code = !summary.ok ? summary.code : !settlements.ok ? settlements.code : '';
      if (code === 'UNAUTHENTICATED' || code === 'NOT_FOUND') fatal.current(code);
      else setState({ kind: 'failed' });
    });
    return () => {
      active = false;
    };
  }, [api, groupId, month, timeZone, attempt]);

  const retry = useCallback(() => {
    setAttempt((current) => current + 1);
  }, []);

  return { state, retry };
}
