-- Reverse of 0043_movement_card_statements.sql. Drops `movement_card_statements` (which statement
-- billed each imported purchase, or each payment pays) and the `period` of the imported lines. No
-- movement, purchase or statement is touched: purchases are placed by their day again and payments
-- cover the oldest debt first, so the totals and statuses of the statements can change.
-- Rollback plan: take a backup first, stop the API and the worker, run this script as a whole
-- (psql -1 -f), then revert the commit that added the migration. Apply it BEFORE the rollback of
-- 0042 (newest `when` first). Safe to run twice.

DROP TABLE IF EXISTS "movement_card_statements";
ALTER TABLE IF EXISTS "card_statement_import_lines" DROP COLUMN IF EXISTS "period";

-- Forget the migration so `pnpm db:migrate` applies it again; `created_at` is the journal's
-- `when` for 0043_movement_card_statements.
DELETE FROM "drizzle"."__drizzle_migrations" WHERE "created_at" = 1798175128836;
