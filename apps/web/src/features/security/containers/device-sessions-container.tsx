'use client';

import { useEffect, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import type { ApiErrorKey, ApiResult } from '@/lib/api-client';
import { useApiClient } from '@/lib/api-client-provider';
import { DeviceSessions, type DeviceSessionsState } from '../components/device-sessions';

/** Reads the open sessions and closes the ones the user picks, then reads them again. */
export function DeviceSessionsContainer() {
  const api = useApiClient();
  const router = useRouter();
  const [state, setState] = useState<DeviceSessionsState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<'ended' | 'othersEnded'>();
  const [error, setError] = useState<ApiErrorKey>();

  useEffect(() => {
    let active = true;
    void api.listDeviceSessions().then((result) => {
      if (!active) return;
      if (result.ok) setState({ kind: 'ready', sessions: result.data.sessions });
      else if (result.code === 'UNAUTHENTICATED') router.replace('/sign-in');
      else setState({ kind: 'failed', error: result.messageKey });
    });
    return () => {
      active = false;
    };
  }, [api, router, attempt]);

  async function run(
    action: () => Promise<ApiResult<undefined>>,
    success: 'ended' | 'othersEnded',
  ) {
    setPending(true);
    setNotice(undefined);
    setError(undefined);
    const result = await action();
    setPending(false);
    if (!result.ok && result.code === 'UNAUTHENTICATED') {
      router.replace('/sign-in');
      return;
    }
    // Not found: it was already over, which is what the user wanted.
    if (result.ok || result.code === 'NOT_FOUND') setNotice(success);
    else setError(result.messageKey);
    setAttempt((value) => value + 1);
  }

  return (
    <DeviceSessions
      state={state}
      pending={pending}
      notice={notice}
      error={error}
      onEnd={(id) => {
        void run(() => api.endDeviceSession(id), 'ended');
      }}
      onEndOthers={() => {
        void run(() => api.endOtherSessions(), 'othersEnded');
      }}
      onRetry={() => {
        setState({ kind: 'loading' });
        setAttempt((value) => value + 1);
      }}
    />
  );
}
