-- =============================================================================
-- F3 (suite) — Correction E1 (revue 04E) : concurrence dans attach_member
-- =============================================================================
-- À appliquer APRÈS 20261117130000_f3_member_guards_platform_active_legacy.sql,
-- qui n'est pas modifiée. Seule public.attach_member est redéfinie ; les règles
-- R1 à R5 (ADR-0087) sont inchangées.
--
-- Défaut E1 (reproduit avec deux sessions réelles) :
--   * le verrou portait sur le tenant de l'APPELANT : deux admins de tenants
--     différents ne s'excluent pas ;
--   * le profil cible était lu sans verrou : en READ COMMITTED, la seconde
--     session voyait la cible « sans tenant » tant que la première n'avait pas
--     validé ;
--   * ON CONFLICT DO UPDATE était inconditionnel : après la validation de la
--     première session, la seconde réécrivait tenant_id sur la nouvelle version
--     de la ligne ;
--   * le nombre de lignes écrites n'était pas contrôlé.
--
-- Correction :
--   1. ordre des verrous fixe : tenant de l'appelant (FOR UPDATE), puis profil
--      cible (FOR UPDATE) ; toutes les vérifications de la cible sont faites
--      APRÈS l'obtention du verrou (relecture de la dernière version validée) ;
--   2. si la cible n'a pas encore de profil (rien à verrouiller), la course se
--      résout sur la clé primaire : le DO UPDATE est conditionnel
--      (tenant_id IS NULL ou déjà égal au tenant de l'appelant) ;
--   3. GET DIAGNOSTICS ROW_COUNT : exactement une ligne doit être écrite, sinon
--      erreur explicite ; l'exception annule l'appel entier (aucune écriture
--      partielle : l'UPSERT est la seule écriture de la fonction) ;
--   4. course sur un compte sans profil où la perdante heurte l'index unique
--      non arbitre profiles_email_key (23505) — correction G1 (revue 04G) :
--      la violation n'est convertie en erreur métier QUE si, simultanément,
--        a) GET STACKED DIAGNOSTICS désigne public.profiles / profiles_email_key ;
--        b) le profil de la cible existe, porte exactement l'email inséré
--           (l'email étant unique, c'est donc lui qui a provoqué le conflit) ;
--        c) son tenant_id est NON NUL et différent du tenant de l'appelant.
--      Dans tous les autres cas (autre contrainte, cible libre, même tenant,
--      cible absente, situation non démontrée), l'erreur d'origine est relancée
--      par RAISE sans paramètre (SQLSTATE, contrainte et message conservés).
--
-- Visibilité transactionnelle (démontrée par les tests) :
--   * le contrôle d'unicité B-tree attend la fin d'une transaction concurrente
--     en cours et ne lève 23505 que si elle a VALIDÉ ;
--   * attach_member est VOLATILE : en READ COMMITTED, l'instruction exécutée dans
--     le gestionnaire prend un nouvel instantané et voit la ligne validée ;
--   * en REPEATABLE READ / SERIALIZABLE, l'instantané est figé : la ligne peut
--     être invisible, la condition b) échoue et l'erreur d'origine est relancée
--     (comportement sûr : jamais de conversion ni de succès).
--
-- Idempotente. Ne supprime aucune donnée.
-- =============================================================================

-- Décision du gestionnaire unique_violation, isolée pour être testée de façon
-- déterministe (la branche de conversion n'est atteignable qu'en concurrence).
-- SECURITY INVOKER : exécutée avec les droits de l'appelant ; seul attach_member
-- (propriétaire postgres) l'appelle. Aucun droit pour anon / authenticated.
create or replace function private.attach_member_email_conflict_is_concurrent(
  p_schema text,
  p_table text,
  p_constraint text,
  p_user_id uuid,
  p_email text,
  p_caller_tenant uuid
) returns boolean
language sql stable security invoker
set search_path = ''
as $$
  select coalesce(
           p_schema = 'public'
       and p_table = 'profiles'
       and p_constraint = 'profiles_email_key'
       and p_caller_tenant is not null
       and exists (
             select 1
               from public.profiles p
              where p.id = p_user_id
                and p.email = p_email
                and p.tenant_id is not null
                and p.tenant_id <> p_caller_tenant
           ),
         false);
$$;
revoke all on function private.attach_member_email_conflict_is_concurrent(text, text, text, uuid, text, uuid)
  from public, anon, authenticated;

