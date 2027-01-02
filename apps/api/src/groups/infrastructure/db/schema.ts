import { CATEGORY_COLORS, RATE_TYPES, type CategoryIcon } from '@pesly/shared';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { accounts, installments, movements, users } from './foreign-relations';

const timestamptz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

const RATE_TYPE_LITERALS = sql.raw(RATE_TYPES.map((type) => `'${type}'`).join(', '));

export const groups = pgTable(
  'groups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    defaultRateType: text('default_rate_type', { enum: RATE_TYPES }).notNull(),
    // `equal` stores no rows in group_default_split_shares (spec D8).
    defaultSplitMode: text('default_split_mode', { enum: ['equal', 'percentage'] })
      .notNull()
      .default('equal'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (table) => [
    // Mirrors the request validation (1 to 50 characters) as defence in depth.
    check('groups_name_length_check', sql`char_length(${table.name}) between 1 and 50`),
    check(
      'groups_default_rate_type_check',
      sql`${table.defaultRateType} in (${RATE_TYPE_LITERALS})`,
    ),
    check(
      'groups_default_split_mode_check',
      sql`${table.defaultSplitMode} in ('equal', 'percentage')`,
    ),
  ],
);

/**
 * A registered member has `user_id`; a ghost has only `display_name`. The member keeps its `id`
 * and `joined_at` when a ghost is claimed (spec D2).
 */
export const groupMembers = pgTable(
  'group_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    // Restrict: account erasure converts the membership first (spec D10).
    userId: uuid('user_id').references(() => users.id, { onDelete: 'restrict' }),
    displayName: text('display_name'),
    role: text('role', { enum: ['admin', 'member'] })
      .notNull()
      .default('member'),
    joinedAt: timestamptz('joined_at').notNull().defaultNow(),
    // Soft leave or removal: the row stays so expenses, settlements and the log keep their member.
    leftAt: timestamptz('left_at'),
  },
  (table) => [
    check(
      'group_members_display_name_length_check',
      sql`${table.displayName} is null or char_length(${table.displayName}) between 1 and 50`,
    ),
    check('group_members_role_check', sql`${table.role} in ('admin', 'member')`),
    check(
      'group_members_user_or_name_check',
      sql`${table.userId} is not null or ${table.displayName} is not null`,
    ),
    check(
      'group_members_not_both_check',
      sql`${table.userId} is null or ${table.displayName} is null`,
    ),
    // A ghost cannot be an admin (spec D2).
    check(
      'group_members_admin_registered_check',
      sql`${table.role} = 'member' or ${table.userId} is not null`,
    ),
    // The target of the composite keys of invitations and claim links.
    unique('group_members_id_group_unique').on(table.id, table.groupId),
    uniqueIndex('group_members_group_user_unique')
      .on(table.groupId, table.userId)
      .where(sql`${table.userId} is not null and ${table.leftAt} is null`),
    index('group_members_group_active_idx')
      .on(table.groupId)
      .where(sql`${table.leftAt} is null`),
    index('group_members_user_idx').on(table.userId),
    index('group_members_group_joined_idx').on(table.groupId, table.joinedAt, table.id),
  ],
);

/** Only the SHA-256 of the token is stored (spec D3). One row per creating member (spec D16). */
export const groupInvitations = pgTable(
  'group_invitations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    createdByMemberId: uuid('created_by_member_id').notNull(),
    expiresAt: timestamptz('expires_at').notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    unique('group_invitations_token_hash_unique').on(table.tokenHash),
    unique('group_invitations_created_by_member_unique').on(table.createdByMemberId),
    foreignKey({
      name: 'group_invitations_creator_group_fk',
      columns: [table.createdByMemberId, table.groupId],
      foreignColumns: [groupMembers.id, groupMembers.groupId],
    }).onDelete('cascade'),
    index('group_invitations_group_idx').on(table.groupId),
  ],
);

