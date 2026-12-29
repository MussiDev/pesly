import { DEFAULT_ACCOUNT } from '@pesly/shared';
import { sql } from 'drizzle-orm';
import type { NodePgQueryResultHKT } from 'drizzle-orm/node-postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';

/**
 * Creates the default account of a new user, named in that user's language. It takes the
 * transaction that creates the user. Repeating it changes nothing: a user who has any account gets
 * none, and a concurrent insert loses against the unique name per owner.
 */
export async function seedDefaultAccount(
  tx: PgDatabase<NodePgQueryResultHKT>,
  userId: string,
): Promise<void> {
  const { names, type, currency } = DEFAULT_ACCOUNT;
  await tx.execute(sql`
    insert into "accounts"
      ("owner_id", "name", "type", "currency", "opening_balance", "include_in_available")
    select "id", case "language" when 'en' then ${names.en} else ${names.es} end,
      ${type}, ${currency}, 0, true
    from "users"
    where "id" = ${userId}::uuid
      and not exists (select 1 from "accounts" where "owner_id" = ${userId}::uuid)
    on conflict do nothing
  `);
}
