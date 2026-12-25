import {
  MOVEMENT_AMOUNT_MAX_MINOR_UNITS,
  MOVEMENT_NOTE_MAX_LENGTH,
  MOVEMENT_RATE_SOURCES,
  MOVEMENT_TYPES,
  RATE_MAX_SCALED,
  RATE_TYPES,
} from '@pesly/shared';
import { sql, type SQL } from 'drizzle-orm';
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { WRITE_LIMIT_BUCKETS } from '../../application/ports/movement-write-limiter';
import { accounts, categories, users } from './foreign-relations';

/**
 * `column in ('a', 'b')` for check constraints. Values are inlined as literals because drizzle-kit
 * cannot bind parameters in DDL; they come from compile-time constants, never from input.
 */
function oneOf(column: AnyPgColumn, values: readonly string[]): SQL {
  const literals = values.map((value) => `'${value.replaceAll("'", "''")}'`).join(', ');
  return sql`${column} in (${sql.raw(literals)})`;
}

const timestamptz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

/** Inlined in the DDL, so they are literals built from the shared constants, not input. */
const AMOUNT_MAX_LITERAL = sql.raw(MOVEMENT_AMOUNT_MAX_MINOR_UNITS.toString());
const RATE_MAX_LITERAL = sql.raw(RATE_MAX_SCALED.toString());

/**
 * Expenses, income, transfers and exchanges, one row each. The account, destination and category
 * keys are composite so that the database also enforces the owner of the accounts and that the
 * category kind equals the movement type. A transfer or exchange has no category (a null column
 * skips a MATCH SIMPLE key), a destination account and amount, and only an exchange has a rate.
 */
export const movements = pgTable(
  'movements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type', { enum: MOVEMENT_TYPES }).notNull(),
    accountId: uuid('account_id').notNull(),
    /** Null for transfers and exchanges. */
    categoryId: uuid('category_id'),
    /** Positive minor units of the (source) account's currency. */
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    /** The UTC instant; screens show it in the user's time zone. */
    occurredAt: timestamptz('occurred_at').notNull(),
    note: text('note'),
    /**
     * ARS per USD scaled by 10,000, frozen when the movement is recorded; never joined to
     * exchange_rates. Null for transfers; implied by the two amounts for exchanges.
     */
    rate: bigint('rate', { mode: 'bigint' }),
    rateSource: text('rate_source', { enum: MOVEMENT_RATE_SOURCES }),
    rateType: text('rate_type', { enum: RATE_TYPES }),
    /** The receiving account of a transfer or exchange; null for expenses and income. */
    destinationAccountId: uuid('destination_account_id'),
    /** Minor units of the destination account's currency; equals `amount` for a transfer. */
    destinationAmount: bigint('destination_amount', { mode: 'bigint' }),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'movements_account_owner_fk',
      columns: [table.accountId, table.ownerId],
      foreignColumns: [accounts.id, accounts.ownerId],
    }).onDelete('restrict'),
    foreignKey({
      name: 'movements_category_owner_kind_fk',
      columns: [table.categoryId, table.ownerId, table.type],
      foreignColumns: [categories.id, categories.ownerId, categories.kind],
    }).onDelete('restrict'),
    foreignKey({
      name: 'movements_destination_owner_fk',
      columns: [table.destinationAccountId, table.ownerId],
      foreignColumns: [accounts.id, accounts.ownerId],
    }).onDelete('restrict'),
    check('movements_type_check', oneOf(table.type, MOVEMENT_TYPES)),
    // An adjustment is signed (a correction up or down) and never zero; every other type is positive.
    check(
      'movements_amount_range_check',
      sql`(${table.type} = 'adjustment' and ${table.amount} <> 0 and abs(${table.amount}) <= ${AMOUNT_MAX_LITERAL}) or (${table.type} <> 'adjustment' and ${table.amount} between 1 and ${AMOUNT_MAX_LITERAL})`,
    ),
    check(
      'movements_occurred_at_check',
      sql`${table.occurredAt} >= '1970-01-01T00:00:00Z'::timestamptz`,
    ),
    check(
      'movements_note_length_check',
      sql`char_length(${table.note}) <= ${sql.raw(String(MOVEMENT_NOTE_MAX_LENGTH))}`,
    ),
    check('movements_rate_range_check', sql`${table.rate} between 1 and ${RATE_MAX_LITERAL}`),
    check(
      'movements_destination_amount_range_check',
      sql`${table.destinationAmount} between 1 and ${AMOUNT_MAX_LITERAL}`,
    ),
    check(
      'movements_destination_differs_check',
      sql`${table.destinationAccountId} <> ${table.accountId}`,
    ),
    // The four allowed shapes; the currencies of the two accounts are checked by the use case.
    // A check passes on null, so each column a shape relies on is also guarded with `is not null`.
    check(
      'movements_shape_check',
      sql`(${table.type} in ('expense', 'income') and ${table.categoryId} is not null and ${table.rate} is not null and ${table.rateSource} is not null and ${table.rateSource} in ('automatic', 'manual') and ${table.destinationAccountId} is null and ${table.destinationAmount} is null) or (${table.type} = 'transfer' and ${table.categoryId} is null and ${table.destinationAccountId} is not null and ${table.destinationAmount} is not null and ${table.destinationAmount} = ${table.amount} and ${table.rate} is null and ${table.rateSource} is null and ${table.rateType} is null) or (${table.type} = 'exchange' and ${table.categoryId} is null and ${table.destinationAccountId} is not null and ${table.destinationAmount} is not null and ${table.rate} is not null and ${table.rateSource} is not null and ${table.rateSource} = 'implied' and ${table.rateType} is null) or (${table.type} = 'adjustment' and ${table.categoryId} is null and ${table.rate} is null and ${table.rateSource} is null and ${table.rateType} is null and ${table.destinationAccountId} is null and ${table.destinationAmount} is null)`,
    ),
    check('movements_rate_source_check', oneOf(table.rateSource, MOVEMENT_RATE_SOURCES)),
    // A null rate type passes (a check on null is not violated); the pairing check below ties it to the source.
    check('movements_rate_type_check', oneOf(table.rateType, RATE_TYPES)),
    // An automatic rate names the rate type it was read from; a manual one has none.
    check(
      'movements_rate_source_type_check',
      sql`(${table.rateSource} = 'automatic') = (${table.rateType} is not null)`,
    ),
    // The target of the composite key of movement_tags.
    unique('movements_id_owner_unique').on(table.id, table.ownerId),
    index('movements_owner_date_idx').on(table.ownerId, table.occurredAt.desc(), table.id.desc()),
    index('movements_owner_account_date_idx').on(
      table.ownerId,
      table.accountId,
      table.occurredAt.desc(),
      table.id.desc(),
    ),
    index('movements_owner_category_date_idx').on(
      table.ownerId,
      table.categoryId,
      table.occurredAt.desc(),
      table.id.desc(),
    ),
    index('movements_account_idx').on(table.accountId),
    index('movements_category_idx').on(table.categoryId),
    index('movements_destination_idx').on(table.destinationAccountId),
  ],
);

