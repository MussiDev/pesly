-- Reverse of 0044_fynix_details.sql. Drops what users added with it: the digits, network and limit
-- of their cards, the notes and the monthly plan of their goals, their phone, birth date and
-- country, the device of each session, the notification preferences and the list of exports. No
-- movement, balance, card, goal, session or subscription is touched.
-- Rollback plan: take a backup first, stop the API and the worker, run this script as a whole
-- (psql -1 -f), then revert the commit that added the migration. Apply it BEFORE the rollback of
-- 0043 (newest `when` first). Safe to run twice.

DROP TABLE IF EXISTS "data_exports";
DROP TABLE IF EXISTS "notification_preferences";
ALTER TABLE IF EXISTS "credit_cards" DROP COLUMN IF EXISTS "last_four";
ALTER TABLE IF EXISTS "credit_cards" DROP COLUMN IF EXISTS "network";
ALTER TABLE IF EXISTS "credit_cards" DROP COLUMN IF EXISTS "credit_limit";
ALTER TABLE IF EXISTS "goal_entries" DROP COLUMN IF EXISTS "note";
-- The checks that name both plan columns go with them.
ALTER TABLE IF EXISTS "goals" DROP COLUMN IF EXISTS "planned_amount";
ALTER TABLE IF EXISTS "goals" DROP COLUMN IF EXISTS "planned_day";
ALTER TABLE IF EXISTS "sessions" DROP COLUMN IF EXISTS "user_agent";
ALTER TABLE IF EXISTS "users" DROP COLUMN IF EXISTS "phone";
ALTER TABLE IF EXISTS "users" DROP COLUMN IF EXISTS "birth_date";
ALTER TABLE IF EXISTS "users" DROP COLUMN IF EXISTS "country";

-- Forget the migration so `pnpm db:migrate` applies it again; `created_at` is the journal's
-- `when` for 0044_fynix_details.
DELETE FROM "drizzle"."__drizzle_migrations" WHERE "created_at" = 1798730410845;
