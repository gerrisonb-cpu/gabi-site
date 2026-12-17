-- TEST ONLY. Do not apply this file to the live GABI Supabase project.
-- Do not run it with production credentials. It creates no PayPal product,
-- no charge, and no outbound message. Paid access is a staff unlock flag.
--
-- Target shape: a private schema named payments_pilot, kept out of the
-- Data API exposed schemas. Row level security is forced on every table.
-- anon receives no grants. A registrant can read and create only their own
-- pending placeholder orders. Only a staff claim in app_metadata (not
-- user_metadata) can turn unlocked on.
--
-- Run once, by hand, on an empty test database if you ever need it.
-- This script is not part of a migration workflow.

create schema if not exists payments_pilot;

comment on schema payments_pilot is
  'Test-only payments pilot. Not applied to production. No live payments.';

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'payments_pilot_staff') then
    create role payments_pilot_staff nologin;
  end if;
end $$;

create or replace function payments_pilot.is_staff()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    (select auth.jwt() -> 'app_metadata' ->> 'role') = 'payments_pilot_staff',
    false
  );
$$;

comment on function payments_pilot.is_staff() is
  'True only when app_metadata.role is payments_pilot_staff. user_metadata is ignored.';

revoke all on function payments_pilot.is_staff() from public;
revoke all on function payments_pilot.is_staff() from anon;
grant execute on function payments_pilot.is_staff() to authenticated;

create table payments_pilot.tier_settings (
  tier text primary key,
  questions_allowed integer,
  amount_php_min integer,
  amount_php_max integer,
  amount_label text not null,
  human_review_required boolean not null default false,
  credit_toward_quotation text not null default 'undecided',
  access_window_hours integer,
  constraint tier_settings_tier_chk check (tier in ('free', 'chat_24h', 'chat_pass', 'email', 'full_service')),
  constraint tier_settings_questions_chk check (questions_allowed is null or questions_allowed >= 0),
  constraint tier_settings_window_chk check (access_window_hours is null or access_window_hours > 0),
  constraint tier_settings_amount_chk check (
    (amount_php_min is null and amount_php_max is null)
    or (amount_php_min >= 0 and amount_php_max >= amount_php_min)
  ),
  constraint tier_settings_credit_chk check (
    credit_toward_quotation in ('undecided', 'not_applicable')
  )
);

comment on table payments_pilot.tier_settings is
  'Placeholder amounts. Jeff has not set prices. Free questions default to 3 and may be set to 2.';

insert into payments_pilot.tier_settings (
  tier, questions_allowed, amount_php_min, amount_php_max, amount_label,
  human_review_required, credit_toward_quotation, access_window_hours
) values
  ('free', 3, 0, 0, 'PHP 0 — pilot default 3 questions (may be set to 2)', false, 'not_applicable', null),
  ('chat_24h', 50, 149, 199, 'PHP 149–199 placeholder, not a price Jeff has set', false, 'undecided', 24),
  ('chat_pass', 20, 299, 499, 'PHP 299–499 placeholder, not a price Jeff has set', false, 'undecided', null),
  ('email', null, 2500, 5000, 'PHP 2,500–5,000 a month placeholder, not a price Jeff has set', true, 'undecided', null),
  ('full_service', null, null, null, 'Normal GABI quotation — figure not set', true, 'undecided', null);

create table payments_pilot.registrants (
  id bigint generated always as identity primary key,
  auth_user_id uuid unique,
  full_name text not null,
  email text not null,
  company text not null,
  product_type text not null,
  input_kind text not null,
  origin text not null,
  consent_dpa_at timestamptz not null,
  consent_text_version text not null,
  consent_statement text not null,
  sent_externally boolean not null default false,
  created_at timestamptz not null default now(),
  constraint registrants_auth_user_fk foreign key (auth_user_id) references auth.users (id) on delete set null,
  constraint registrants_input_kind_chk check (input_kind in ('fertilizer', 'pesticide')),
  constraint registrants_origin_chk check (origin in ('imported', 'local')),
  constraint registrants_email_chk check (position('@' in email) > 1),
  constraint registrants_consent_chk check (length(trim(consent_statement)) > 0),
  constraint registrants_sent_chk check (sent_externally = false)
);

comment on table payments_pilot.registrants is
  'Name, email, company, product, fertilizer or pesticide, imported or local, and Data Privacy Act consent. Nothing is sent outside the pilot.';

create table payments_pilot.question_balances (
  id bigint generated always as identity primary key,
  registrant_id bigint not null,
  tier text not null,
  questions_allowed integer not null,
  questions_used integer not null default 0,
  constraint question_balances_registrant_fk foreign key (registrant_id) references payments_pilot.registrants (id) on delete cascade,
  constraint question_balances_tier_chk check (tier in ('free', 'chat_24h', 'chat_pass')),
  constraint question_balances_counts_chk check (
    questions_allowed >= 0
    and questions_used >= 0
    and questions_used <= questions_allowed
  ),
  constraint question_balances_unique unique (registrant_id, tier)
);

