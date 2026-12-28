-- =============================================================================
-- Migration : 20261227120000_hub_alerts_evaluation.sql
-- Vérification du Hub du 27/12/2026 (ADR-0104) : moteur d'alertes réellement opérationnel.
--
-- Constats :
--   - public.hub_evaluate_alerts() n'était appelée par rien (aucune tâche planifiée, aucun écran) :
--     le Centre d'alertes restait vide en production.
--   - Dédoublonnage limité aux alertes « open » : une alerte « prise en compte » (acknowledged) était
--     recréée à chaque évaluation.
--   - La métrique days_before_expiry lisait tenants.expires_at, colonne inexistante (license_expires_at) :
--     l'évaluation échouait dès que la règle « Licence proche expiration » était active.
--   - Fonctions SECURITY DEFINER exécutables par tout utilisateur connecté, sans contrôle de rôle.
--
-- Cette migration :
--   1. réécrit hub_metric_value (license_expires_at, sinon trial_ends_at) ;
--   2. réécrit hub_evaluate_alerts : réservée au super-administrateur (ou à un appel sans session, comme
--      pg_cron), dédoublonnage et auto-résolution sur open + acknowledged, pas de nouvelle alerte pendant
--      24 h après une clôture manuelle ;
--   3. garantit les trois règles par défaut (sans écraser une règle existante) ;
--   4. planifie l'évaluation toutes les 15 minutes si pg_cron est actif. Le Hub l'appelle aussi à
--      l'ouverture du Centre d'alertes, ce qui suffit sans pg_cron.
--
-- Idempotente. Ne supprime aucune donnée. Prérequis : migrations 20261021 (tables alert_rules / alerts)
-- et F3 20261117120000 (public.is_superadmin).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Valeur d'une métrique pour une organisation
-- ---------------------------------------------------------------------------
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
      -- Jours avant l'échéance de licence, ou de fin d'essai ; 9999 sans échéance
      select coalesce(floor(extract(epoch from (coalesce(license_expires_at, trial_ends_at) - now())) / 86400), 9999)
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

-- ---------------------------------------------------------------------------
-- 2. Évaluation des règles : création dédoublonnée et résolution automatique
-- ---------------------------------------------------------------------------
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

revoke all on function public.hub_metric_value(text, uuid) from public, anon;
grant execute on function public.hub_metric_value(text, uuid) to authenticated, service_role;

revoke all on function public.hub_evaluate_alerts() from public, anon;
grant execute on function public.hub_evaluate_alerts() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Règles par défaut (une règle existante n'est jamais modifiée)
-- ---------------------------------------------------------------------------
insert into public.alert_rules (name, code, metric_name, threshold, operator, severity)
values
  ('Erreurs de synchro répétées', 'sync_errors_high', 'sync_errors_count', 5, 'gte', 'critical'),
  ('Poste non synchronisé > 7j', 'device_stale_7d', 'days_since_last_sync', 7, 'gte', 'warning'),
  ('Licence proche expiration (15j)', 'license_expiring_soon', 'days_before_expiry', 15, 'lte', 'info')
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Planification toutes les 15 minutes (si pg_cron est actif)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule('hub-evaluate-alerts');
    exception when others then null;
    end;
    perform cron.schedule('hub-evaluate-alerts', '*/15 * * * *', 'select public.hub_evaluate_alerts();');
    raise notice 'pg_cron : hub-evaluate-alerts planifié toutes les 15 minutes.';
  else
    raise notice 'pg_cron inactif : les alertes sont évaluées à l''ouverture du Centre d''alertes du Hub.';
  end if;
end $$;
