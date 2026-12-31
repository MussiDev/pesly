import type { ProfileResponse, UpdateProfileRequest } from '@pesly/shared';
import type { ProfileFormValues } from './components/profile-form';

/** People write phones with spaces, dashes and brackets; only the sign and the digits are kept. */
const PHONE_SEPARATORS = /[\s().-]/g;

/** What differs from the saved profile, not validated yet; an emptied detail is cleared. */
export function profileChanges(
  profile: Pick<ProfileResponse, 'displayName' | 'phone' | 'birthDate' | 'country'>,
  values: ProfileFormValues,
): UpdateProfileRequest {
  const changes: UpdateProfileRequest = {};
  const details = {
    phone: values.phone.replace(PHONE_SEPARATORS, '') || null,
    birthDate: values.birthDate || null,
    country: values.country || null,
  };
  if (details.phone !== (profile.phone ?? null)) changes.phone = details.phone;
  if (details.birthDate !== (profile.birthDate ?? null)) changes.birthDate = details.birthDate;
  if (details.country !== (profile.country ?? null)) changes.country = details.country;

  const name = values.displayName.trim();
  // An account that never had a name can save its other details without choosing one.
  const stillUnnamed =
    name === '' && profile.displayName === null && Object.keys(changes).length > 0;
  if (name !== profile.displayName && !stillUnnamed) changes.displayName = values.displayName;
  return changes;
}
