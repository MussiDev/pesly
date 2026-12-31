import { changePasswordRequestSchema, type ChangePasswordRequest } from '@pesly/shared';
import type { ErrorMessageKey } from '@/features/auth/form-errors';
import type { ApiFailure } from '@/lib/api-client';

/** The API has the last word on the length; this one is for instant feedback. */
export const PASSWORD_MIN_CHARACTERS = 10;

export interface ChangePasswordValues {
  currentPassword: string;
  newPassword: string;
  /** Checked here only: the API never sees it. */
  confirmation: string;
}

export interface ChangePasswordErrors {
  form?: ErrorMessageKey;
  fields?: Partial<Record<keyof ChangePasswordValues, ErrorMessageKey>>;
}

type Checked =
  { ok: true; request: ChangePasswordRequest } | { ok: false; errors: ChangePasswordErrors };

export function checkPasswordChange(values: ChangePasswordValues): Checked {
  const { currentPassword, newPassword, confirmation } = values;
  const fields: NonNullable<ChangePasswordErrors['fields']> = {};
  if (currentPassword === '') fields.currentPassword = 'passwordRequired';
  if (newPassword === '') fields.newPassword = 'passwordRequired';
  else if (Array.from(newPassword).length < PASSWORD_MIN_CHARACTERS) {
    fields.newPassword = 'passwordTooShort';
  } else if (newPassword === currentPassword) fields.newPassword = 'passwordSame';
  else if (newPassword !== confirmation) fields.confirmation = 'passwordMismatch';
  if (Object.keys(fields).length > 0) return { ok: false, errors: { fields } };

  const parsed = changePasswordRequestSchema.safeParse({ currentPassword, newPassword });
  if (parsed.success) return { ok: true, request: parsed.data };
  // The only rule left is the maximum length, of either one.
  const field = parsed.error.issues[0]?.path[0];
  return {
    ok: false,
    errors: {
      fields: {
        [field === 'currentPassword' ? 'currentPassword' : 'newPassword']: 'passwordTooLong',
      },
    },
  };
}

export function toPasswordChangeErrors(failure: ApiFailure): ChangePasswordErrors {
  if (failure.code === 'INVALID_CREDENTIALS') {
    return { fields: { currentPassword: 'currentPasswordWrong' } };
  }
  if (failure.code === 'PASSWORD_TOO_SHORT' || failure.code === 'PASSWORD_BREACHED') {
    return { fields: { newPassword: failure.messageKey } };
  }
  return { form: failure.messageKey };
}
