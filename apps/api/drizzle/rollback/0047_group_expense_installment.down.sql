-- Reverse of 0047_group_expense_installment.sql. Drops the link from a group expense to the card
-- installment it was sent from: the expenses, their shares and the group debts stay, but nothing
-- remembers which installment each one came from, so the same installment could be sent again and
-- its purchase would count whole next to the payer's own share. The link cannot be rebuilt.
-- The previous API works with the columns in place, so going back does not need this script.
-- Rollback plan: take a backup first, stop the API and the worker, run this script as a whole
-- (psql -1 -f), then revert the commit that added the migration. Apply it BEFORE the rollback of
-- 0046 (newest `when` first). Safe to run twice.

ALTER TABLE IF EXISTS "group_expenses" DROP CONSTRAINT IF EXISTS "group_expenses_installment_check";
DROP INDEX IF EXISTS "group_expenses_installment_unique";
ALTER TABLE IF EXISTS "group_expenses" DROP CONSTRAINT IF EXISTS "group_expenses_installment_fk";
ALTER TABLE IF EXISTS "group_expenses" DROP COLUMN IF EXISTS "installment_number";
ALTER TABLE IF EXISTS "group_expenses" DROP COLUMN IF EXISTS "installment_purchase_id";

-- Forget the migration so `pnpm db:migrate` applies it again; `created_at` is the journal's
-- `when` for 0047_group_expense_installment.
DELETE FROM "drizzle"."__drizzle_migrations" WHERE "created_at" = 1798858089729;
