'use client';

import { useEffect, useState } from 'react';
import { useApiClient } from '@/lib/api-client-provider';
import { useOnlineStatus } from '@/lib/connectivity';
import type { AddOptionKey } from './add-options';

/** A form the add sheet can open directly: the card or group it is for, and where it lives. */
export interface AddTarget {
  id: string;
  name: string;
  href: string;
}

export type AddTargets = Partial<Record<AddOptionKey, readonly AddTarget[]>>;

const NONE: AddTargets = {};

/**
 * The cards and groups behind "I paid with a card" and "Shared expense", asked for when the sheet
 * opens. The sheet never waits for them: until they arrive, offline, or when a request fails, there
 * are none and each choice keeps leading to its list.
 */
export function useAddTargets(open: boolean): AddTargets {
  const api = useApiClient();
  const online = useOnlineStatus();
  const [targets, setTargets] = useState<AddTargets>(NONE);

  useEffect(() => {
    if (!open || !online) return;
    let active = true;
    void api.listCreditCards().then((result) => {
      if (!active || !result.ok) return;
      const card = result.data.items.map(({ id, name }) => ({
        id,
        name,
        href: `/cards/${encodeURIComponent(id)}/expense`,
      }));
      setTargets((known) => ({ ...known, card }));
    });
    void api.listGroups().then((result) => {
      if (!active || !result.ok) return;
      const shared = result.data.map(({ id, name }) => ({
        id,
        name,
        href: `/groups/${encodeURIComponent(id)}/expenses/new`,
      }));
      setTargets((known) => ({ ...known, shared }));
    });
    // Forgotten on close, so a card or group added since is not missed the next time.
    return () => {
      active = false;
      setTargets(NONE);
    };
  }, [api, open, online]);

  return targets;
}