/** A single-use link to claim a ghost member; at most one unused link per ghost (spec D5). */
export const groupClaimLinks = pgTable(
  'group_claim_links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id').notNull(),
    tokenHash: text('token_hash').notNull(),
    usedAt: timestamptz('used_at'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    unique('group_claim_links_token_hash_unique').on(table.tokenHash),
    foreignKey({
      name: 'group_claim_links_member_group_fk',
      columns: [table.memberId, table.groupId],
      foreignColumns: [groupMembers.id, groupMembers.groupId],
    }).onDelete('cascade'),
    uniqueIndex('group_claim_links_member_unused_unique')
      .on(table.memberId)
      .where(sql`${table.usedAt} is null`),
  ],
);

/** The group's own expense categories: top level, expense only, archived and never deleted (D8). */
export const groupCategories = pgTable(
  'group_categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    /** Set for defaults and kept after a rename. */
    defaultKey: text('default_key'),
    /** Null while a default is untouched: the client then shows the translated default name. */
    name: text('name'),
    icon: text('icon').$type<CategoryIcon>().notNull(),
    color: text('color', { enum: CATEGORY_COLORS }).notNull(),
    archivedAt: timestamptz('archived_at'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (table) => [
    check(
      'group_categories_default_key_length_check',
      sql`${table.defaultKey} is null or char_length(${table.defaultKey}) between 1 and 60`,
    ),
    check(
      'group_categories_name_length_check',
      sql`${table.name} is null or char_length(${table.name}) between 1 and 50`,
    ),
    check(
      'group_categories_key_or_name_check',
      sql`${table.defaultKey} is not null or ${table.name} is not null`,
    ),
    check('group_categories_icon_length_check', sql`char_length(${table.icon}) between 1 and 40`),
    check('group_categories_color_length_check', sql`char_length(${table.color}) between 1 and 40`),
    uniqueIndex('group_categories_group_default_key_unique')
      .on(table.groupId, table.defaultKey)
      .where(sql`${table.defaultKey} is not null`),
    // Custom names only: an untouched default stores no name, and the application checks its
    // translations.
    uniqueIndex('group_categories_group_name_unique')
      .on(table.groupId, sql`lower(${table.name})`)
      .where(sql`${table.name} is not null`),
    index('group_categories_group_created_idx').on(table.groupId, table.createdAt, table.id),
  ],
);

/**
 * Amounts are minor units (bigint). Payer and creator are members of the same group through the
 * composite keys, so an expense never points at another group's member (spec D1, D14). Members
 * with expenses, shares or log entries cannot be deleted, so a group with expenses is not deleted.
 */
export const groupExpenses = pgTable(
  'group_expenses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    payerMemberId: uuid('payer_member_id').notNull(),
    createdByMemberId: uuid('created_by_member_id').notNull(),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    currency: text('currency', { enum: ['ARS', 'USD'] }).notNull(),
    occurredAt: timestamptz('occurred_at').notNull(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => groupCategories.id),
    description: text('description').notNull(),
    splitMode: text('split_mode', { enum: ['equal', 'percentage', 'exact'] }).notNull(),
    // Set null so account erasure (PRD 01f) does not fail on the movement (spec D6).
    payerMovementId: uuid('payer_movement_id').references(() => movements.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    // Optimistic concurrency counter: every change names the version it was based on (spec 04e D1).
    version: integer('version').notNull().default(1),
    // True only when the expense adopted an existing movement (spec 05i D5): deleting it keeps the movement.
    adoptedMovement: boolean('adopted_movement').notNull().default(false),
    // The card installment this expense was sent from. The purchase already counts as the payer's
    // spending, so such an expense never has a payer movement too.
    installmentPurchaseId: uuid('installment_purchase_id'),
    installmentNumber: smallint('installment_number'),
  },
  (table) => [
    check('group_expenses_version_check', sql`${table.version} >= 1`),
    check('group_expenses_amount_check', sql`${table.amount} > 0`),
    check('group_expenses_currency_check', sql`${table.currency} in ('ARS', 'USD')`),
    check(
      'group_expenses_description_length_check',
      sql`char_length(${table.description}) between 1 and 200`,
    ),
    check(
      'group_expenses_split_mode_check',
      sql`${table.splitMode} in ('equal', 'percentage', 'exact')`,
    ),
    unique('group_expenses_id_group_unique').on(table.id, table.groupId),
    foreignKey({
      name: 'group_expenses_payer_group_fk',
      columns: [table.payerMemberId, table.groupId],
      foreignColumns: [groupMembers.id, groupMembers.groupId],
    }).onDelete('restrict'),
    foreignKey({
      name: 'group_expenses_creator_group_fk',
      columns: [table.createdByMemberId, table.groupId],
      foreignColumns: [groupMembers.id, groupMembers.groupId],
    }).onDelete('restrict'),
    index('group_expenses_group_occurred_idx').on(
      table.groupId,
      table.occurredAt.desc(),
      table.id.desc(),
    ),
    index('group_expenses_payer_idx').on(table.payerMemberId),
    check(
      'group_expenses_installment_check',
      sql`(${table.installmentPurchaseId} is null) = (${table.installmentNumber} is null) and (${table.installmentPurchaseId} is null or ${table.payerMovementId} is null)`,
    ),
    foreignKey({
      name: 'group_expenses_installment_fk',
      columns: [table.installmentPurchaseId, table.installmentNumber],
      foreignColumns: [installments.purchaseId, installments.number],
    }).onDelete('set null'),
    // An installment is sent once.
    uniqueIndex('group_expenses_installment_unique')
      .on(table.installmentPurchaseId, table.installmentNumber)
      .where(sql`${table.installmentPurchaseId} is not null`),
    // One expense per movement; also serves the `not exists` probe that leaves a payer movement out
    // of the budgets' personal spending (spec 05i D2).
    uniqueIndex('group_expenses_payer_movement_unique')
      .on(table.payerMovementId)
      .where(sql`${table.payerMovementId} is not null`),
  ],
);

/** One row per member of the split; `basis_points` is kept only for percentage splits (spec D2). */
export const groupExpenseShares = pgTable(
  'group_expense_shares',
  {
    expenseId: uuid('expense_id').notNull(),
    memberId: uuid('member_id').notNull(),
    groupId: uuid('group_id').notNull(),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    basisPoints: integer('basis_points'),
  },
  (table) => [
    primaryKey({ name: 'group_expense_shares_pkey', columns: [table.expenseId, table.memberId] }),
    check('group_expense_shares_amount_check', sql`${table.amount} >= 0`),
    check(
      'group_expense_shares_basis_points_check',
      sql`${table.basisPoints} is null or ${table.basisPoints} between 0 and 10000`,
    ),
    foreignKey({
      name: 'group_expense_shares_expense_group_fk',
      columns: [table.expenseId, table.groupId],
      foreignColumns: [groupExpenses.id, groupExpenses.groupId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'group_expense_shares_member_group_fk',
      columns: [table.memberId, table.groupId],
      foreignColumns: [groupMembers.id, groupMembers.groupId],
    }).onDelete('restrict'),
    index('group_expense_shares_member_idx').on(table.memberId, table.expenseId),
  ],
);

/** The percentage default split of a group; an `equal` default stores no rows (spec D8). */
export const groupDefaultSplitShares = pgTable(
  'group_default_split_shares',
  {
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id').notNull(),
    basisPoints: integer('basis_points').notNull(),
  },
  (table) => [
    primaryKey({
      name: 'group_default_split_shares_pkey',
      columns: [table.groupId, table.memberId],
    }),
    check(
      'group_default_split_shares_basis_points_check',
      sql`${table.basisPoints} between 0 and 10000`,
    ),
    foreignKey({
      name: 'group_default_split_shares_member_group_fk',
      columns: [table.memberId, table.groupId],
      foreignColumns: [groupMembers.id, groupMembers.groupId],
    }).onDelete('cascade'),
  ],
);

const GROUP_ACTIVITY_ACTIONS = [
  'expense_created',
  'expense_updated',
  'expense_deleted',
  'settlement_created',
  'settlement_updated',
  'settlement_deleted',
] as const;

/** Written in the expense's transaction, so no expense exists without its entry (spec D10). */
export const groupActivityLog = pgTable(
  'group_activity_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id').notNull(),
    action: text('action', { enum: GROUP_ACTIVITY_ACTIONS }).notNull(),
    subjectId: uuid('subject_id').notNull(),
    createdAt: timestamptz('created_at').notNull(),
    /** Snapshots of an edit or a deletion; amounts are JSON strings of minor units (spec D7). */
    before: jsonb('before').$type<Record<string, unknown>>(),
    after: jsonb('after').$type<Record<string, unknown>>(),
    /** True on the creation entry of an expense that adopted a movement (spec 05i D7). */
    fromMovement: boolean('from_movement').notNull().default(false),
    /** Set when the send created or restored the group's automatic category (spec 05i D18). */
    autoCategory: text('auto_category', { enum: ['created', 'restored'] }),
  },
  (table) => [
    check(
      'group_activity_log_from_movement_check',
      sql`${table.fromMovement} = false or ${table.action} = 'expense_created'`,
    ),
    check(
      'group_activity_log_auto_category_check',
      sql`${table.autoCategory} is null or (${table.autoCategory} in ('created', 'restored') and ${table.action} = 'expense_created' and ${table.fromMovement})`,
    ),
    check(
      'group_activity_log_action_check',
      sql`${table.action} in ('expense_created', 'expense_updated', 'expense_deleted', 'settlement_created', 'settlement_updated', 'settlement_deleted')`,
    ),
    check(
      'group_activity_log_snapshots_check',
      sql`(${table.action} in ('expense_updated', 'settlement_updated') and ${table.before} is not null and ${table.after} is not null) or (${table.action} in ('expense_deleted', 'settlement_deleted') and ${table.before} is not null and ${table.after} is null) or (${table.action} in ('expense_created', 'settlement_created') and ${table.before} is null and ${table.after} is null)`,
    ),
    foreignKey({
      name: 'group_activity_log_member_group_fk',
      columns: [table.memberId, table.groupId],
      foreignColumns: [groupMembers.id, groupMembers.groupId],
    }).onDelete('restrict'),
    index('group_activity_log_group_created_idx').on(
      table.groupId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
  ],
);

/**
 * One payment between two members. `amount` is the cash that moves from `from` to `to` in
 * `currency`; the debts it clears are the legs (spec D3).
 */
export const groupSettlements = pgTable(
  'group_settlements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    fromMemberId: uuid('from_member_id').notNull(),
    toMemberId: uuid('to_member_id').notNull(),
    createdByMemberId: uuid('created_by_member_id').notNull(),
    currency: text('currency', { enum: ['ARS', 'USD'] }).notNull(),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    occurredAt: timestamptz('occurred_at').notNull(),
    // Set null so account erasure (PRD 01f) does not fail on the settlement (spec D5).
    accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
    accountMemberId: uuid('account_member_id'),
    // Where the money entered, chosen by the receiver of a payment somebody else recorded; a
    // receiver who recorded it has it in `account_id`, and the check below keeps it in one place.
    receiverAccountId: uuid('receiver_account_id').references(() => accounts.id, {
      onDelete: 'set null',
    }),
    rate: bigint('rate', { mode: 'bigint' }),
    rateSource: text('rate_source', { enum: ['automatic', 'manual'] }),
    rateType: text('rate_type'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    // Optimistic concurrency counter: every change names the version it was based on (spec 04e D1).
    version: integer('version').notNull().default(1),
  },
  (table) => [
    check('group_settlements_version_check', sql`${table.version} >= 1`),
    check('group_settlements_currency_check', sql`${table.currency} in ('ARS', 'USD')`),
    check('group_settlements_amount_check', sql`${table.amount} >= 0`),
    check(
      'group_settlements_distinct_members_check',
      sql`${table.fromMemberId} <> ${table.toMemberId}`,
    ),
    // Only a consolidated settlement (it carries a rate) may net to zero cash.
    check(
      'group_settlements_amount_or_rate_check',
      sql`${table.amount} > 0 or ${table.rateSource} is not null`,
    ),
    check('group_settlements_rate_positive_check', sql`${table.rate} is null or ${table.rate} > 0`),
    check(
      'group_settlements_rate_source_check',
      sql`${table.rateSource} is null or ${table.rateSource} in ('automatic', 'manual')`,
    ),
    check(
      'group_settlements_rate_fields_check',
      sql`(${table.rate} is null) = (${table.rateSource} is null)`,
    ),
    check(
      'group_settlements_rate_type_check',
      sql`${table.rateType} is null or ${table.rateSource} = 'automatic'`,
    ),
    check(
      'group_settlements_account_member_party_check',
      sql`${table.accountMemberId} is null or ${table.accountMemberId} in (${table.fromMemberId}, ${table.toMemberId})`,
    ),
    check(
      'group_settlements_receiver_account_once_check',
      sql`${table.receiverAccountId} is null or ${table.accountMemberId} is distinct from ${table.toMemberId}`,
    ),
    unique('group_settlements_id_group_unique').on(table.id, table.groupId),
    foreignKey({
      name: 'group_settlements_from_group_fk',
      columns: [table.fromMemberId, table.groupId],
      foreignColumns: [groupMembers.id, groupMembers.groupId],
    }).onDelete('restrict'),
    foreignKey({
      name: 'group_settlements_to_group_fk',
      columns: [table.toMemberId, table.groupId],
      foreignColumns: [groupMembers.id, groupMembers.groupId],
    }).onDelete('restrict'),
    foreignKey({
      name: 'group_settlements_creator_group_fk',
      columns: [table.createdByMemberId, table.groupId],
      foreignColumns: [groupMembers.id, groupMembers.groupId],
    }).onDelete('restrict'),
    foreignKey({
      name: 'group_settlements_account_member_group_fk',
      columns: [table.accountMemberId, table.groupId],
      foreignColumns: [groupMembers.id, groupMembers.groupId],
    }).onDelete('restrict'),
    index('group_settlements_group_occurred_idx').on(
      table.groupId,
      table.occurredAt.desc(),
      table.id.desc(),
    ),
    index('group_settlements_account_idx').on(table.accountId),
    index('group_settlements_receiver_account_idx').on(table.receiverAccountId),
  ],
);

/** The debts a settlement clears, signed so that a positive leg means from to to (spec D3). */
export const groupSettlementLegs = pgTable(
  'group_settlement_legs',
  {
    settlementId: uuid('settlement_id').notNull(),
    groupId: uuid('group_id').notNull(),
    currency: text('currency', { enum: ['ARS', 'USD'] }).notNull(),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
  },
  (table) => [
    primaryKey({
      name: 'group_settlement_legs_pkey',
      columns: [table.settlementId, table.currency],
    }),
    check('group_settlement_legs_currency_check', sql`${table.currency} in ('ARS', 'USD')`),
    check('group_settlement_legs_amount_check', sql`${table.amount} <> 0`),
    foreignKey({
      name: 'group_settlement_legs_settlement_group_fk',
      columns: [table.settlementId, table.groupId],
      foreignColumns: [groupSettlements.id, groupSettlements.groupId],
    }).onDelete('cascade'),
    index('group_settlement_legs_group_currency_idx').on(table.groupId, table.currency),
  ],
);
