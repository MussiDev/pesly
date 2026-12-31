'use client';

import type { NotificationPreferences } from '@pesly/shared';
import { useEffect, useState } from 'react';
import { ProfileLoadStateView } from '@/features/profile/components/profile-load-state';
import { useRouter } from '@/i18n/navigation';
import type { ApiErrorKey } from '@/lib/api-client';
import { useApiClient } from '@/lib/api-client-provider';
import { useOnlineStatus } from '@/lib/connectivity';
import {
  NotificationPreferencesPanels,
  type PreferencesStatus,
} from '../components/notification-preferences';

type State =
  | { kind: 'loading' }
  | { kind: 'failed'; error: ApiErrorKey }
  | { kind: 'ready'; preferences: NotificationPreferences };

/** Reads what the user wants pushed; every change replaces the whole choice. */
export function NotificationPreferencesContainer() {
  const api = useApiClient();
  const router = useRouter();
  const online = useOnlineStatus();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<PreferencesStatus>('idle');

  useEffect(() => {
    let active = true;
    void api.getNotificationPreferences().then((result) => {
      if (!active) return;
      if (result.ok) setState({ kind: 'ready', preferences: result.data });
      else if (result.code === 'UNAUTHENTICATED') router.replace('/sign-in');
      else setState({ kind: 'failed', error: result.messageKey });
    });
    return () => {
      active = false;
    };
  }, [api, router, attempt]);

  if (state.kind !== 'ready') {
    return (
      <ProfileLoadStateView
        state={state}
        cards={2}
        onRetry={() => {
          setState({ kind: 'loading' });
          setAttempt((value) => value + 1);
        }}
      />
    );
  }

  async function change(previous: NotificationPreferences, next: NotificationPreferences) {
    setState({ kind: 'ready', preferences: next });
    setStatus('saving');
    const result = await api.saveNotificationPreferences(next);
    if (!result.ok && result.code === 'UNAUTHENTICATED') router.replace('/sign-in');
    setState({ kind: 'ready', preferences: result.ok ? result.data : previous });
    setStatus(result.ok ? 'saved' : 'failed');
  }

  const { preferences } = state;
  return (
    <NotificationPreferencesPanels
      preferences={preferences}
      status={status}
      offline={!online}
      onChange={(next) => {
        void change(preferences, next);
      }}
    />
  );
}
