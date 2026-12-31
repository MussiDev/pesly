import { RATE_TYPES } from '@pesly/shared';
import { sql, type SQL } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
  type PgDatabase,
} from 'drizzle-orm/pg-core';
import type { NodePgQueryResultHKT } from 'drizzle-orm/node-postgres';
import { DISPLAY_CURRENCIES, LANGUAGES } from '../../domain/account-defaults';
import { OAUTH_STATE_PURPOSES } from '../../application/ports/oauth-state-repository';
import { ATTEMPT_KINDS } from '../../application/ports/attempt-limiter';
import { OUTBOX_EMAIL_KINDS } from '../../application/ports/email-sender';
import { ONE_TIME_TOKEN_PURPOSES } from '../../application/ports/one-time-token-repository';
import { SIGN_IN_VIAS } from '../../application/ports/sign-in-challenge-repository';
import { IDENTITY_PROVIDERS } from '../../application/ports/user-identity-repository';

/** The database or an open transaction: repositories accept either so use cases can compose them. */
export type IdentityDb = PgDatabase<NodePgQueryResultHKT>;

/** What an outbox row carries besides its columns: never a token or any other secret (R-05). */
export interface OutboxPayload {
  userId: string | null;
}

/**
 * `column in ('a', 'b')` for check constraints. Values are inlined as literals because drizzle-kit
 * cannot bind parameters in DDL; they come from compile-time constants, never from input.
 */
function oneOf(column: AnyPgColumn, values: readonly string[]): SQL {
  const literals = values.map((value) => `'${value.replaceAll("'", "''")}'`).join(', ');
  return sql`${column} in (${sql.raw(literals)})`;
}

const timestamptz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull().unique(),
    /** Null for accounts created through Google that never set a password. */
    passwordHash: text('password_hash'),
    emailVerifiedAt: timestamptz('email_verified_at'),
    defaultRateType: text('default_rate_type', { enum: RATE_TYPES }).notNull().default('mep'),
    displayCurrency: text('display_currency', { enum: DISPLAY_CURRENCIES })
      .notNull()
      .default('ARS'),
    timeZone: text('time_zone').notNull(),
    language: text('language', { enum: LANGUAGES }).notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    /** Bumped by every password change; sessions created with an older value are dead (AC-10). */
    credentialsVersion: integer('credentials_version').notNull().default(0),
    passwordChangedAt: timestamptz('password_changed_at'),
    /** Null until the user sets one; 1 to 50 characters (PRD 01d). */
    displayName: text('display_name'),
    /** Personal details the user may add; each one is optional and only shown back to them. */
    phone: text('phone'),
    birthDate: date('birth_date', { mode: 'string' }),
    /** ISO 3166-1 alpha-2. */
    country: text('country'),
  },
  (table) => [
    check('users_default_rate_type_check', oneOf(table.defaultRateType, RATE_TYPES)),
    check('users_display_currency_check', oneOf(table.displayCurrency, DISPLAY_CURRENCIES)),
    check('users_language_check', oneOf(table.language, LANGUAGES)),
    check(
      'users_phone_check',
      sql`${table.phone} is null or ${table.phone} ~ '^\\+[1-9][0-9]{7,14}$'`,
    ),
    check('users_country_check', sql`${table.country} is null or ${table.country} ~ '^[A-Z]{2}$'`),
    check(
      'users_display_name_check',
      sql`${table.displayName} is null or char_length(${table.displayName}) between 1 and 50`,
    ),
  ],
);

export const oneTimeTokens = pgTable(
  'one_time_tokens',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: text('purpose', { enum: ONE_TIME_TOKEN_PURPOSES }).notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamptz('expires_at').notNull(),
    usedAt: timestamptz('used_at'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    check('one_time_tokens_purpose_check', oneOf(table.purpose, ONE_TIME_TOKEN_PURPOSES)),
    index('one_time_tokens_user_id_purpose_idx').on(table.userId, table.purpose),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    familyId: uuid('family_id').notNull(),
    refreshTokenHash: text('refresh_token_hash').notNull().unique(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    lastUsedAt: timestamptz('last_used_at').notNull(),
    revokedAt: timestamptz('revoked_at'),
    replacedBy: uuid('replaced_by'),
    /** What the browser called itself at sign-in, cut short; only its owner reads it back. */
    userAgent: text('user_agent'),
    /** The user's credentials version when the session (or its family's first one) was created. */
    credentialsVersion: integer('credentials_version').notNull().default(0),
  },
  (table) => [
    check(
      'sessions_user_agent_length_check',
      sql`${table.userAgent} is null or char_length(${table.userAgent}) <= 300`,
    ),
    index('sessions_user_id_idx').on(table.userId),
    index('sessions_family_id_idx').on(table.familyId),
  ],
);

export const authAttempts = pgTable(
  'auth_attempts',
  {
    key: text('key').notNull(),
    kind: text('kind', { enum: ATTEMPT_KINDS }).notNull(),
    windowStart: timestamptz('window_start').notNull(),
    count: integer('count').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.kind, table.key, table.windowStart] }),
    check('auth_attempts_kind_check', oneOf(table.kind, ATTEMPT_KINDS)),
    // The primary key leads with `kind`, so the worker's purge by age needs its own index.
    index('auth_attempts_window_start_idx').on(table.windowStart),
  ],
);

