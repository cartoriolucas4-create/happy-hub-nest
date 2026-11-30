-- Repair the affiliate profile RPC and force PostgREST to refresh its schema cache.
-- The dashboard calls this RPC with no arguments; keep its composite return type
-- stable for the existing React client while making creation idempotent/concurrency-safe.

create or replace function public.my_affiliate_profile()
returns public.affiliate_profiles
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_shop public.barbershops%rowtype;
  v_profile public.affiliate_profiles%rowtype;
  v_code text;
begin
  if v_user_id is null then
    raise exception 'Não autenticado' using errcode = '28000';
  end if;

  -- Lock the owner's current barbershop so parallel page loads cannot race
  -- while provisioning the one-per-barbershop affiliate profile.
  select *
    into v_shop
    from public.barbershops
   where owner_id = v_user_id
   order by created_at desc
   limit 1
   for update;

  if not found then
    raise exception 'Barbearia não encontrada' using errcode = 'P0002';
  end if;

  select *
    into v_profile
    from public.affiliate_profiles
   where barbershop_id = v_shop.id;

  if found then
    -- Keep ownership synchronized if the shop owner was legitimately changed.
    if v_profile.owner_id is distinct from v_user_id then
      update public.affiliate_profiles
         set owner_id = v_user_id
       where id = v_profile.id
       returning * into v_profile;
    end if;
    return v_profile;
  end if;

  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

  insert into public.affiliate_profiles (barbershop_id, owner_id, referral_code)
  values (v_shop.id, v_user_id, v_code)
  on conflict (barbershop_id) do update
    set owner_id = excluded.owner_id
  returning * into v_profile;

  return v_profile;
end;
$$;

revoke all on function public.my_affiliate_profile() from public, anon;
grant execute on function public.my_affiliate_profile() to authenticated;

-- Ensure PostgREST immediately sees the exact function signature/return metadata.
notify pgrst, 'reload schema';
