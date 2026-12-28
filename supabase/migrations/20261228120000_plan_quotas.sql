-- =============================================================================
-- Quotas des formules : utilisateurs et postes (ADR-0105, décision du 28/12/2026)
-- =============================================================================
-- Les formules (public.plans) annoncent max_users et max_devices, mais rien ne
-- les appliquait. Désormais, ces limites sont garanties côté Cloud :
--   - public.claim_device_seat : un poste réserve sa place AVANT de synchroniser ;
--     au-delà du quota, il est refusé avec l'utilisation courante (ex. 5/5).
--   - déclencheurs sur sync_devices et profiles : tout ajout au-delà du quota est
--     refusé, quel que soit le chemin (télémétrie, rattachement, écriture directe).
--   - public.hub_release_device : un super-administrateur libère un poste.
-- Une organisation déjà au-delà de son quota n'est pas modifiée : seuls les
-- AJOUTS sont refusés. Sans formule (plan_id nul), aucune limite n'est appliquée.
-- Un verrou consultatif par organisation empêche deux ajouts simultanés de
-- dépasser la limite. Rejouable sans risque.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Limites de la formule d'une organisation (null = illimité)
-- -----------------------------------------------------------------------------
create or replace function public.tenant_plan_limits(p_tenant_id uuid)
returns table (plan_name text, max_users int, max_devices int)
language sql
stable
security definer
set search_path = public
as $$
  select p.name, p.max_users, p.max_devices
  from public.tenants t
  join public.plans p on p.id = t.plan_id
  where t.id = p_tenant_id;
$$;

revoke all on function public.tenant_plan_limits(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Postes : refus d'un nouveau poste au-delà de max_devices
-- -----------------------------------------------------------------------------
create or replace function public.enforce_device_quota()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max int;
  v_plan text;
  v_used int;
begin
  select l.max_devices, l.plan_name into v_max, v_plan from public.tenant_plan_limits(new.tenant_id) l;
  if v_max is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('facturier:quota:devices:' || new.tenant_id::text));
  -- Un BEFORE INSERT se déclenche aussi pour « insert … on conflict do update » (télémétrie) :
  -- un poste déjà enregistré n'occupe pas de nouvelle place.
  if exists (select 1 from public.sync_devices where tenant_id = new.tenant_id and device_id = new.device_id) then
    return new;
  end if;
  select count(*) into v_used from public.sync_devices where tenant_id = new.tenant_id;
  if v_used >= v_max then
    raise exception 'QUOTA_DEVICES: quota de postes atteint (%/%) pour la formule %.', v_used, v_max, v_plan
      using errcode = 'P0001',
            hint = 'Libérez un poste depuis le Hub ou passez à une formule supérieure.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_device_quota on public.sync_devices;
create trigger trg_enforce_device_quota
  before insert on public.sync_devices
  for each row execute function public.enforce_device_quota();

-- -----------------------------------------------------------------------------
-- 3. Utilisateurs : refus d'un profil actif au-delà de max_users
--    (création, rattachement à l'organisation ou réactivation)
-- -----------------------------------------------------------------------------
create or replace function public.enforce_user_quota()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max int;
  v_plan text;
  v_used int;
begin
  if new.tenant_id is null or coalesce(new.is_active, true) = false or new.role = 'superadmin' then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and old.tenant_id is not distinct from new.tenant_id
     and coalesce(old.is_active, true) = true then
    return new; -- profil déjà compté : simple modification
  end if;

  select l.max_users, l.plan_name into v_max, v_plan from public.tenant_plan_limits(new.tenant_id) l;
  if v_max is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('facturier:quota:users:' || new.tenant_id::text));
  select count(*) into v_used
  from public.profiles
  where tenant_id = new.tenant_id
    and coalesce(is_active, true)
    and role <> 'superadmin'
    and id <> new.id;
  if v_used >= v_max then
    raise exception 'QUOTA_USERS: quota d''utilisateurs atteint (%/%) pour la formule %.', v_used, v_max, v_plan
      using errcode = 'P0001',
            hint = 'Désactivez un utilisateur ou passez à une formule supérieure.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_user_quota on public.profiles;
create trigger trg_enforce_user_quota
  before insert or update of tenant_id, is_active on public.profiles
  for each row execute function public.enforce_user_quota();

-- -----------------------------------------------------------------------------
-- 4. Réservation d'une place de poste (appelée par le desktop avant chaque synchro)
-- -----------------------------------------------------------------------------
create or replace function public.claim_device_seat(
  p_device_id text,
  p_device_name text default null,
  p_os text default null,
  p_app_version text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid;
  v_max int;
  v_plan text;
  v_used int;
begin
  if auth.uid() is null then
    raise exception 'Non authentifié' using errcode = '42501';
  end if;
  if coalesce(trim(p_device_id), '') = '' then
    raise exception 'Identifiant de poste manquant' using errcode = '22023';
  end if;
  select tenant_id into v_tenant from public.profiles where id = auth.uid();
  if v_tenant is null then
    raise exception 'Profil sans organisation' using errcode = '42501';
  end if;

  select l.max_devices, l.plan_name into v_max, v_plan from public.tenant_plan_limits(v_tenant) l;

  if exists (select 1 from public.sync_devices where tenant_id = v_tenant and device_id = p_device_id) then
    select count(*) into v_used from public.sync_devices where tenant_id = v_tenant;
    return jsonb_build_object('allowed', true, 'registered', true, 'used', v_used, 'max', v_max, 'plan', v_plan);
  end if;

  perform pg_advisory_xact_lock(hashtext('facturier:quota:devices:' || v_tenant::text));
  select count(*) into v_used from public.sync_devices where tenant_id = v_tenant;
  if v_max is not null and v_used >= v_max then
    return jsonb_build_object('allowed', false, 'registered', false, 'used', v_used, 'max', v_max, 'plan', v_plan);
  end if;

  insert into public.sync_devices (device_id, tenant_id, user_id, device_name, os, app_version, last_seen_at, last_status)
  values (p_device_id, v_tenant, auth.uid(), p_device_name, p_os, p_app_version, now(), 'pending')
  on conflict (device_id, tenant_id) do nothing;

  return jsonb_build_object('allowed', true, 'registered', true, 'used', v_used + 1, 'max', v_max, 'plan', v_plan);
end;
$$;

revoke all on function public.claim_device_seat(text, text, text, text) from public, anon;
grant execute on function public.claim_device_seat(text, text, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Libération d'un poste par un super-administrateur (Hub)
-- -----------------------------------------------------------------------------
create or replace function public.hub_release_device(p_tenant_id uuid, p_device_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted int;
begin
  if not public.is_superadmin() then
    raise exception 'Action réservée au super-administrateur.' using errcode = '42501';
  end if;
  delete from public.sync_devices where tenant_id = p_tenant_id and device_id = p_device_id;
  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$$;

revoke all on function public.hub_release_device(uuid, text) from public, anon;
grant execute on function public.hub_release_device(uuid, text) to authenticated;
