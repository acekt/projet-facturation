-- =============================================================================
-- Brouillons acceptés par le Cloud, échéance d'essai, KPI sans brouillon (ADR-0106)
-- =============================================================================
-- 1. Le poste enregistre des brouillons de facture et de devis (statuts « draft » et
--    « BROUILLON »), mais les contraintes du Cloud (20261028_schema_hardening) ne
--    les acceptaient pas : chaque brouillon était refusé, avec ses lignes, et restait
--    en échec de synchronisation. Les listes du Cloud reprennent maintenant exactement
--    celles de la base du poste : ce que le poste enregistre, le Cloud l'accepte.
-- 2. L'agrégation quotidienne ne compte ni les brouillons ni les factures annulées
--    dans le nombre de factures et le chiffre d'affaires.
-- 3. « Jours avant échéance » n'utilise la fin d'essai que pour une organisation à
--    l'essai : une organisation devenue cliente sans date de licence (illimitée)
--    déclenchait une alerte d'expiration à cause de son ancien essai.
-- 4. L'évaluation des alertes est protégée contre deux appels simultanés, et compte les
--    jours avant échéance comme les écrans.
-- Rejouable sans risque. Aucune ligne existante n'est modifiée.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Statuts des factures et des devis
-- -----------------------------------------------------------------------------
alter table public.invoices drop constraint if exists check_invoices_status;
alter table public.invoices add constraint check_invoices_status
  check (status in (
    'UNPAID', 'PAID', 'PARTIALLY_PAID', 'CANCELLED', 'OVERDUE',
    'pending', 'sent', 'open', 'paid', 'partially_paid', 'partial', 'cancelled',
    'draft', 'BROUILLON'
  )) not valid;

alter table public.quotes drop constraint if exists check_quotes_status;
alter table public.quotes add constraint check_quotes_status
  check (status in (
    'EN_ATTENTE', 'VALIDE', 'REFUSE', 'BROUILLON', 'ENVOYE', 'CONVERTI', 'EXPIRE', 'EXPIRED',
    'draft', 'sent', 'accepted', 'rejected', 'converti'
  )) not valid;

-- Validation des lignes existantes : une ancienne valeur inattendue est signalée, sans bloquer la migration.
do $$
begin
  alter table public.invoices validate constraint check_invoices_status;
exception when check_violation then
  raise notice 'check_invoices_status : des factures existantes ont un statut inattendu (contrainte appliquée aux nouvelles écritures)';
end $$;

do $$
begin
  alter table public.quotes validate constraint check_quotes_status;
exception when check_violation then
  raise notice 'check_quotes_status : des devis existants ont un statut inattendu (contrainte appliquée aux nouvelles écritures)';
end $$;

-- -----------------------------------------------------------------------------
-- 2. Agrégation quotidienne : ni brouillon, ni facture annulée
-- -----------------------------------------------------------------------------
create or replace function public.hub_collect_daily_kpis(p_date date default (now() - interval '1 day')::date)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant record;
  v_invoices_count int;
  v_quotes_count int;
  v_revenue numeric;
  v_paid numeric;
  v_active_users int;
  v_sync_count int;
  v_sync_errors int;
  v_avg_duration int;
  v_count int := 0;
