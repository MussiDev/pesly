-- One-off repair for one user (FEAT-018 analysis, 2026-12-19): the statement-import bug fixed in
-- bc6543f left second copies of installment purchases; they were cancelled by hand, but a
-- cancelled purchase keeps its past installments, so those months are still counted twice.
--
-- Deletes the listed cancelled copies (their installments cascade) only when each one belongs to
-- the user, is cancelled, and has an active twin: same card, purchase day, currency, installment
-- count, description (case-insensitive) and a total within one minor unit per installment.
-- Anything else aborts the whole transaction and nothing changes.
--
-- psql -v email=you@example.com -v apply=0 -f ...   dry run: lists, then rolls back
-- psql -v email=you@example.com -v apply=1 -f ...   deletes and commits
-- Output carries ids, days and counts only.

\set ON_ERROR_STOP on
begin;

create temp table copies (id uuid primary key);
insert into copies (id) values
  ('c00b21f3-b38f-4d5a-b7bf-2842ac89b59c'),
  ('5d02c099-84cd-4a65-ad33-0d4fc3e460a5'),
  ('ade41285-79de-48de-8129-b0b852a02fea'),
  ('f99c1f4e-5848-4fc2-ab48-b3d2f433998e'),
  ('a4dc113d-e00e-4c33-93b3-5547300ebac3'),
  ('aa3e24db-9fe7-49d7-9ae6-2053c33f0b2a'),
  ('d34cd336-e3e3-4d7d-874c-0805b4946b81'),
  ('c9b40af6-3d24-408c-a643-bcc7e249d000'),
  ('ebb7b6f2-9810-404f-a48d-ee61bdb7c1fd');

create temp view checked as
select c.id as copy_id, p.purchased_on, p.installment_count,
       (select count(*) from installments i where i.purchase_id = p.id) as installments,
       (select a.id from installment_purchases a
         where a.owner_id = p.owner_id and a.card_id = p.card_id
           and a.purchased_on = p.purchased_on and a.currency = p.currency
           and a.installment_count = p.installment_count
           and lower(btrim(a.note)) = lower(btrim(p.note))
           and abs(a.total_amount - p.total_amount) <= p.installment_count
           and a.cancelled_at is null and a.id <> p.id
         order by a.created_at limit 1) as active_twin
from copies c
join installment_purchases p on p.id = c.id
join users u on u.id = p.owner_id and lower(u.email) = lower(:'email')
where p.cancelled_at is not null;

select * from checked order by purchased_on;

-- Every listed copy must be found, cancelled, the user's, and have its active twin.
do $$
declare listed int; valid int;
begin
  select count(*) into listed from copies;
  select count(*) into valid from checked where active_twin is not null;
  if valid <> listed then
    raise exception 'expected % valid cancelled copies, found %; nothing changed', listed, valid;
  end if;
end $$;

delete from installment_purchases p
using checked k
where p.id = k.copy_id and p.cancelled_at is not null;

select count(*) as purchases_left_of_the_copies
from installment_purchases where id in (select id from copies);

\if :apply
  commit;
  \echo 'Applied: the cancelled copies and their installments were deleted.'
\else
  rollback;
  \echo 'Dry run: nothing changed. Run again with -v apply=1 to delete.'
\endif
