'use client';

import { useEffect, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useApiClient } from '@/lib/api-client-provider';
import {
  checkPasswordChange,
  toPasswordChangeErrors,
  type ChangePasswordErrors,
  type ChangePasswordValues,
} from '../change-password';
import { ChangePasswordForm } from '../components/change-password-form';

/**
 * Changes the password. The answer carries this browser's new session cookies and every other
 * session ends, which `onChanged` lets the list of sessions know.
 */
export function ChangePasswordContainer({ onChanged }: { onChanged?: () => void }) {
  const api = useApiClient();
  const router = useRouter();
  // Until the profile says otherwise the form is shown: the API refuses it for a Google account.
  const [hasPassword, setHasPassword] = useState(true);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<ChangePasswordErrors>({});
  /** How many times it was saved: each one empties the form. */
  const [saves, setSaves] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    void api.getProfile().then((result) => {
      if (active && result.ok) setHasPassword(result.data.deletionReauth === 'password');
    });
    return () => {
      active = false;
    };
  }, [api]);

  async function change(values: ChangePasswordValues) {
    setDone(false);
    const checked = checkPasswordChange(values);
    if (!checked.ok) {
      setErrors(checked.errors);
      return;
    }
    setPending(true);
    setErrors({});
    const result = await api.changePassword(checked.request);
    setPending(false);
    if (result.ok) {
      setSaves((count) => count + 1);
      setDone(true);
      onChanged?.();
    } else if (result.code === 'UNAUTHENTICATED') router.replace('/sign-in');
    else setErrors(toPasswordChangeErrors(result));
  }

  return (
    <ChangePasswordForm
      key={saves}
      hasPassword={hasPassword}
      pending={pending}
      done={done}
      errors={errors}
      onSubmit={(values) => {
        void change(values);
      }}
    />
  );
}
