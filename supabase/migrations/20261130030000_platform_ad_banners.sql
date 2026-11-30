create table if not exists public.platform_ad_banners (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  media_type text not null check (media_type in ('image','video','gif')),
  storage_path text not null,
  whatsapp_phone text not null,
  whatsapp_message text not null,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.platform_ad_banners enable row level security;
drop policy if exists "Super admins manage platform ad banners" on public.platform_ad_banners;
create policy "Super admins manage platform ad banners" on public.platform_ad_banners
for all to authenticated
using (public.has_role((select auth.uid()), 'super_admin'))
with check (public.has_role((select auth.uid()), 'super_admin'));
drop policy if exists "Authenticated users read active platform ad banners" on public.platform_ad_banners;
create policy "Authenticated users read active platform ad banners" on public.platform_ad_banners
for select to authenticated using (is_active = true);
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('platform-ad-banners','platform-ad-banners',true,52428800,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'])
on conflict (id) do update set public=true,file_size_limit=52428800,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "Super admins upload platform ad banners" on storage.objects;
create policy "Super admins upload platform ad banners" on storage.objects
for insert to authenticated with check (bucket_id='platform-ad-banners' and public.has_role((select auth.uid()),'super_admin'));
drop policy if exists "Super admins update platform ad banners" on storage.objects;
create policy "Super admins update platform ad banners" on storage.objects
for update to authenticated using (bucket_id='platform-ad-banners' and public.has_role((select auth.uid()),'super_admin'))
with check (bucket_id='platform-ad-banners' and public.has_role((select auth.uid()),'super_admin'));
drop policy if exists "Super admins delete platform ad banners" on storage.objects;
create policy "Super admins delete platform ad banners" on storage.objects
for delete to authenticated using (bucket_id='platform-ad-banners' and public.has_role((select auth.uid()),'super_admin'));
drop policy if exists "Public read platform ad banners" on storage.objects;
create policy "Public read platform ad banners" on storage.objects for select using (bucket_id='platform-ad-banners');