create or replace function public.attach_member(
  p_user_id uuid,
  p_role text default 'user',
  p_full_name text default null,
  p_phone text default null
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_caller_role text;
  v_caller_active boolean;
  v_tenant uuid;
  v_tenant_status text;
  v_target_found boolean;
  v_target_tenant uuid;
  v_target_role text;
  v_email text;
  v_role text := case when lower(coalesce(p_role, '')) = 'admin' then 'admin' else 'user' end;
  v_other_admins integer;
  v_rows integer;
  v_err_schema text;
  v_err_table text;
  v_err_constraint text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select lower(p.role), p.is_active, p.tenant_id
    into v_caller_role, v_caller_active, v_tenant
    from public.profiles p where p.id = v_uid;
  if not found then raise exception 'forbidden: no profile'; end if;
  if v_caller_active is distinct from true then raise exception 'forbidden: account deactivated'; end if;
  if v_caller_role is distinct from 'admin' or v_tenant is null then
    raise exception 'forbidden: admin only';
  end if;

  -- Verrou 1 : tenant de l'appelant. Sérialise les changements de rôle du même
  -- tenant (règle R3).
  select t.status into v_tenant_status from public.tenants t where t.id = v_tenant for update;
  if v_tenant_status is null or v_tenant_status not in ('active', 'trial') then
    raise exception 'forbidden: tenant not active';
  end if;

  -- Verrou 2 : profil cible (E1). Une session concurrente qui détient la ligne
  -- est attendue ; la lecture porte ensuite sur la dernière version validée.
  select p.tenant_id, lower(p.role)
    into v_target_tenant, v_target_role
    from public.profiles p where p.id = p_user_id
    for update;
  v_target_found := found;

  if v_target_tenant is not null and v_target_tenant <> v_tenant then
    raise exception 'user belongs to another tenant';
  end if;

  select u.email into v_email from auth.users u where u.id = p_user_id;
  if v_email is null then raise exception 'unknown user'; end if;

  -- Règles R2 / R3 : rétrogradation d'un admin du tenant (données lues sous verrou)
  if v_target_found and v_target_tenant = v_tenant
     and v_target_role = 'admin' and v_role <> 'admin' then
    if p_user_id <> v_uid then
      raise exception 'forbidden: cannot demote another admin';
    end if;
    select count(*) into v_other_admins
      from public.profiles p
     where p.tenant_id = v_tenant and lower(p.role) = 'admin' and p.is_active and p.id <> v_uid;
    if v_other_admins = 0 then
      raise exception 'forbidden: last active admin';
    end if;
  end if;

  -- Règle R4 : is_active n'est jamais modifié ici.
  -- DO UPDATE conditionnel : couvre la course sur un compte SANS profil (aucune
  -- ligne à verrouiller ci-dessus) ; un profil rattaché entre-temps à un autre
  -- tenant n'est jamais réécrit.
  begin
    insert into public.profiles as pr (id, tenant_id, email, role, full_name, phone)
      values (p_user_id, v_tenant, v_email, v_role, p_full_name, p_phone)
    on conflict (id) do update
      set tenant_id = excluded.tenant_id,
          role = excluded.role,
          full_name = coalesce(excluded.full_name, pr.full_name),
          phone = coalesce(excluded.phone, pr.phone)
      where pr.tenant_id is null or pr.tenant_id = excluded.tenant_id;
    get diagnostics v_rows = row_count;
  exception when unique_violation then
    -- Course sur un compte sans profil : si les deux insertions franchissent
    -- simultanément le pré-contrôle de la clé primaire, la perdante peut
    -- heurter l'index unique non arbitre profiles_email_key, après validation
    -- de la gagnante. Conversion en erreur métier UNIQUEMENT si la décision
    -- ci-dessous l'établit (voir l'en-tête) ; sinon l'erreur d'origine est
    -- relancée telle quelle.
    get stacked diagnostics
      v_err_schema     = schema_name,
      v_err_table      = table_name,
      v_err_constraint = constraint_name;
    if private.attach_member_email_conflict_is_concurrent(
         v_err_schema, v_err_table, v_err_constraint, p_user_id, v_email, v_tenant) then
      raise exception 'user belongs to another tenant (concurrent insert)';
    end if;
    raise;
  end;

  if v_rows is distinct from 1 then
    raise exception 'user belongs to another tenant (concurrent attach)';
  end if;
end $$;
revoke all on function public.attach_member(uuid, text, text, text) from public, anon;
grant execute on function public.attach_member(uuid, text, text, text) to authenticated, service_role;
