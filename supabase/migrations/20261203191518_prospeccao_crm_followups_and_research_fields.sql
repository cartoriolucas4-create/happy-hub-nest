-- Incremental CRM improvements for Prospecção Geral.
-- Additive only: preserves all existing lead and activity records.
alter table public.prospect_leads
  add column if not exists address text,
  add column if not exists source_url text,
  add column if not exists website_status text not null default 'not_found',
  add column if not exists contact_channel text not null default 'unknown',
  add column if not exists researched_at timestamptz,
  add column if not exists next_follow_up_at timestamptz,
  add column if not exists next_action text,
  add column if not exists monthly_value numeric(12,2) not null default 0;

create index if not exists prospect_leads_follow_up_idx
  on public.prospect_leads(next_follow_up_at)
  where next_follow_up_at is not null;

create index if not exists prospect_leads_status_follow_up_idx
  on public.prospect_leads(status, next_follow_up_at);

grant select, insert, update, delete on public.prospect_leads to authenticated;
