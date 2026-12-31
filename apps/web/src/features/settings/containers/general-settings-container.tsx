'use client';

import type { ProfileResponse } from '@pesly/shared';
import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';
import type { ErrorMessageKey } from '@/features/auth/form-errors';
import { ProfileLoadStateView } from '@/features/profile/components/profile-load-state';
import { toProfileFailure } from '@/features/profile/profile-errors';
import { useRouter } from '@/i18n/navigation';
import type { ApiErrorKey } from '@/lib/api-client';
import { useApiClient } from '@/lib/api-client-provider';
import { GeneralSettings, type GeneralPreferences } from '../components/general-settings';

type State =
  | { kind: 'loading' }
  | { kind: 'failed'; error: ApiErrorKey }
  | { kind: 'ready'; profile: ProfileResponse };

const GENERAL_PATH = '/settings';

/** The general settings: the theme lives on this device, the rest is saved on the profile. */
export function GeneralSettingsContainer() {
  const api = useApiClient();
  const router = useRouter();
  const locale = useLocale();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<ErrorMessageKey>();

  useEffect(() => {
    let active = true;
    void api.getProfile().then((result) => {
      if (!active) return;
      if (result.ok) setState({ kind: 'ready', profile: result.data });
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

  async function change(values: Partial<GeneralPreferences>) {
    setPending(true);
    setSaved(false);
    setError(undefined);
    const result = await api.updateProfile(values);
    setPending(false);
    if (result.ok) {
      setState({ kind: 'ready', profile: result.data });
      setSaved(true);
      // Every screen shows in the saved language, so the route follows it.
      const { language } = result.data.preferences;
      if (language !== locale) router.replace(GENERAL_PATH, { locale: language });
      return;
    }
    if (result.code === 'UNAUTHENTICATED') router.replace('/sign-in');
    else setError(toProfileFailure(result).form ?? 'unexpected');
  }

  return (
    <GeneralSettings
      preferences={state.profile.preferences}
      pending={pending}
      saved={saved}
      error={error}
      onChange={(values) => {
        void change(values);
      }}
    />
  );
}
