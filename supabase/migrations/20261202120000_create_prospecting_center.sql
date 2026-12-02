-- Central de Prospecção Comercial da Minha Barbearia
-- Additive-only migration: does not modify or delete existing tenant data.

create table if not exists public.prospect_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  phone_normalized text not null,
  city text,
  state text,
  instagram_url text,
  website_url text,
  booking_status text not null default 'unknown'
    check (booking_status in ('no_booking_found','has_booking','unknown')),
  potential text not null default 'medium'
    check (potential in ('high','medium','low')),
  research_notes text,
  source text not null default 'chatgpt_import',
  initial_message text,
  status text not null default 'new'
    check (status in ('new','ready','contacted','replied','interested','demo','proposal','converted','no_interest','invalid','do_not_contact')),
  assigned_chip_id uuid,
  assigned_to text,
  first_contact_at timestamptz,
  last_contact_at timestamptz,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint prospect_leads_phone_unique unique (phone_normalized)
);

create table if not exists public.prospect_chips (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  phone text not null,
  phone_normalized text not null unique,
  daily_goal integer not null default 20 check (daily_goal between 1 and 100),
  active boolean not null default true,
  assigned_to text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.prospect_leads
  add constraint prospect_leads_assigned_chip_fk
  foreign key (assigned_chip_id) references public.prospect_chips(id) on delete set null;

create table if not exists public.prospect_activity (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.prospect_leads(id) on delete cascade,
  chip_id uuid references public.prospect_chips(id) on delete set null,
  actor_id uuid not null default auth.uid(),
  event_type text not null check (event_type in ('message_prepared','whatsapp_opened','message_sent','reply_received','status_changed','note')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists prospect_leads_status_idx on public.prospect_leads(status);
create index if not exists prospect_leads_created_idx on public.prospect_leads(created_at desc);
create index if not exists prospect_activity_lead_idx on public.prospect_activity(lead_id, created_at desc);
create index if not exists prospect_leads_chip_idx on public.prospect_leads(assigned_chip_id, status);

create or replace function public.prospect_touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists prospect_leads_touch_updated_at on public.prospect_leads;
create trigger prospect_leads_touch_updated_at before update on public.prospect_leads
for each row execute function public.prospect_touch_updated_at();

drop trigger if exists prospect_chips_touch_updated_at on public.prospect_chips;
create trigger prospect_chips_touch_updated_at before update on public.prospect_chips
for each row execute function public.prospect_touch_updated_at();

alter table public.prospect_leads enable row level security;
alter table public.prospect_chips enable row level security;
alter table public.prospect_activity enable row level security;

drop policy if exists "Super admins manage prospect leads" on public.prospect_leads;
create policy "Super admins manage prospect leads" on public.prospect_leads
for all to authenticated
using (public.has_role((select auth.uid()), 'super_admin'))
with check (public.has_role((select auth.uid()), 'super_admin'));

drop policy if exists "Super admins manage prospect chips" on public.prospect_chips;
create policy "Super admins manage prospect chips" on public.prospect_chips
for all to authenticated
using (public.has_role((select auth.uid()), 'super_admin'))
with check (public.has_role((select auth.uid()), 'super_admin'));

drop policy if exists "Super admins manage prospect activity" on public.prospect_activity;
create policy "Super admins manage prospect activity" on public.prospect_activity
for all to authenticated
using (public.has_role((select auth.uid()), 'super_admin'))
with check (public.has_role((select auth.uid()), 'super_admin'));

grant select, insert, update, delete on public.prospect_leads to authenticated;
grant select, insert, update, delete on public.prospect_chips to authenticated;
grant select, insert, update, delete on public.prospect_activity to authenticated;