comment on column payments_pilot.question_balances.questions_used is
  'Count of questions asked. This is not a token balance.';

create index question_balances_registrant_idx
  on payments_pilot.question_balances (registrant_id);

create table payments_pilot.orders (
  id bigint generated always as identity primary key,
  order_code text not null unique,
  registrant_id bigint not null,
  tier text not null,
  amount_php_min integer,
  amount_php_max integer,
  amount_placeholder text not null,
  payment_reference text not null,
  payment_channel text not null default 'placeholder_not_live',
  paypal_href text not null default '#paypal-placeholder',
  status text not null default 'pending_manual',
  unlocked boolean not null default false,
  unlocked_at timestamptz,
  expires_at timestamptz,
  unlocked_by text,
  sent_externally boolean not null default false,
  created_at timestamptz not null default now(),
  created_on date not null default (timezone('Asia/Manila', now()))::date,
  constraint orders_registrant_fk foreign key (registrant_id) references payments_pilot.registrants (id),
  constraint orders_tier_chk check (tier in ('chat_24h', 'chat_pass', 'email', 'full_service')),
  constraint orders_status_chk check (status in ('pending_manual', 'marked_paid_placeholder', 'cancelled')),
  constraint orders_channel_chk check (payment_channel = 'placeholder_not_live'),
  constraint orders_paypal_href_chk check (paypal_href like '#paypal-placeholder%'),
  constraint orders_reference_chk check (payment_reference like 'PAYPAL-PLACEHOLDER%'),
  constraint orders_amount_chk check (
    (amount_php_min is null and amount_php_max is null)
    or (amount_php_min >= 0 and amount_php_max >= amount_php_min)
  ),
  constraint orders_unlock_chk check (
    (unlocked = false and unlocked_at is null and unlocked_by is null)
    or (unlocked = true and unlocked_at is not null and length(trim(unlocked_by)) > 0)
  ),
  constraint orders_window_chk check (
    (tier <> 'chat_24h' and expires_at is null)
    or (tier = 'chat_24h' and unlocked = false and expires_at is null)
    or (
      tier = 'chat_24h'
      and unlocked = true
      and expires_at = unlocked_at + interval '24 hours'
    )
  ),
  constraint orders_sent_chk check (sent_externally = false)
);

comment on table payments_pilot.orders is
  'Placeholder orders only. unlocked is set by hand. A 24-hour chat pass sets expires_at to unlocked_at plus 24 hours. payment_reference is not a live PayPal capture.';

comment on column payments_pilot.orders.expires_at is
  'End of a 24-hour chat pass. Null until staff unlock that tier. The window is not counted from order time.';

create index orders_registrant_idx on payments_pilot.orders (registrant_id);
create index orders_created_on_idx on payments_pilot.orders (created_on);
create index orders_pending_idx on payments_pilot.orders (created_at)
  where status = 'pending_manual';

create table payments_pilot.questions (
  id bigint generated always as identity primary key,
  registrant_id bigint not null,
  question_text text not null,
  answer_text text not null,
  disclaimer text not null,
  quote_requested boolean not null default false,
  tier text not null,
  sent_externally boolean not null default false,
  asked_at timestamptz not null default now(),
  constraint questions_registrant_fk foreign key (registrant_id) references payments_pilot.registrants (id) on delete cascade,
  constraint questions_tier_chk check (tier in ('free', 'chat_24h', 'chat_pass')),
  constraint questions_disclaimer_chk check (disclaimer ilike '%not an FPA ruling%'),
  constraint questions_sent_chk check (sent_externally = false)
);

comment on column payments_pilot.questions.quote_requested is
  'Whether the person later asked for a quote. Collected under the Data Privacy Act consent.';

create index questions_registrant_idx on payments_pilot.questions (registrant_id);

create table payments_pilot.email_drafts (
  id bigint generated always as identity primary key,
  registrant_id bigint not null,
  order_id bigint,
  body text not null,
  status text not null default 'held_for_human_check',
  reviewer text,
  sent_externally boolean not null default false,
  created_at timestamptz not null default now(),
  constraint email_drafts_registrant_fk foreign key (registrant_id) references payments_pilot.registrants (id) on delete cascade,
  constraint email_drafts_order_fk foreign key (order_id) references payments_pilot.orders (id),
  constraint email_drafts_status_chk check (status in ('held_for_human_check', 'cleared_by_person_still_unsent')),
  constraint email_drafts_sent_chk check (sent_externally = false)
);

comment on table payments_pilot.email_drafts is
  'A person checks each reply before it goes out. This pilot cannot mark a draft as sent.';

