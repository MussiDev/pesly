-- Reverse of 0046_settlement_receiver_account.sql. Drops the account each receiver chose for a
-- payment somebody else recorded: the balance of those accounts stops counting the payment, and
-- the choice cannot be rebuilt. No payment, group debt or account chosen by whoever recorded the
-- payment is touched.
-- The previous API works with the column in place, so going back does not need this script; until
-- the new API returns, those balances leave the payments out.
-- Rollback plan: take a backup first, stop the API and the worker, run this script as a whole
-- (psql -1 -f), then revert the commit that added the migration. Apply it BEFORE the rollback of
-- 0045 (newest `when` first). Safe to run twice.

ALTER TABLE IF EXISTS "group_settlements" DROP CONSTRAINT IF EXISTS "group_settlements_receiver_account_once_check";
DROP INDEX IF EXISTS "group_settlements_receiver_account_idx";
ALTER TABLE IF EXISTS "group_settlements" DROP COLUMN IF EXISTS "receiver_account_id";

-- Forget the migration so `pnpm db:migrate` applies it again; `created_at` is the journal's
-- `when` for 0046_settlement_receiver_account.
DELETE FROM "drizzle"."__drizzle_migrations" WHERE "created_at" = 1798853891804;
