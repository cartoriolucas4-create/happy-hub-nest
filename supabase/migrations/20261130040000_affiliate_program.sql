-- Programa de Afiliados da Minha Barbearia
create table if not exists public.affiliate_profiles (
  id uuid primary key default gen_random_uuid(),
  barbershop_id uuid not null unique references public.barbershops(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  referral_code text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.affiliate_referrals (
  id uuid primary key default gen_random_uuid(),
  affiliate_profile_id uuid not null references public.affiliate_profiles(id) on delete restrict,
  referred_user_id uuid references auth.users(id) on delete set null,
  referred_barbershop_id uuid references public.barbershops(id) on delete set null,
  order_nsu text not null unique,
  order_kind text not null check (order_kind in ('subscription','public')),
  status text not null default 'confirmed' check (status in ('confirmed','reversed')),
  reward_cents integer not null default 10000 check (reward_cents = 10000),
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  consumed_at timestamptz
);
create table if not exists public.affiliate_rewards (
  id uuid primary key default gen_random_uuid(),
  affiliate_profile_id uuid not null references public.affiliate_profiles(id) on delete restrict,
  renewal_order_nsu text not null unique,
  referrals_used integer not null check (referrals_used > 0),
  annual_price_cents integer not null check (annual_price_cents > 0),
  granted_at timestamptz not null default now(),
  access_expires_at timestamptz not null
);
alter table public.subscription_orders add column if not exists affiliate_code text;
alter table public.public_subscription_checkouts add column if not exists affiliate_code text;
alter table public.affiliate_profiles enable row level security;
alter table public.affiliate_referrals enable row level security;
alter table public.affiliate_rewards enable row level security;
drop policy if exists "Owners read own affiliate profile" on public.affiliate_profiles;
create policy "Owners read own affiliate profile" on public.affiliate_profiles for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists "Owners read own affiliate referrals" on public.affiliate_referrals;
create policy "Owners read own affiliate referrals" on public.affiliate_referrals for select to authenticated using (
  exists (select 1 from public.affiliate_profiles p where p.id = affiliate_profile_id and p.owner_id = (select auth.uid()))
);
drop policy if exists "Owners read own affiliate rewards" on public.affiliate_rewards;
create policy "Owners read own affiliate rewards" on public.affiliate_rewards for select to authenticated using (
  exists (select 1 from public.affiliate_profiles p where p.id = affiliate_profile_id and p.owner_id = (select auth.uid()))
);
create or replace function public.my_affiliate_profile()
returns public.affiliate_profiles
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_shop public.barbershops%rowtype; v_profile public.affiliate_profiles%rowtype; v_code text;
begin
 if auth.uid() is null then raise exception 'Não autenticado'; end if;
 select * into v_shop from public.barbershops where owner_id=auth.uid() order by created_at desc limit 1;
 if not found then raise exception 'Barbearia não encontrada'; end if;
 select * into v_profile from public.affiliate_profiles where barbershop_id=v_shop.id;
 if found then return v_profile; end if;
 v_code := upper(substr(encode(gen_random_bytes(8),'hex'),1,10));
 insert into public.affiliate_profiles(barbershop_id,owner_id,referral_code)
 values(v_shop.id,auth.uid(),v_code) returning * into v_profile;
 return v_profile;
end; $$;
revoke all on function public.my_affiliate_profile() from public;
grant execute on function public.my_affiliate_profile() to authenticated;
create or replace function public.register_paid_affiliate_referral(p_order_nsu text, p_order_kind text, p_referred_user_id uuid default null, p_referred_barbershop_id uuid default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_code text; v_profile public.affiliate_profiles%rowtype; v_status text; v_user uuid; v_shop uuid;
begin
 if p_order_kind='subscription' then
   select affiliate_code,status,user_id,barbershop_id into v_code,v_status,v_user,v_shop from public.subscription_orders where order_nsu=p_order_nsu;
 elsif p_order_kind='public' then
   select affiliate_code,status,claimed_by,barbershop_id into v_code,v_status,v_user,v_shop from public.public_subscription_checkouts where order_nsu=p_order_nsu;
 else return jsonb_build_object('ok',false,'reason','invalid_order_kind'); end if;
 if v_status not in ('paid','claimed') then return jsonb_build_object('ok',false,'reason','payment_not_confirmed'); end if;
 if coalesce(v_code,'')='' then return jsonb_build_object('ok',true,'ignored',true); end if;
 select * into v_profile from public.affiliate_profiles where referral_code=upper(v_code) and active=true;
 if not found then return jsonb_build_object('ok',true,'ignored',true); end if;
 if v_profile.owner_id=coalesce(p_referred_user_id,v_user) then return jsonb_build_object('ok',true,'ignored',true,'reason','self_referral'); end if;
 insert into public.affiliate_referrals(affiliate_profile_id,referred_user_id,referred_barbershop_id,order_nsu,order_kind)
 values(v_profile.id,coalesce(p_referred_user_id,v_user),coalesce(p_referred_barbershop_id,v_shop),p_order_nsu,p_order_kind)
 on conflict(order_nsu) do nothing;
 return jsonb_build_object('ok',true);
end; $$;
revoke all on function public.register_paid_affiliate_referral(text,text,uuid,uuid) from public;
grant execute on function public.register_paid_affiliate_referral(text,text,uuid,uuid) to service_role;

create or replace function public.claim_affiliate_annual_reward()
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 v_profile public.affiliate_profiles%rowtype;
 v_license public.access_licenses%rowtype;
 v_shop public.barbershops%rowtype;
 v_total integer;
 v_used integer;
 v_price integer := 29999;
 v_start timestamptz;
 v_end timestamptz;
 v_order text := 'AFF-'||replace(gen_random_uuid()::text,'-','');
begin
 if auth.uid() is null then return jsonb_build_object('ok',false,'reason','not_authenticated'); end if;
 select * into v_profile from public.affiliate_profiles where owner_id=auth.uid() and active=true;
 if not found then return jsonb_build_object('ok',false,'reason','affiliate_not_found'); end if;
 select * into v_license from public.access_licenses where user_id=auth.uid() for update;
 if not found then return jsonb_build_object('ok',false,'reason','license_not_found'); end if;
 if coalesce(v_license.access_expires_at,v_license.trial_expires_at,now()) > now() then
   return jsonb_build_object('ok',false,'reason','plan_not_expired');
 end if;
 select coalesce(sum(reward_cents),0) into v_total from public.affiliate_referrals
  where affiliate_profile_id=v_profile.id and status='confirmed' and consumed_at is null;
 if v_total < v_price then return jsonb_build_object('ok',false,'reason','insufficient_referrals','available_cents',v_total,'required_cents',v_price); end if;
 select * into v_shop from public.barbershops where owner_id=auth.uid() order by created_at desc limit 1;
 if not found then return jsonb_build_object('ok',false,'reason','barbershop_not_found'); end if;
 v_used := (select count(*) from public.affiliate_referrals where affiliate_profile_id=v_profile.id and status='confirmed' and consumed_at is null);
 v_start := now();
 v_end := v_start + interval '12 months';
 update public.access_licenses set status='active',access_type='paid_access',access_started_at=v_start,access_expires_at=v_end,
  observacao='Renovação anual gratuita pelo Programa de Afiliados',updated_at=now() where user_id=auth.uid();
 update public.barbershops set plano='anual',assinatura_status='active',
  assinatura_vencimento=(v_end at time zone 'America/Sao_Paulo')::date where id=v_shop.id;
 update public.affiliate_referrals set consumed_at=now()
  where affiliate_profile_id=v_profile.id and status='confirmed' and consumed_at is null;
 insert into public.affiliate_rewards(affiliate_profile_id,renewal_order_nsu,referrals_used,annual_price_cents,access_expires_at)
 values(v_profile.id,v_order,v_used,v_price,v_end);
 insert into public.access_history(user_id,barbershop_id,acao,prazo_anterior,novo_prazo,vencimento_anterior,novo_vencimento,observacao)
 values(auth.uid(),v_shop.id,'renovacao_afiliados',null,'anual',v_license.access_expires_at,v_end,
  'Ano gratuito concedido pelo Programa de Afiliados. Valor anual coberto: R$ 299,99. Excedente descartado.');
 return jsonb_build_object('ok',true,'expires_at',v_end,'annual_price_cents',v_price,'referrals_used',v_used);
end; $$;
revoke all on function public.claim_affiliate_annual_reward() from public;
grant execute on function public.claim_affiliate_annual_reward() to authenticated;


-- One referral reward per referred barber, even if the same account renews later.
create unique index if not exists affiliate_referrals_one_per_referred_user
on public.affiliate_referrals(referred_user_id)
where referred_user_id is not null;

create or replace function public.register_paid_affiliate_referral(
 p_order_nsu text, p_order_kind text,
 p_referred_user_id uuid default null, p_referred_barbershop_id uuid default null
)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 v_code text; v_profile public.affiliate_profiles%rowtype;
 v_status text; v_user uuid; v_shop uuid; v_plan text;
begin
 if p_order_kind='subscription' then
   select affiliate_code,status,user_id,barbershop_id,plan into v_code,v_status,v_user,v_shop,v_plan
   from public.subscription_orders where order_nsu=p_order_nsu;
 elsif p_order_kind='public' then
   select affiliate_code,status,claimed_by,barbershop_id,plan into v_code,v_status,v_user,v_shop,v_plan
   from public.public_subscription_checkouts where order_nsu=p_order_nsu;
 else return jsonb_build_object('ok',false,'reason','invalid_order_kind'); end if;
 if v_status not in ('paid','claimed') then return jsonb_build_object('ok',false,'reason','payment_not_confirmed'); end if;
 if v_plan is distinct from 'anual' then return jsonb_build_object('ok',true,'ignored',true,'reason','plan_not_eligible'); end if;
 if coalesce(v_code,'')='' then return jsonb_build_object('ok',true,'ignored',true); end if;
 select * into v_profile from public.affiliate_profiles where referral_code=upper(v_code) and active=true;
 if not found then return jsonb_build_object('ok',true,'ignored',true,'reason','invalid_affiliate_code'); end if;
 if v_profile.owner_id=coalesce(p_referred_user_id,v_user) then return jsonb_build_object('ok',true,'ignored',true,'reason','self_referral'); end if;
 insert into public.affiliate_referrals(affiliate_profile_id,referred_user_id,referred_barbershop_id,order_nsu,order_kind)
 values(v_profile.id,coalesce(p_referred_user_id,v_user),coalesce(p_referred_barbershop_id,v_shop),p_order_nsu,p_order_kind)
 on conflict do nothing;
 return jsonb_build_object('ok',true);
end; $$;
revoke all on function public.register_paid_affiliate_referral(text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.register_paid_affiliate_referral(text,text,uuid,uuid) to service_role;