create index email_drafts_registrant_idx on payments_pilot.email_drafts (registrant_id);
create index email_drafts_order_idx on payments_pilot.email_drafts (order_id);

create table payments_pilot.quote_requests (
  id bigint generated always as identity primary key,
  registrant_id bigint not null,
  note text,
  credit_toward_quotation text not null default 'undecided',
  sent_externally boolean not null default false,
  created_at timestamptz not null default now(),
  constraint quote_requests_registrant_fk foreign key (registrant_id) references payments_pilot.registrants (id) on delete cascade,
  constraint quote_requests_credit_chk check (credit_toward_quotation = 'undecided'),
  constraint quote_requests_sent_chk check (sent_externally = false)
);

comment on table payments_pilot.quote_requests is
  'Full-service quotation requests. Crediting earlier fees is undecided. Nothing is emailed.';

create index quote_requests_registrant_idx on payments_pilot.quote_requests (registrant_id);

create or replace function payments_pilot.guard_balance()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.questions_allowed is distinct from old.questions_allowed
       and not (select payments_pilot.is_staff()) then
      raise exception 'question allowance changes are a manual staff action';
    end if;
    if new.questions_used < old.questions_used then
      raise exception 'question count cannot go backwards';
    end if;
    if new.questions_used > old.questions_used + 1
       and not (select payments_pilot.is_staff()) then
      raise exception 'a question count goes up by one question at a time';
    end if;
    if new.questions_used > new.questions_allowed then
      raise exception 'question count is past the allowance';
    end if;
  end if;
  return new;
end;
$$;

create trigger question_balances_guard
  before update on payments_pilot.question_balances
  for each row execute function payments_pilot.guard_balance();

create or replace function payments_pilot.guard_order_unlock()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.unlocked is distinct from old.unlocked
     or new.unlocked_by is distinct from old.unlocked_by
     or new.unlocked_at is distinct from old.unlocked_at
     or new.expires_at is distinct from old.expires_at
     or new.status is distinct from old.status then
    if not (select payments_pilot.is_staff()) then
      raise exception 'paid access is unlocked by hand by pilot staff';
    end if;
  end if;
  if new.payment_channel is distinct from old.payment_channel
     or new.paypal_href is distinct from old.paypal_href
     or new.payment_reference is distinct from old.payment_reference
     or new.amount_placeholder is distinct from old.amount_placeholder then
    raise exception 'payment references in this pilot stay placeholders';
  end if;
  return new;
end;
$$;

create trigger orders_guard_unlock
  before update on payments_pilot.orders
  for each row execute function payments_pilot.guard_order_unlock();

revoke all on function payments_pilot.guard_balance() from public, anon;
revoke all on function payments_pilot.guard_order_unlock() from public, anon;
grant execute on function payments_pilot.guard_balance() to authenticated;
grant execute on function payments_pilot.guard_order_unlock() to authenticated;

create view payments_pilot.fin_daily_orders
with (security_invoker = true) as
select
  o.created_on,
  o.order_code as order_id,
  r.full_name as name,
  r.email,
  r.company,
  o.tier,
  o.amount_placeholder,
  o.payment_reference,
  o.status,
  case when o.unlocked then 'yes' else 'no' end as unlocked,
  o.unlocked_at,
  o.expires_at
from payments_pilot.orders o
join payments_pilot.registrants r on r.id = o.registrant_id;

comment on view payments_pilot.fin_daily_orders is
  'Daily list for Fin. security_invoker so underlying row level security applies. Sample rows are not loaded by this file.';

alter table payments_pilot.tier_settings enable row level security;
alter table payments_pilot.tier_settings force row level security;
alter table payments_pilot.registrants enable row level security;
alter table payments_pilot.registrants force row level security;
alter table payments_pilot.question_balances enable row level security;
alter table payments_pilot.question_balances force row level security;
alter table payments_pilot.orders enable row level security;
alter table payments_pilot.orders force row level security;
alter table payments_pilot.questions enable row level security;
alter table payments_pilot.questions force row level security;
alter table payments_pilot.email_drafts enable row level security;
alter table payments_pilot.email_drafts force row level security;
alter table payments_pilot.quote_requests enable row level security;
alter table payments_pilot.quote_requests force row level security;

create policy tier_settings_read on payments_pilot.tier_settings
  for select to authenticated
  using (true);

create policy registrants_select_own on payments_pilot.registrants
  for select to authenticated
  using ((select auth.uid()) = auth_user_id or (select payments_pilot.is_staff()));

create policy registrants_insert_own on payments_pilot.registrants
  for insert to authenticated
  with check ((select auth.uid()) = auth_user_id and sent_externally = false);

