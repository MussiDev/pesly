-- Read-only spending analysis for one user, following the reports module's rules:
--   * plain expenses count in their month (user's time zone);
--   * card purchases and installments count in the month of their statement's due date;
--   * a group expense counts as the user's share, never as the payer movement.
-- Usage: psql -v email=you@example.com -f scripts/spending-analysis.sql
-- Amounts are shown in currency units (numeric, exact), ARS and USD separately.

\set ON_ERROR_STOP on
begin;

create temp view spending as
with me as (
  select id, time_zone as tz from users where lower(email) = lower(:'email')
),
cat as (
  select c.id, coalesce(p.name, p.default_key, c.name, c.default_key) as top_category,
         coalesce(c.name, c.default_key) as category
  from categories c
  left join categories p on p.id = c.parent_id and p.owner_id = c.owner_id
  where c.owner_id = (select id from me)
),
own_expense as (
  select m.*, a.currency,
         cc.id as card_id, cc.closing_day, cc.due_day,
         (m.occurred_at at time zone (select tz from me))::date as day
  from movements m
  join accounts a on a.id = m.account_id and a.owner_id = m.owner_id
  left join credit_cards cc
    on cc.owner_id = m.owner_id and m.account_id in (cc.ars_account_id, cc.usd_account_id)
  where m.owner_id = (select id from me)
    and m.type = 'expense'
    and not exists (select 1 from group_expenses ge where ge.payer_movement_id = m.id)
),
card_period as (
  -- The statement a purchase belongs to (as reports/card-purchase-source.ts): the first stored one
  -- closing on or after the day, else the card's cycle, never at or before the last stored one.
  select e.id, e.closing_day, e.due_day, stmt.due_date,
         coalesce(stmt.period, greatest(
           to_char(case when extract(day from e.day) <= e.closing_day
                        then e.day else e.day + interval '1 month' end, 'YYYY-MM'),
           (select to_char((max(s.period) || '-01')::date + interval '1 month', 'YYYY-MM')
            from credit_card_statements s
            where s.card_id = e.card_id and s.owner_id = e.owner_id)
         )) as period
  from own_expense e
  left join lateral (
    select s.period, s.due_date from credit_card_statements s
    where s.card_id = e.card_id and s.owner_id = e.owner_id and s.closing_date >= e.day
    order by s.closing_date, s.period limit 1
  ) stmt on true
  where e.card_id is not null
),
card_due as (
  -- Counted in the month of the statement's due date: stored, else from the card's days.
  select id,
         coalesce(to_char(due_date, 'YYYY-MM'),
                  to_char((period || '-01')::date
                          + case when due_day > closing_day then interval '0' else interval '1 month' end,
                          'YYYY-MM')) as month
  from card_period
)
select coalesce(cd.month, to_char(e.day, 'YYYY-MM')) as month,
       case when e.card_id is null then 'account' else 'card' end as source,
       cat.top_category, cat.category, e.currency,
       e.amount, e.day::text as day, e.note as detail
from own_expense e
left join card_due cd on cd.id = e.id
left join cat on cat.id = e.category_id
union all
select coalesce(to_char(s.due_date, 'YYYY-MM'),
                to_char((i.period || '-01')::date
                        + case when cc.due_day > cc.closing_day then interval '0' else interval '1 month' end,
                        'YYYY-MM')),
       'installment', cat.top_category, cat.category, p.currency,
       i.amount, p.purchased_on::text,
       coalesce(p.note, '') || ' (' || i.number || '/' || p.installment_count || ')'
from installments i
join installment_purchases p on p.id = i.purchase_id and p.owner_id = i.owner_id
join credit_cards cc on cc.id = p.card_id and cc.owner_id = p.owner_id
left join cat on cat.id = p.category_id
left join credit_card_statements s
  on s.card_id = p.card_id and s.owner_id = p.owner_id and s.period = i.period
where i.owner_id = (select id from me) and p.category_kind = 'expense'
union all
select to_char(ge.occurred_at at time zone (select tz from me), 'YYYY-MM'),
       'group share', coalesce(gc.name, gc.default_key), coalesce(gc.name, gc.default_key),
       ge.currency, sh.amount,
       (ge.occurred_at at time zone (select tz from me))::date::text, ge.description
from group_members gm
join group_expenses ge on ge.group_id = gm.group_id
join group_expense_shares sh on sh.expense_id = ge.id and sh.member_id = gm.id
left join group_categories gc on gc.id = ge.category_id
where gm.user_id = (select id from me) and sh.amount > 0;

-- The temp view above lives only in this session; from here on nothing can write.
set transaction read only;

\echo '== User =='
select id, time_zone, created_at from users where lower(email) = lower(:'email');

\echo '== 1. Monthly total, last 7 months (current month included) =='
select month,
       round(sum(amount) filter (where currency = 'ARS') / 100.0, 2) as ars,
       round(sum(amount) filter (where currency = 'USD') / 100.0, 2) as usd,
       count(*) as items
from spending
where month >= to_char(now() - interval '6 months', 'YYYY-MM')
  and month <= to_char(now() + interval '1 month', 'YYYY-MM')
group by month order by month;

\echo '== 2. By source and month =='
select month, source,
       round(sum(amount) filter (where currency = 'ARS') / 100.0, 2) as ars,
       round(sum(amount) filter (where currency = 'USD') / 100.0, 2) as usd,
       count(*) as items
from spending
where month >= to_char(now() - interval '6 months', 'YYYY-MM')
  and month <= to_char(now(), 'YYYY-MM')
group by 1, 2 order by 1, 2;

\echo '== 3. Current month vs average of previous 3 months, by top category (ARS) =='
with by_month as (
  select top_category, month, sum(amount) as total
  from spending
  where currency = 'ARS'
    and month between to_char(now() - interval '3 months', 'YYYY-MM') and to_char(now(), 'YYYY-MM')
  group by 1, 2
)
select top_category,
       round(coalesce(sum(total) filter (where month = to_char(now(), 'YYYY-MM')), 0) / 100.0, 2) as this_month,
       round(coalesce(sum(total) filter (where month < to_char(now(), 'YYYY-MM')), 0) / 300.0, 2) as avg_prev_3,
       round((coalesce(sum(total) filter (where month = to_char(now(), 'YYYY-MM')), 0)
              - coalesce(sum(total) filter (where month < to_char(now(), 'YYYY-MM')), 0) / 3.0) / 100.0, 2) as delta
from by_month
group by 1 order by delta desc nulls last;

\echo '== 4. Same, USD =='
with by_month as (
  select top_category, month, sum(amount) as total
  from spending
  where currency = 'USD'
    and month between to_char(now() - interval '3 months', 'YYYY-MM') and to_char(now(), 'YYYY-MM')
  group by 1, 2
)
select top_category,
       round(coalesce(sum(total) filter (where month = to_char(now(), 'YYYY-MM')), 0) / 100.0, 2) as this_month,
       round(coalesce(sum(total) filter (where month < to_char(now(), 'YYYY-MM')), 0) / 300.0, 2) as avg_prev_3
from by_month
group by 1 order by this_month desc;

\echo '== 5. Largest 30 items of the current month =='
select day, source, top_category, category, currency, round(amount / 100.0, 2) as amount, left(detail, 60) as detail
from spending
where month = to_char(now(), 'YYYY-MM')
order by currency, amount desc
limit 30;

\echo '== 6. Installments: what is committed for the next 6 months =='
select month,
       round(sum(amount) filter (where currency = 'ARS') / 100.0, 2) as ars,
       round(sum(amount) filter (where currency = 'USD') / 100.0, 2) as usd,
       count(*) as installments
from spending
where source = 'installment'
  and month between to_char(now(), 'YYYY-MM') and to_char(now() + interval '6 months', 'YYYY-MM')
group by 1 order by 1;

\echo '== 7. Recurring-looking expenses this month (same detail seen in 3+ of the last 4 months) =='
select lower(detail) as detail, currency, count(distinct month) as months,
       round(sum(amount) filter (where month = to_char(now(), 'YYYY-MM')) / 100.0, 2) as this_month
from spending
where detail is not null and detail <> ''
  and month between to_char(now() - interval '3 months', 'YYYY-MM') and to_char(now(), 'YYYY-MM')
  and source <> 'installment'
group by 1, 2 having count(distinct month) >= 3
order by this_month desc nulls last limit 20;

rollback;
