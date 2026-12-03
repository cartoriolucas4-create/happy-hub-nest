create table if not exists public.platform_finance_entries (
  id uuid primary key default gen_random_uuid(),
  entry_type text not null check (entry_type in ('income','expense')),
  description text not null,
  category text not null,
  amount numeric(12,2) not null check (amount > 0),
  entry_date date not null default current_date,
  due_date date,
  status text not null check (status in ('received','pending','paid','cancelled')),
  payment_method text,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_finance_status_by_type check (
    (entry_type = 'income' and status in ('received','pending','cancelled')) or
    (entry_type = 'expense' and status in ('paid','pending','cancelled'))
  )
);
create index if not exists platform_finance_entries_date_idx on public.platform_finance_entries(entry_date desc);
create index if not exists platform_finance_entries_status_due_idx on public.platform_finance_entries(status, due_date);
alter table public.platform_finance_entries enable row level security;
drop policy if exists "super admins manage platform finance" on public.platform_finance_entries;
create policy "super admins manage platform finance"
on public.platform_finance_entries for all to authenticated
using (has_role(auth.uid(), 'super_admin'::app_role))
with check (has_role(auth.uid(), 'super_admin'::app_role));
grant select, insert, update, delete on public.platform_finance_entries to authenticated;
drop policy if exists "Super admins read subscription orders" on public.subscription_orders;
create policy "Super admins read subscription orders"
on public.subscription_orders for select to authenticated
using (has_role(auth.uid(), 'super_admin'::app_role));
