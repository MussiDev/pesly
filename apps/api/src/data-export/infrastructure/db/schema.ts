import { sql } from 'drizzle-orm';
import { check, date, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './foreign-relations';

const timestamptz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

/**
 * What was exported and when, so it can be downloaded again. Only the choices are kept, never the
 * file: downloading it again reads the data as it is now.
 */
export const dataExports = pgTable(
  'data_exports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    fromDate: date('from_date', { mode: 'string' }).notNull(),
    toDate: date('to_date', { mode: 'string' }).notNull(),
    sections: text('sections').array().notNull(),
    format: text('format').$type<'json' | 'csv' | 'xlsx'>().notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    check('data_exports_range_check', sql`${table.fromDate} <= ${table.toDate}`),
    check('data_exports_format_check', sql`${table.format} in ('json', 'csv', 'xlsx')`),
    check('data_exports_sections_check', sql`cardinality(${table.sections}) between 1 and 10`),
    index('data_exports_owner_created_idx').on(table.ownerId, table.createdAt.desc(), table.id),
  ],
);
