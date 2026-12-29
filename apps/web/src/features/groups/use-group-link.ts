'use client';

import type { GroupResponse } from '@pesly/shared';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import type { ApiResult } from '@/lib/api-client';
import type { GroupLinkKind } from './group-link';
import {
  clearPendingInvitation,
  readPendingInvitation,
  savePendingInvitation,
} from './pending-invitation';
import { takeFragmentToken } from './take-fragment-token';

export type LinkFailure =
  'invalid' | 'alreadyMember' | 'full' | 'signIn' | 'network' | 'unexpected';
export type LinkState =
  { kind: 'working' } | { kind: 'confirm' } | { kind: 'failed'; reason: LinkFailure };

/** Answers after which the link is of no more use to this person. */
const SPENT: readonly LinkFailure[] = ['invalid', 'alreadyMember', 'full'];

const REASON_BY_CODE: Record<string, LinkFailure> = {
  TOKEN_INVALID: 'invalid',
  VALIDATION_FAILED: 'invalid',
  NOT_FOUND: 'invalid',
  GROUP_ALREADY_MEMBER: 'alreadyMember',
  GROUP_MEMBER_LIMIT_REACHED: 'full',
  UNAUTHENTICATED: 'signIn',
  NETWORK: 'network',
};

function forget(token: string): void {
  if (readPendingInvitation()?.token === token) clearPendingInvitation();
}

/**
 * Takes the link token from the address once, then sends it with `send` once per attempt. The token
 * is kept in memory, so a retry after a network failure does not need the link again.
 *
 * Without a token in the address, an invitation kept from before signing in is offered instead: it
 * is sent only after the person accepts it, as whoever is signed in now may not be who opened it.
 */
export function useGroupLink(
  kind: GroupLinkKind,
  send: (token: string) => Promise<ApiResult<GroupResponse>>,
) {
  const router = useRouter();
  const started = useRef(false);
  const token = useRef<string | null>(null);
  const [state, setState] = useState<LinkState>({ kind: 'working' });

  function attempt(value: string) {
    setState({ kind: 'working' });
    void send(value).then((result) => {
      if (result.ok) {
        forget(value);
        router.replace(`/groups/${encodeURIComponent(result.data.id)}`);
        return;
      }
      const reason = REASON_BY_CODE[result.code] ?? 'unexpected';
      if (SPENT.includes(reason)) forget(value);
      if (reason === 'signIn') savePendingInvitation(kind, value);
      setState({ kind: 'failed', reason });
    });
  }

  useEffect(() => {
    // React's development remount runs this again: a second request would find the token used.
    if (started.current) return;
    started.current = true;
    const taken = takeFragmentToken();
    if (taken === null) {
      const pending = readPendingInvitation();
      if (pending?.kind === kind) {
        token.current = pending.token;
        setState({ kind: 'confirm' });
        return;
      }
    }
    if (taken === null || taken === '') {
      setState({ kind: 'failed', reason: 'invalid' });
      return;
    }
    token.current = taken;
    attempt(taken);
  }, []);

  function retry() {
    if (token.current !== null) attempt(token.current);
  }

  return {
    state,
    retry,
    accept: retry,
    decline: () => {
      if (token.current !== null) forget(token.current);
      router.replace('/groups');
    },
  };
}