export const CARD_STATEMENT_LINK_KINDS = ['purchase', 'refund', 'payment'] as const;

/**
 * The card statement a movement belongs to, when it is known: the one a bank file billed it on, or
 * the one a payment pays. A movement without a row is placed by its day (a purchase) or covers the
 * oldest debt (a payment). `card_id` has no foreign key on purpose: the row goes with its movement,
 * and a card cannot be deleted while it has movements.
 */
export const movementCardStatements = pgTable(
  'movement_card_statements',
  {
    movementId: uuid('movement_id').primaryKey(),
    ownerId: uuid('owner_id').notNull(),
    cardId: uuid('card_id').notNull(),
    /** The statement's month, `YYYY-MM`. */
    period: text('period').notNull(),
    kind: text('kind', { enum: CARD_STATEMENT_LINK_KINDS }).notNull(),
  },
  (table) => [
    foreignKey({
      name: 'movement_card_statements_movement_owner_fk',
      columns: [table.movementId, table.ownerId],
      foreignColumns: [movements.id, movements.ownerId],
    }).onDelete('cascade'),
    check(
      'movement_card_statements_period_check',
      sql`${table.period} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`,
    ),
    check('movement_card_statements_kind_check', oneOf(table.kind, CARD_STATEMENT_LINK_KINDS)),
    index('movement_card_statements_owner_card_idx').on(table.ownerId, table.cardId),
  ],
);

/**
 * Fixed-window counters of creations per user and bucket (manual, or carrying a device id); at most
 * two rows per user and bucket (D8). A row written before buckets existed reads as `manual`.
 */
export const movementRateLimits = pgTable(
  'movement_rate_limits',
  {
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bucket: text('bucket', { enum: WRITE_LIMIT_BUCKETS }).notNull().default('manual'),
    windowStart: timestamptz('window_start').notNull(),
    count: integer('count').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ownerId, table.bucket, table.windowStart] }),
    check('movement_rate_limits_count_check', sql`${table.count} >= 0`),
    check('movement_rate_limits_bucket_check', oneOf(table.bucket, WRITE_LIMIT_BUCKETS)),
  ],
);

// drizzle.config.ts only globs this file, so the tag relations are re-exported from here.
export { movementTags, tags } from './tags-schema';