export const emailOutbox = pgTable(
  'email_outbox',
  {
    id: uuid('id').primaryKey(),
    kind: text('kind', { enum: OUTBOX_EMAIL_KINDS }).notNull(),
    toEmail: text('to_email'),
    language: text('language', { enum: LANGUAGES }).notNull(),
    payload: jsonb('payload').$type<OutboxPayload>().notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    sentAt: timestamptz('sent_at'),
    attempts: integer('attempts').notNull().default(0),
    /** When a failed row may be tried again; null means due now. Shared by every worker. */
    nextAttemptAt: timestamptz('next_attempt_at'),
  },
  (table) => [
    check('email_outbox_kind_check', oneOf(table.kind, OUTBOX_EMAIL_KINDS)),
    check('email_outbox_language_check', oneOf(table.language, LANGUAGES)),
    // Workers poll pending rows oldest first.
    index('email_outbox_pending_idx')
      .on(table.createdAt)
      .where(sql`${table.sentAt} is null`),
    // Account deletion removes a user's rows by user id and by address while holding the user's
    // lock; without these indexes that cleanup would scan the whole outbox.
    index('email_outbox_payload_user_id_idx').on(sql`(${table.payload}->>'userId')`),
    index('email_outbox_to_email_idx')
      .on(table.toEmail)
      .where(sql`${table.toEmail} is not null`),
  ],
);

export const USER_IDENTITIES_PROVIDER_SUBJECT_UNIQUE = 'user_identities_provider_subject_unique';
export const USER_IDENTITIES_USER_ID_PROVIDER_UNIQUE = 'user_identities_user_id_provider_unique';

export const userIdentities = pgTable(
  'user_identities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider', { enum: IDENTITY_PROVIDERS }).notNull(),
    subject: text('subject').notNull(),
    emailAuthoritative: boolean('email_authoritative').notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    check('user_identities_provider_check', oneOf(table.provider, IDENTITY_PROVIDERS)),
    unique(USER_IDENTITIES_PROVIDER_SUBJECT_UNIQUE).on(table.provider, table.subject),
    unique(USER_IDENTITIES_USER_ID_PROVIDER_UNIQUE).on(table.userId, table.provider),
  ],
);

export const oauthStates = pgTable(
  'oauth_states',
  {
    stateHash: text('state_hash').primaryKey(),
    bindingHash: text('binding_hash').notNull(),
    nonceHash: text('nonce_hash').notNull(),
    /** Plaintext: it must reach the token endpoint. Alone it grants nothing; the row lives 10 min. */
    codeVerifier: text('code_verifier').notNull(),
    timeZone: text('time_zone').notNull(),
    language: text('language', { enum: LANGUAGES }).notNull(),
    /** What the flow is for; existing rows are sign-in flows. */
    purpose: text('purpose', { enum: OAUTH_STATE_PURPOSES }).notNull().default('sign_in'),
    /** Only for `delete_account`: the user who started the re-authentication. */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    /** Only for `delete_account`; no foreign key because `sessions.family_id` is not unique. */
    sessionFamilyId: uuid('session_family_id'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    expiresAt: timestamptz('expires_at').notNull(),
  },
  (table) => [
    check('oauth_states_language_check', oneOf(table.language, LANGUAGES)),
    check('oauth_states_purpose_check', oneOf(table.purpose, OAUTH_STATE_PURPOSES)),
    check(
      'oauth_states_delete_account_binding_check',
      sql`${table.purpose} <> 'delete_account' or (${table.userId} is not null and ${table.sessionFamilyId} is not null)`,
    ),
    check(
      'oauth_states_sign_in_unbound_check',
      sql`${table.purpose} <> 'sign_in' or (${table.userId} is null and ${table.sessionFamilyId} is null)`,
    ),
    index('oauth_states_expires_at_idx').on(table.expiresAt),
  ],
);

export const deletionGrants = pgTable(
  'deletion_grants',
  {
    /** SHA-256 of the token in the grant cookie; the token itself is never stored. */
    tokenHash: text('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sessionFamilyId: uuid('session_family_id').notNull(),
    credentialsVersion: integer('credentials_version').notNull(),
    expiresAt: timestamptz('expires_at').notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('deletion_grants_user_id_idx').on(table.userId),
    index('deletion_grants_expires_at_idx').on(table.expiresAt),
  ],
);

export const userTwoFactor = pgTable('user_two_factor', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** AES-256-GCM sealed with the user id as associated data (threat R-42); never in plaintext. */
  secretSealed: text('secret_sealed').notNull(),
  /** Null while the setup waits for its first code. */
  enabledAt: timestamptz('enabled_at'),
  /** A TOTP step (unix seconds / 30), far below 2^53, so it is read as a number. */
  lastUsedStep: bigint('last_used_step', { mode: 'number' }).notNull().default(0),
  createdAt: timestamptz('created_at').notNull().defaultNow(),
});

export const recoveryCodes = pgTable(
  'recovery_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Argon2id hash of the normalized code (NFR-02). */
    codeHash: text('code_hash').notNull(),
    usedAt: timestamptz('used_at'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [index('recovery_codes_user_id_idx').on(table.userId)],
);

export const signInChallenges = pgTable(
  'sign_in_challenges',
  {
    /** SHA-256 of the token in the challenge cookie; the token itself is never stored (R-43). */
    tokenHash: text('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    credentialsVersion: integer('credentials_version').notNull(),
    via: text('via', { enum: SIGN_IN_VIAS }).notNull(),
    language: text('language', { enum: LANGUAGES }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamptz('expires_at').notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    check('sign_in_challenges_via_check', oneOf(table.via, SIGN_IN_VIAS)),
    check('sign_in_challenges_language_check', oneOf(table.language, LANGUAGES)),
    index('sign_in_challenges_expires_at_idx').on(table.expiresAt),
    index('sign_in_challenges_user_id_idx').on(table.userId),
  ],
);