create policy balances_select_own on payments_pilot.question_balances
  for select to authenticated
  using (
    (select payments_pilot.is_staff())
    or registrant_id in (
      select id from payments_pilot.registrants
      where auth_user_id = (select auth.uid())
    )
  );

create policy balances_insert_free on payments_pilot.question_balances
  for insert to authenticated
  with check (
    tier = 'free'
    and questions_used = 0
    and questions_allowed = (
      select questions_allowed from payments_pilot.tier_settings where tier = 'free'
    )
    and registrant_id in (
      select id from payments_pilot.registrants
      where auth_user_id = (select auth.uid())
    )
  );

create policy balances_insert_staff on payments_pilot.question_balances
  for insert to authenticated
  with check ((select payments_pilot.is_staff()));

create policy balances_update_own_count on payments_pilot.question_balances
  for update to authenticated
  using (
    registrant_id in (
      select id from payments_pilot.registrants
      where auth_user_id = (select auth.uid())
    )
    or (select payments_pilot.is_staff())
  )
  with check (
    registrant_id in (
      select id from payments_pilot.registrants
      where auth_user_id = (select auth.uid())
    )
    or (select payments_pilot.is_staff())
  );

create policy orders_select_own on payments_pilot.orders
  for select to authenticated
  using (
    (select payments_pilot.is_staff())
    or registrant_id in (
      select id from payments_pilot.registrants
      where auth_user_id = (select auth.uid())
    )
  );

create policy orders_insert_pending on payments_pilot.orders
  for insert to authenticated
  with check (
    unlocked = false
    and status = 'pending_manual'
    and payment_channel = 'placeholder_not_live'
    and paypal_href like '#paypal-placeholder%'
    and sent_externally = false
    and registrant_id in (
      select id from payments_pilot.registrants
      where auth_user_id = (select auth.uid())
    )
  );

create policy orders_staff_update on payments_pilot.orders
  for update to authenticated
  using ((select payments_pilot.is_staff()))
  with check ((select payments_pilot.is_staff()));

create policy questions_select_own on payments_pilot.questions
  for select to authenticated
  using (
    (select payments_pilot.is_staff())
    or registrant_id in (
      select id from payments_pilot.registrants
      where auth_user_id = (select auth.uid())
    )
  );

create policy questions_insert_own on payments_pilot.questions
  for insert to authenticated
  with check (
    sent_externally = false
    and disclaimer ilike '%not an FPA ruling%'
    and registrant_id in (
      select id from payments_pilot.registrants
      where auth_user_id = (select auth.uid())
    )
  );

create policy email_select_own on payments_pilot.email_drafts
  for select to authenticated
  using (
    (select payments_pilot.is_staff())
    or registrant_id in (
      select id from payments_pilot.registrants
      where auth_user_id = (select auth.uid())
    )
  );

create policy email_insert_held on payments_pilot.email_drafts
  for insert to authenticated
  with check (
    status = 'held_for_human_check'
    and sent_externally = false
    and registrant_id in (
      select id from payments_pilot.registrants
      where auth_user_id = (select auth.uid())
    )
  );

create policy email_staff_review on payments_pilot.email_drafts
  for update to authenticated
  using ((select payments_pilot.is_staff()))
  with check ((select payments_pilot.is_staff()) and sent_externally = false);

create policy quotes_select_own on payments_pilot.quote_requests
  for select to authenticated
  using (
    (select payments_pilot.is_staff())
    or registrant_id in (
      select id from payments_pilot.registrants
      where auth_user_id = (select auth.uid())
    )
  );

create policy quotes_insert_own on payments_pilot.quote_requests
  for insert to authenticated
  with check (
    credit_toward_quotation = 'undecided'
    and sent_externally = false
    and registrant_id in (
      select id from payments_pilot.registrants
      where auth_user_id = (select auth.uid())
    )
  );

revoke all on schema payments_pilot from public;
revoke all on schema payments_pilot from anon;
grant usage on schema payments_pilot to authenticated;

revoke all on all tables in schema payments_pilot from public, anon, authenticated;
grant select on payments_pilot.tier_settings to authenticated;
grant select, insert on payments_pilot.registrants to authenticated;
grant select, insert, update (questions_used, questions_allowed) on payments_pilot.question_balances to authenticated;
grant select, insert on payments_pilot.orders to authenticated;
grant update (unlocked, unlocked_at, unlocked_by, expires_at, status) on payments_pilot.orders to authenticated;
grant select, insert on payments_pilot.questions to authenticated;
grant select, insert on payments_pilot.email_drafts to authenticated;
grant update (status, reviewer) on payments_pilot.email_drafts to authenticated;
grant select, insert on payments_pilot.quote_requests to authenticated;
grant select on payments_pilot.fin_daily_orders to authenticated;

-- No DELETE grants. No anon grants. Do not add this schema to exposed schemas
-- until a separate test project is ready. Do not apply this file to production.
