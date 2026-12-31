import type { RateType } from '@pesly/shared';
import type { DisplayCurrency, Language } from '../../domain/account-defaults';

export interface Profile {
  userId: string;
  /** Always lower-cased. */
  email: string;
  displayName: string | null;
  phone: string | null;
  /** `YYYY-MM-DD`. */
  birthDate: string | null;
  /** ISO 3166-1 alpha-2. */
  country: string | null;
  /** Whether the account has a password; the hash itself never leaves the repository. */
  hasPassword: boolean;
  defaultRateType: RateType;
  displayCurrency: DisplayCurrency;
  timeZone: string;
  language: Language;
}

/** The profile fields a user may change; fields left out are untouched. */
export interface ProfileChanges {
  displayName?: string;
  defaultRateType?: RateType;
  displayCurrency?: DisplayCurrency;
  timeZone?: string;
  language?: Language;
  /** Null clears the detail. */
  phone?: string | null;
  birthDate?: string | null;
  country?: string | null;
}

export interface ProfileRepository {
  /** Resolves null for an unknown user. The password hash never leaves the repository. */
  findByUserId(userId: string): Promise<Profile | null>;
  /**
   * Applies `changes` in one statement and resolves the updated profile; resolves null, writing
   * nothing, when no user has that id.
   */
  update(userId: string, changes: ProfileChanges): Promise<Profile | null>;
}
