-- =============================================================================
-- Bris de glace : accès support en lecture seule, limité et tracé (ADR-0105)
-- =============================================================================
-- Avant : le « bris de glace » du Hub écrivait une ligne d'audit et affichait un
-- bandeau local, mais n'ouvrait l'accès à rien et ne se souvenait de rien.
-- Désormais :
--   - public.hub_break_glass_grants garde chaque accès (motif, échéance,
--     révocation) : le bandeau du Hub est lu en base et survit au rechargement ;
--   - public.hub_grant_break_glass / hub_revoke_break_glass ouvrent et ferment
--     l'accès (super-administrateur seulement, durée 15 à 240 minutes) ;
--   - public.hub_break_glass_documents / hub_break_glass_document donnent la
--     lecture des factures, devis et clients de l'organisation UNIQUEMENT pendant
--     un accès actif du super-administrateur qui appelle, et inscrivent chaque
--     consultation dans hub_audit_logs dans la même transaction.
-- Aucune écriture sur les données de l'organisation n'est possible par ce chemin.
-- Rejouable sans risque.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Table des accès
-- -----------------------------------------------------------------------------
create table if not exists public.hub_break_glass_grants (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  granted_to uuid not null references auth.users(id),
  reason text not null check (char_length(btrim(reason)) >= 10),
  scope text[] not null default array['invoices', 'quotes', 'clients'],
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id),
  constraint hub_break_glass_grants_expiry check (expires_at > created_at)
);

create index if not exists idx_hub_break_glass_active
  on public.hub_break_glass_grants (granted_to, tenant_id, expires_at desc)
  where revoked_at is null;

alter table public.hub_break_glass_grants enable row level security;

drop policy if exists hub_break_glass_grants_select on public.hub_break_glass_grants;
create policy hub_break_glass_grants_select on public.hub_break_glass_grants
  for select to authenticated
  using (public.is_superadmin());
-- Aucune politique INSERT / UPDATE / DELETE : seules les fonctions ci-dessous écrivent.

revoke all on table public.hub_break_glass_grants from anon;
grant select on table public.hub_break_glass_grants to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Accès actif du super-administrateur courant (null si aucun)
-- -----------------------------------------------------------------------------
create or replace function public.hub_active_break_glass_grant(p_tenant_id uuid)
returns public.hub_break_glass_grants
language sql
stable
security definer
set search_path = public
as $$
  select g.*
  from public.hub_break_glass_grants g
  where g.tenant_id = p_tenant_id
    and g.granted_to = auth.uid()
    and g.revoked_at is null
    and g.expires_at > now()
  order by g.expires_at desc
  limit 1;
$$;

