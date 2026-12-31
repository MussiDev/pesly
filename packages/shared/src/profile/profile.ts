import { z } from 'zod';
import { emailInputSchema } from '../auth/credentials';
import { LANGUAGE_VALUES } from '../auth/sign-in';
import { calendarDateSchema } from '../credit-cards/credit-card';
import { rateTypeSchema } from '../rate-types';
import { COUNTRY_CODES } from './countries';
import { ianaTimeZoneSchema } from './time-zone';

export const DISPLAY_NAME_MAX_CODE_POINTS = 50;
/**
 * Raw UTF-16 cap checked before counting code points, so an oversized string is not iterated.
 * A code point takes at most 2 UTF-16 units, so 50 code points fit in 100; 200 is a generous guard.
 */
const DISPLAY_NAME_MAX_UTF16_LENGTH = 200;

export const DISPLAY_CURRENCY_VALUES = ['ARS', 'USD'] as const;

export const displayNameSchema = z
  .string()
  .trim()
  .max(DISPLAY_NAME_MAX_UTF16_LENGTH)
  .refine((value) => !value.includes('\u0000'), { message: 'must not contain a NUL character' })
  .refine(
    (value) => {
      const length = Array.from(value).length;
      return length >= 1 && length <= DISPLAY_NAME_MAX_CODE_POINTS;
    },
    { message: `must be between 1 and ${DISPLAY_NAME_MAX_CODE_POINTS} characters` },
  );

/** International format: `+`, country code and number, digits only. */
export const phoneSchema = z.string().regex(/^\+[1-9][0-9]{7,14}$/);

const EARLIEST_BIRTH_DATE = '1900-01-01';

/** A past calendar date; compared with the UTC day, which is never behind Argentina's. */
export const birthDateSchema = calendarDateSchema.refine(
  (value) => value >= EARLIEST_BIRTH_DATE && value <= new Date().toISOString().slice(0, 10),
  { message: 'must be a past date' },
);

export const countrySchema = z
  .string()
  .refine((value) => COUNTRY_CODES.includes(value), { message: 'must be an ISO 3166-1 code' });

export const updateProfileRequestSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    // Only so the API can reject a different address (FR-03); it is never applied.
    email: emailInputSchema.optional(),
    defaultRateType: rateTypeSchema.optional(),
    displayCurrency: z.enum(DISPLAY_CURRENCY_VALUES).optional(),
    timeZone: ianaTimeZoneSchema.optional(),
    language: z.enum(LANGUAGE_VALUES).optional(),
    // Optional personal details: null clears one.
    phone: phoneSchema.nullable().optional(),
    birthDate: birthDateSchema.nullable().optional(),
    country: countrySchema.nullable().optional(),
  })
  .refine(
    (value) =>
      value.displayName !== undefined ||
      value.defaultRateType !== undefined ||
      value.displayCurrency !== undefined ||
      value.timeZone !== undefined ||
      value.language !== undefined ||
      value.phone !== undefined ||
      value.birthDate !== undefined ||
      value.country !== undefined,
    { message: 'at least one changeable field is required' },
  );

export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;

export const profileResponseSchema = z.object({
  displayName: z.string().nullable(),
  email: z.string(),
  // Left out by an API older than these fields.
  phone: z.string().nullish(),
  birthDate: z.string().nullish(),
  country: z.string().nullish(),
  twoFactorEnabled: z.boolean(),
  // How the account proves itself to delete: with a password, or by signing in again with Google.
  deletionReauth: z.enum(['password', 'google']),
  preferences: z.object({
    defaultRateType: rateTypeSchema,
    displayCurrency: z.enum(DISPLAY_CURRENCY_VALUES),
    // Plain string: registration can have stored a zone the strict request check would refuse,
    // and reading the profile must not fail for that user.
    timeZone: z.string(),
    language: z.enum(LANGUAGE_VALUES),
  }),
});

export type ProfileResponse = z.infer<typeof profileResponseSchema>;
