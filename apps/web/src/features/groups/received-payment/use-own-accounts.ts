'use client';

import type { AccountResponse } from '@pesly/shared';
import { useCallback, useRef, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useApiClient } from '@/lib/api-client-provider';

export type OwnAccountsState =
  | { kind: 'idle' | 'loading' | 'failed' }
  | {
      kind: 'ready';
      /** Archived ones too: they still name the payments that entered them. */
      items: AccountResponse[];
    };

export interface OwnAccounts {
  state: OwnAccountsState;
  /** Asks for them once; after a failure, asks again. */
  load: () => void;
}

/** The person's accounts, asked for only when a received payment needs them. */
export function useOwnAccounts(): OwnAccounts {
  const api = useApiClient();
  const router = useRouter();
  const [state, setState] = useState<OwnAccountsState>({ kind: 'idle' });
  const asked = useRef(false);

  const load = useCallback(() => {
    if (asked.current) return;
    asked.current = true;
    setState({ kind: 'loading' });
    void Promise.all([
      api.listAccounts({ archived: false, limit: 100 }),
      api.listAccounts({ archived: true, limit: 100 }),
    ]).then(([active, archived]) => {
      if (active.ok && archived.ok) {
        setState({ kind: 'ready', items: [...active.data.items, ...archived.data.items] });
        return;
      }
      asked.current = false;
      if (
        (!active.ok && active.code === 'UNAUTHENTICATED') ||
        (!archived.ok && archived.code === 'UNAUTHENTICATED')
      ) {
        router.replace('/sign-in');
      } else {
        setState({ kind: 'failed' });
      }
    });
  }, [api, router]);

  return { state, load };
}
