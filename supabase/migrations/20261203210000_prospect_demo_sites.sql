-- Temporary personalized demo sites for Prospecção Geral.
-- Demo rows expire after 72 hours and are physically removed hourly,
-- freeing their public slug for a future prospect. Lead/activity history stays intact.
create extension if not exists pg_cron with schema extensions;

create table if not exists public.prospect_demo_sites (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.prospect_leads(id) on delete cascade,
  slug text not null unique,
  shop_name text not null,
  city text,
  state text,
  logo_url text,
  primary_color text not null default '#C6AA77',
  secondary_color text not null default '#171512',
  template text not null default 'premium',
  demo_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '72 hours')
);

create index if not exists prospect_demo_sites_expiration_idx on public.prospect_demo_sites(expires_at);
create index if not exists prospect_demo_sites_lead_idx on public.prospect_demo_sites(lead_id, created_at desc);

alter table public.prospect_demo_sites enable row level security;

drop policy if exists "Public can view active prospect demos" on public.prospect_demo_sites;
create policy "Public can view active prospect demos"
  on public.prospect_demo_sites for select to anon, authenticated
  using (expires_at > now());

drop policy if exists "Super admins manage prospect demos" on public.prospect_demo_sites;
create policy "Super admins manage prospect demos"
  on public.prospect_demo_sites for all to authenticated
  using (has_role((select auth.uid()), 'super_admin'::app_role))
  with check (has_role((select auth.uid()), 'super_admin'::app_role));

grant select on public.prospect_demo_sites to anon, authenticated;
grant insert, update, delete on public.prospect_demo_sites to authenticated;

select cron.schedule(
  'cleanup-prospect-demo-sites',
  '0 * * * *',
  $$delete from public.prospect_demo_sites where expires_at <= now()$$
);