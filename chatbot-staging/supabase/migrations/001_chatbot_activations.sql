-- 30-Day Chatbot Pass (VAT-inclusive PHP 499.00, 30 days or 50 questions, no auto-renewal).
-- Apply with the Supabase CLI against the staging project only.
-- anon and authenticated have no privileges. The edge functions use the service role.
-- Timestamps are timestamptz. Receipts are formatted in Asia/Manila (UTC+8) by the webhook.

create extension if not exists pgcrypto;

create table public.chatbot_orders (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null,
  customer_name text not null,
  email text not null,
  company text not null,
  product_type text not null,
  tin_optional text,
  amount_php numeric(10, 2) not null default 499.00,
  vatable_sales_php numeric(10, 2) not null default 445.54,
  vat_php numeric(10, 2) not null default 53.46,
  payment_method text,
  paymongo_checkout_id text,
  paymongo_payment_id text,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  constraint chatbot_orders_reference_unique unique (reference_code),
  constraint chatbot_orders_amount_chk check (amount_php = 499.00),
  constraint chatbot_orders_vatable_chk check (vatable_sales_php = 445.54),
  constraint chatbot_orders_vat_chk check (vat_php = 53.46),
  constraint chatbot_orders_vat_sum_chk check (vatable_sales_php + vat_php = amount_php),
  constraint chatbot_orders_name_chk check (length(btrim(customer_name)) > 0),
  constraint chatbot_orders_email_chk check (email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  constraint chatbot_orders_company_chk check (length(btrim(company)) > 0),
  constraint chatbot_orders_product_chk check (product_type in ('pesticide', 'fertilizer', 'both', 'other')),
  constraint chatbot_orders_status_chk check (status in ('pending', 'paid', 'failed', 'expired', 'cancelled')),
  constraint chatbot_orders_paid_at_chk check (status <> 'paid' or paid_at is not null)
);

create unique index chatbot_orders_checkout_id_unique
  on public.chatbot_orders (paymongo_checkout_id)
  where paymongo_checkout_id is not null;

create unique index chatbot_orders_payment_id_unique
  on public.chatbot_orders (paymongo_payment_id)
  where paymongo_payment_id is not null;

create index chatbot_orders_email_idx on public.chatbot_orders (email);

create table public.chatbot_activations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.chatbot_orders (id) on delete restrict,
  access_token_hash text not null,
  questions_limit integer not null default 50,
  questions_used integer not null default 0,
  status text not null default 'active',
  activated_at timestamptz not null default now(),
  -- A column default cannot reference activated_at. The trigger below sets
  -- expires_at to activated_at + interval '30 days' when the insert omits it.
  expires_at timestamptz not null,
  constraint chatbot_activations_order_unique unique (order_id),
  constraint chatbot_activations_expires_chk check (expires_at = activated_at + interval '30 days'),
  constraint chatbot_activations_limit_chk check (questions_limit = 50),
  constraint chatbot_activations_used_chk check (questions_used >= 0 and questions_used <= questions_limit),
  constraint chatbot_activations_status_chk check (status in ('active', 'locked', 'revoked')),
  constraint chatbot_activations_hash_chk check (length(btrim(access_token_hash)) > 0)
);

create index chatbot_activations_order_id_idx on public.chatbot_activations (order_id);

create table public.chatbot_messages (
  id uuid primary key default gen_random_uuid(),
  activation_id uuid not null references public.chatbot_activations (id) on delete cascade,
  role text not null,
  content text not null,
  created_at timestamptz not null default now(),
  constraint chatbot_messages_role_chk check (role in ('user', 'assistant', 'system')),
  constraint chatbot_messages_content_chk check (length(btrim(content)) > 0)
);

create index chatbot_messages_activation_id_idx
  on public.chatbot_messages (activation_id, created_at);

create table public.quote_requests (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  email text not null,
  company text not null,
  product_details text not null,
  created_at timestamptz not null default now(),
  constraint quote_requests_name_chk check (length(btrim(customer_name)) > 0),
  constraint quote_requests_email_chk check (email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  constraint quote_requests_company_chk check (length(btrim(company)) > 0),
  constraint quote_requests_details_chk check (length(btrim(product_details)) > 0)
);

create index quote_requests_created_at_idx on public.quote_requests (created_at desc);

create or replace function public.chatbot_lock_when_cap_reached()
returns trigger
language plpgsql
as $$
begin
  if new.expires_at is null then
    new.expires_at := new.activated_at + interval '30 days';
  end if;
  if new.questions_used >= new.questions_limit and new.status = 'active' then
    new.status := 'locked';
  end if;
  return new;
end;
$$;

create trigger chatbot_activations_lock_cap
  before insert or update of questions_used, questions_limit, status
  on public.chatbot_activations
  for each row
  execute function public.chatbot_lock_when_cap_reached();

alter table public.chatbot_orders enable row level security;
alter table public.chatbot_activations enable row level security;
alter table public.chatbot_messages enable row level security;
alter table public.quote_requests enable row level security;

alter table public.chatbot_orders force row level security;
alter table public.chatbot_activations force row level security;
alter table public.chatbot_messages force row level security;
alter table public.quote_requests force row level security;

revoke all on table public.chatbot_orders from public, anon, authenticated;
revoke all on table public.chatbot_activations from public, anon, authenticated;
revoke all on table public.chatbot_messages from public, anon, authenticated;
revoke all on table public.quote_requests from public, anon, authenticated;

grant select, insert, update, delete on table public.chatbot_orders to service_role;
grant select, insert, update, delete on table public.chatbot_activations to service_role;
grant select, insert, update, delete on table public.chatbot_messages to service_role;
grant select, insert, update, delete on table public.quote_requests to service_role;

revoke all on function public.chatbot_lock_when_cap_reached() from public, anon, authenticated;
grant execute on function public.chatbot_lock_when_cap_reached() to service_role;