begin
  for v_tenant in select id from public.tenants loop
    -- Factures émises créées ce jour (ni brouillon, ni annulée)
    select count(*), coalesce(sum(total), 0)
    into v_invoices_count, v_revenue
    from public.invoices
    where tenant_id = v_tenant.id::text
      and deleted_at is null
      and upper(coalesce(status, '')) not in ('DRAFT', 'BROUILLON', 'CANCELLED', 'ANNULEE')
      and date(created_at) = p_date;

    -- Règlements perçus ce jour
    select coalesce(sum(amount), 0)
    into v_paid
    from public.payments
    where tenant_id = v_tenant.id::text
      and deleted_at is null
      and date(created_at) = p_date;

    -- Devis créés ce jour (hors brouillons)
    select count(*)
    into v_quotes_count
    from public.quotes
    where tenant_id = v_tenant.id::text
      and deleted_at is null
      and upper(coalesce(status, '')) not in ('DRAFT', 'BROUILLON')
      and date(created_at) = p_date;

    -- Utilisateurs actifs (ayant exécuté une synchro ce jour)
    select count(distinct user_id)
    into v_active_users
    from public.sync_runs
    where tenant_id = v_tenant.id
      and date(created_at) = p_date;

    -- Métriques de synchronisation
    select count(*), coalesce(sum(case when error_count > 0 then 1 else 0 end), 0), coalesce(avg(duration_ms)::int, 0)
    into v_sync_count, v_sync_errors, v_avg_duration
    from public.sync_runs
    where tenant_id = v_tenant.id
      and date(created_at) = p_date;

    -- Insertion ou mise à jour idempotente
    insert into public.kpi_tenant_daily (
      tenant_id, metric_date, documents_created, invoices_count, quotes_count,
      total_revenue_xaf, total_paid_xaf, active_users_count, sync_count,
      sync_errors_count, avg_sync_duration_ms, updated_at
    ) values (
      v_tenant.id, p_date, (v_invoices_count + v_quotes_count), v_invoices_count, v_quotes_count,
      v_revenue, v_paid, v_active_users, v_sync_count,
      v_sync_errors, v_avg_duration, now()
    )
    on conflict (tenant_id, metric_date) do update set
      documents_created = excluded.documents_created,
      invoices_count = excluded.invoices_count,
      quotes_count = excluded.quotes_count,
      total_revenue_xaf = excluded.total_revenue_xaf,
      total_paid_xaf = excluded.total_paid_xaf,
      active_users_count = excluded.active_users_count,
      sync_count = excluded.sync_count,
      sync_errors_count = excluded.sync_errors_count,
      avg_sync_duration_ms = excluded.avg_sync_duration_ms,
      updated_at = now();

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Valeur des métriques d'alerte : fin d'essai réservée aux organisations à l'essai
-- -----------------------------------------------------------------------------
create or replace function public.hub_metric_value(p_metric text, p_tenant_id uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_val numeric := 0;
begin
  case p_metric
    when 'sync_errors_count' then
      -- Erreurs de synchronisation des dernières 24 heures
      select coalesce(sum(error_count), 0) into v_val
      from public.sync_runs
      where tenant_id = p_tenant_id
        and coalesce(started_at, created_at) >= now() - interval '24 hours';

    when 'days_since_last_sync' then
      -- Jours depuis la dernière synchronisation du poste le plus récent (0 sans poste)
      select coalesce(floor(extract(epoch from (now() - max(last_sync_at))) / 86400), 0) into v_val
      from public.sync_devices
      where tenant_id = p_tenant_id;

    when 'days_before_expiry' then
      -- Jours avant l'échéance de licence, ou de fin d'essai pour une organisation à l'essai ; 9999 sans échéance.
      -- Arrondi supérieur, comme sur les écrans du Hub et du poste (une alerte annonçait un jour de moins).
      select coalesce(ceil(extract(epoch from (coalesce(license_expires_at, case when status = 'trial' then trial_ends_at end) - now())) / 86400), 9999)
        into v_val
      from public.tenants
      where id = p_tenant_id;

    else
      -- Repli : KPI journalier agrégé le plus récent
      select coalesce(sync_errors_count, 0) into v_val
      from public.kpi_tenant_daily
      where tenant_id = p_tenant_id
      order by metric_date desc
      limit 1;
  end case;

  return coalesce(v_val, 0);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Évaluation des alertes : identique à 20261227120000, avec un verrou
-- -----------------------------------------------------------------------------
create or replace function public.hub_evaluate_alerts()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant record;
  v_rule record;
  v_val numeric;
  v_triggered boolean;
  v_current_alert record;
  v_alerts_created int := 0;
begin
  -- Super-administrateur, ou appel sans session utilisateur (pg_cron, service_role).
  if auth.uid() is not null and not public.is_superadmin() then
    raise exception 'hub_evaluate_alerts : réservé au super-administrateur' using errcode = '42501';
  end if;

  -- Deux pages ouvertes en même temps évaluaient chacune les règles et créaient l'alerte en double : la seconde
  -- évaluation attend la fin de la première.
  perform pg_advisory_xact_lock(hashtext('hub_evaluate_alerts'));

  for v_tenant in select id, name from public.tenants loop
    for v_rule in select * from public.alert_rules where is_active = true loop
      v_val := public.hub_metric_value(v_rule.metric_name, v_tenant.id);

      v_triggered := case
        when v_rule.operator = 'gt'  then v_val >  v_rule.threshold
        when v_rule.operator = 'gte' then v_val >= v_rule.threshold
        when v_rule.operator = 'lt'  then v_val <  v_rule.threshold
        when v_rule.operator = 'lte' then v_val <= v_rule.threshold
        when v_rule.operator = 'eq'  then v_val =  v_rule.threshold
        else false
      end;

      -- Alerte en cours (ouverte ou prise en compte) pour cette règle et cette organisation
      select * into v_current_alert
      from public.alerts
      where tenant_id = v_tenant.id
        and rule_id = v_rule.id
        and status in ('open', 'acknowledged')
      order by created_at desc
      limit 1;

      if v_triggered then
        -- Une alerte clôturée à la main n'est pas recréée pendant 24 h, même si la condition persiste :
        -- sinon « Clôturer » la faisait réapparaître à l'évaluation suivante.
        if v_current_alert.id is null and not exists (
          select 1 from public.alerts
          where tenant_id = v_tenant.id
            and rule_id = v_rule.id
            and status = 'resolved'
            and resolved_at > now() - interval '24 hours'
            and not (metadata ? 'auto_resolved_at')
        ) then
          insert into public.alerts (tenant_id, rule_id, title, message, severity, status, metadata)
          values (
            v_tenant.id,
            v_rule.id,
            v_rule.name,
            format('Alerte déclenchée pour %s : %s (valeur : %s, seuil : %s %s)',
                   v_tenant.name, v_rule.name, v_val, v_rule.operator, v_rule.threshold),
            v_rule.severity,
            'open',
            jsonb_build_object(
              'metric_name', v_rule.metric_name,
              'current_value', v_val,
              'threshold', v_rule.threshold,
              'operator', v_rule.operator,
              'triggered_at', now()
            )
          );
          v_alerts_created := v_alerts_created + 1;
        end if;
      elsif v_current_alert.id is not null then
        -- La métrique est revenue dans la norme : résolution automatique
        update public.alerts
        set status = 'resolved',
            resolved_at = now(),
            metadata = metadata || jsonb_build_object('auto_resolved_at', now(), 'resolved_value', v_val)
        where id = v_current_alert.id;
      end if;
    end loop;
  end loop;

  return v_alerts_created;
end;
$$;

revoke all on function public.hub_evaluate_alerts() from public, anon;
grant execute on function public.hub_evaluate_alerts() to authenticated, service_role;