revoke all on function public.hub_active_break_glass_grant(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Ouvrir un accès
-- -----------------------------------------------------------------------------
create or replace function public.hub_grant_break_glass(p_tenant_id uuid, p_reason text, p_minutes int default 60)
returns public.hub_break_glass_grants
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_grant public.hub_break_glass_grants;
begin
  if auth.uid() is null or not public.is_superadmin() then
    raise exception 'Accès refusé : privilèges superadmin requis' using errcode = '42501';
  end if;
  if char_length(v_reason) < 10 then
    raise exception 'BREAK_GLASS_REASON: motif circonstancié requis (10 caractères minimum).' using errcode = 'P0001';
  end if;
  if p_minutes is null or p_minutes < 15 or p_minutes > 240 then
    raise exception 'BREAK_GLASS_DURATION: durée entre 15 et 240 minutes.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.tenants where id = p_tenant_id) then
    raise exception 'BREAK_GLASS_TENANT: organisation introuvable.' using errcode = 'P0001';
  end if;

  -- Un seul accès actif par administrateur et par organisation : le précédent est clos.
  update public.hub_break_glass_grants
     set revoked_at = now(), revoked_by = auth.uid()
   where tenant_id = p_tenant_id
     and granted_to = auth.uid()
     and revoked_at is null
     and expires_at > now();

  insert into public.hub_break_glass_grants (tenant_id, granted_to, reason, expires_at)
  values (p_tenant_id, auth.uid(), v_reason, now() + make_interval(mins => p_minutes))
  returning * into v_grant;

  perform public.log_hub_action(
    'tenant.break_glass_access', 'tenant', p_tenant_id::text, p_tenant_id, v_reason,
    jsonb_build_object('mode', 'READ_ONLY_SUPPORT', 'grantId', v_grant.id, 'expiresAt', v_grant.expires_at,
                       'minutes', p_minutes, 'scope', to_jsonb(v_grant.scope))
  );

  return v_grant;
end;
$$;

revoke all on function public.hub_grant_break_glass(uuid, text, int) from public, anon;
grant execute on function public.hub_grant_break_glass(uuid, text, int) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Fermer un accès avant son échéance
-- -----------------------------------------------------------------------------
create or replace function public.hub_revoke_break_glass(p_grant_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid;
begin
  if auth.uid() is null or not public.is_superadmin() then
    raise exception 'Accès refusé : privilèges superadmin requis' using errcode = '42501';
  end if;

  update public.hub_break_glass_grants
     set revoked_at = now(), revoked_by = auth.uid()
   where id = p_grant_id
     and revoked_at is null
     and expires_at > now()
  returning tenant_id into v_tenant;

  if v_tenant is null then
    return false;
  end if;

  perform public.log_hub_action(
    'tenant.break_glass_revoke', 'tenant', v_tenant::text, v_tenant, 'Fin anticipée de l''accès support',
    jsonb_build_object('grantId', p_grant_id)
  );
  return true;
end;
$$;

revoke all on function public.hub_revoke_break_glass(uuid) from public, anon;
grant execute on function public.hub_revoke_break_glass(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Garde commune : accès actif requis pour ce type de document
-- -----------------------------------------------------------------------------
create or replace function public.hub_require_break_glass(p_tenant_id uuid, p_kind text)
returns public.hub_break_glass_grants
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_grant public.hub_break_glass_grants;
begin
  if auth.uid() is null or not public.is_superadmin() then
    raise exception 'Accès refusé : privilèges superadmin requis' using errcode = '42501';
  end if;
  if p_kind not in ('invoices', 'quotes', 'clients') then
    raise exception 'BREAK_GLASS_KIND: type de document inconnu (%).', p_kind using errcode = 'P0001';
  end if;
  v_grant := public.hub_active_break_glass_grant(p_tenant_id);
  if v_grant.id is null or not (p_kind = any (v_grant.scope)) then
    raise exception 'BREAK_GLASS_REQUIRED: aucun accès support actif pour cette organisation.'
      using errcode = 'P0001', hint = 'Ouvrez un accès « bris de glace » depuis la vue 360 de l''organisation.';
  end if;
  return v_grant;
end;
$$;

revoke all on function public.hub_require_break_glass(uuid, text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6a. Recherche sans accents ni majuscules : chaque mot saisi doit être présent, comme dans toutes les listes du Hub
-- -----------------------------------------------------------------------------
create or replace function public.hub_text_matches(p_text text, p_search text)
returns boolean
language sql
immutable
set search_path = public
as $$
  with folded as (
    select translate(lower(coalesce(p_text, '')), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy') as haystack,
           translate(lower(coalesce(p_search, '')), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy') as needle
  )
  select not exists (
    select 1 from folded, regexp_split_to_table(folded.needle, '\s+') as word
     where word <> '' and position(word in folded.haystack) = 0
  );
$$;

revoke all on function public.hub_text_matches(text, text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. Liste en lecture seule (recherche + pagination), consultation tracée
-- -----------------------------------------------------------------------------
create or replace function public.hub_break_glass_documents(
  p_tenant_id uuid,
  p_kind text,
  p_search text default null,
  p_limit int default 50,
  p_offset int default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_grant public.hub_break_glass_grants;
  v_tenant text := p_tenant_id::text;
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_total int;
  v_rows jsonb;
begin
  v_grant := public.hub_require_break_glass(p_tenant_id, p_kind);

  if p_kind = 'invoices' then
    select count(*) into v_total from public.invoices i
     where i.tenant_id = v_tenant and i.deleted_at is null
       and (v_search is null or public.hub_text_matches(coalesce(i.number, '') || ' ' || coalesce(i.client_name, '') || ' ' || coalesce(i.subject, ''), v_search));
    select coalesce(jsonb_agg(r order by r.sort_date desc nulls last, r.number desc), '[]'::jsonb) into v_rows from (
      select i.id, i.number, i.client_name, i.subject, i.date, i.due_date, i.total, i.status, coalesce(i.date, i.created_at) as sort_date
        from public.invoices i
       where i.tenant_id = v_tenant and i.deleted_at is null
         and (v_search is null or public.hub_text_matches(coalesce(i.number, '') || ' ' || coalesce(i.client_name, '') || ' ' || coalesce(i.subject, ''), v_search))
       order by coalesce(i.date, i.created_at) desc nulls last, i.number desc
       limit v_limit offset v_offset
    ) r;
  elsif p_kind = 'quotes' then
    select count(*) into v_total from public.quotes q
     where q.tenant_id = v_tenant and q.deleted_at is null
       and (v_search is null or public.hub_text_matches(coalesce(q.number, '') || ' ' || coalesce(q.client_name, '') || ' ' || coalesce(q.subject, ''), v_search));
    select coalesce(jsonb_agg(r order by r.sort_date desc nulls last, r.number desc), '[]'::jsonb) into v_rows from (
      select q.id, q.number, q.client_name, q.subject, q.date, q.valid_until, q.total, q.status, coalesce(q.date, q.created_at) as sort_date
        from public.quotes q
       where q.tenant_id = v_tenant and q.deleted_at is null
         and (v_search is null or public.hub_text_matches(coalesce(q.number, '') || ' ' || coalesce(q.client_name, '') || ' ' || coalesce(q.subject, ''), v_search))
       order by coalesce(q.date, q.created_at) desc nulls last, q.number desc
       limit v_limit offset v_offset
    ) r;
  else
    select count(*) into v_total from public.clients c
     where c.tenant_id = v_tenant and c.deleted_at is null
       and (v_search is null or public.hub_text_matches(coalesce(c.name, '') || ' ' || coalesce(c.email, '') || ' ' || coalesce(c.phone, ''), v_search));
    select coalesce(jsonb_agg(r order by r.name), '[]'::jsonb) into v_rows from (
      select c.id, c.name, c.email, c.phone, c.address, c.status, c.created_at
        from public.clients c
       where c.tenant_id = v_tenant and c.deleted_at is null
         and (v_search is null or public.hub_text_matches(coalesce(c.name, '') || ' ' || coalesce(c.email, '') || ' ' || coalesce(c.phone, ''), v_search))
       order by c.name
       limit v_limit offset v_offset
    ) r;
  end if;

  perform public.log_hub_action(
    'tenant.break_glass_view', 'tenant', p_tenant_id::text, p_tenant_id, v_grant.reason,
    jsonb_build_object('grantId', v_grant.id, 'kind', p_kind, 'search', v_search, 'offset', v_offset,
                       'returned', jsonb_array_length(v_rows))
  );

  return jsonb_build_object(
    'kind', p_kind, 'total', v_total, 'limit', v_limit, 'offset', v_offset, 'rows', v_rows,
    'grant', jsonb_build_object('id', v_grant.id, 'expiresAt', v_grant.expires_at, 'reason', v_grant.reason)
  );
end;
$$;

revoke all on function public.hub_break_glass_documents(uuid, text, text, int, int) from public, anon;
grant execute on function public.hub_break_glass_documents(uuid, text, text, int, int) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Détail d'un document (lignes, règlements), consultation tracée
-- -----------------------------------------------------------------------------
create or replace function public.hub_break_glass_document(p_tenant_id uuid, p_kind text, p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_grant public.hub_break_glass_grants;
  v_tenant text := p_tenant_id::text;
  v_doc jsonb;
begin
  v_grant := public.hub_require_break_glass(p_tenant_id, p_kind);

  if p_kind = 'invoices' then
    select to_jsonb(i) - 'tenant_id'
           || jsonb_build_object(
                'items', coalesce((select jsonb_agg(jsonb_build_object('description', it.description, 'quantity', it.quantity,
                                     'unit_price', it.unit_price, 'total', it.total) order by it.id)
                                   from public.invoice_items it where it.invoice_id = i.id and it.tenant_id = v_tenant), '[]'::jsonb),
                'payments', coalesce((select jsonb_agg(jsonb_build_object('date', p.date, 'amount', p.amount,
                                     'method', p.payment_method, 'reference', p.reference) order by p.date)
                                   from public.payments p where p.invoice_id = i.id and p.tenant_id = v_tenant and p.deleted_at is null), '[]'::jsonb))
      into v_doc
      from public.invoices i
     where i.id = p_id and i.tenant_id = v_tenant and i.deleted_at is null;
  elsif p_kind = 'quotes' then
    select to_jsonb(q) - 'tenant_id'
           || jsonb_build_object(
                'items', coalesce((select jsonb_agg(jsonb_build_object('description', it.description, 'quantity', it.quantity,
                                     'unit_price', it.unit_price, 'total', it.total) order by it.id)
                                   from public.quote_items it where it.quote_id = q.id and it.tenant_id = v_tenant), '[]'::jsonb))
      into v_doc
      from public.quotes q
     where q.id = p_id and q.tenant_id = v_tenant and q.deleted_at is null;
  else
    select to_jsonb(c) - 'tenant_id'
           || jsonb_build_object(
                'invoices_count', (select count(*) from public.invoices i where i.client_id = c.id and i.tenant_id = v_tenant and i.deleted_at is null),
                'quotes_count', (select count(*) from public.quotes q where q.client_id = c.id and q.tenant_id = v_tenant and q.deleted_at is null))
      into v_doc
      from public.clients c
     where c.id = p_id and c.tenant_id = v_tenant and c.deleted_at is null;
  end if;

  if v_doc is null then
    raise exception 'BREAK_GLASS_NOT_FOUND: document introuvable pour cette organisation.' using errcode = 'P0001';
  end if;

  perform public.log_hub_action(
    'tenant.break_glass_view_document', 'tenant', p_tenant_id::text, p_tenant_id, v_grant.reason,
    jsonb_build_object('grantId', v_grant.id, 'kind', p_kind, 'documentId', p_id)
  );

  return jsonb_build_object('kind', p_kind, 'document', v_doc,
    'grant', jsonb_build_object('id', v_grant.id, 'expiresAt', v_grant.expires_at, 'reason', v_grant.reason));
end;
$$;

revoke all on function public.hub_break_glass_document(uuid, text, text) from public, anon;
grant execute on function public.hub_break_glass_document(uuid, text, text) to authenticated;
