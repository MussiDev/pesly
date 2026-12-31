-- Reverse of 0045_holding_price_history.sql. Drops the daily quantity and price of each holding,
-- which cannot be rebuilt: the 30-day return starts again from zero. No holding, portfolio or
-- portfolio value snapshot is touched.
-- Rollback plan: take a backup first, stop the API and the worker, run this script as a whole
-- (psql -1 -f), then revert the commit that added the migration. Apply it BEFORE the rollback of
-- 0044 (newest `when` first). Safe to run twice.

DROP TABLE IF EXISTS "holding_price_snapshots";

-- Forget the migration so `pnpm db:migrate` applies it again; `created_at` is the journal's
-- `when` for 0045_holding_price_history.
DELETE FROM "drizzle"."__drizzle_migrations" WHERE "created_at" = 1798747839358;
