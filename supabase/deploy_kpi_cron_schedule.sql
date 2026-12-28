-- =============================================================================
-- Planification pg_cron des KPI du Hub, et rattrapage des jours manqués
-- =============================================================================
-- Fichier de DÉPLOIEMENT MANUEL, hors de supabase/migrations (même règle que
-- deploy_f3_transaction.sql, ADR-0087 : ne pas utiliser `supabase db push`).
--
-- Pourquoi : les migrations 20261021_hub_telemetry_kpis.sql et
-- 20261028_correctif_sync_lww_and_kpis.sql ne planifient leurs tâches que si
-- pg_cron est présent. Il ne l'était pas à leur application (constat du 28/12,
-- ADR-0104) : aucune agrégation quotidienne n'a tourné, et `kpi_tenant_daily`
-- est vide (graphiques historiques du Hub vides).
--
-- Prérequis : extension pg_cron activée (Database > Extensions), migrations
-- 20261021 et 20261028 appliquées. La planification des alertes
-- (hub-evaluate-alerts) relève de 20261227120000_hub_alerts_evaluation.sql.
--
-- Rejouable sans risque : chaque tâche est déprogrammée puis reprogrammée, et
-- l'agrégation écrit par « insert … on conflict do update ».
--
-- Utilisation : SQL Editor de Supabase, tout le fichier en une fois.
-- Si l'éditeur dépasse son délai pendant le rattrapage (section 3), relancer
-- avec un nombre de jours plus petit (variable v_days) : les jours déjà
-- agrégés sont simplement recalculés.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Prérequis (toute absence arrête le script avec un message explicite)
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise exception 'pg_cron absent : activez-le dans Database > Extensions, puis relancez.';
  end if;
  if to_regprocedure('public.hub_collect_daily_kpis(date)') is null then
    raise exception 'Fonction public.hub_collect_daily_kpis(date) absente : appliquez 20261021_hub_telemetry_kpis.sql.';
  end if;
  if to_regprocedure('public.hub_purge_old_sync_runs(integer)') is null then
    raise exception 'Fonction public.hub_purge_old_sync_runs(integer) absente : appliquez 20261021_hub_telemetry_kpis.sql.';
  end if;
  if to_regclass('public.kpi_tenant_daily') is null then
    raise exception 'Table public.kpi_tenant_daily absente : appliquez 20261021_hub_telemetry_kpis.sql.';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Planification (heures UTC ; Libreville = UTC+1)
--    - hub-daily-kpi-rollup : agrégation de la veille, chaque nuit à 02:00 UTC
--    - hub-purge-sync-runs  : purge des journaux de synchronisation de plus de
--      90 jours, le dimanche à 03:00 UTC
-- -----------------------------------------------------------------------------
do $$
begin
  begin
    perform cron.unschedule('hub-daily-kpi-rollup');
  exception when others then null;
  end;
  perform cron.schedule('hub-daily-kpi-rollup', '0 2 * * *', 'select public.hub_collect_daily_kpis();');

  begin
    perform cron.unschedule('hub-purge-sync-runs');
  exception when others then null;
  end;
  perform cron.schedule('hub-purge-sync-runs', '0 3 * * 0', 'select public.hub_purge_old_sync_runs(90);');

  raise notice 'pg_cron : hub-daily-kpi-rollup et hub-purge-sync-runs planifiés.';
end $$;

-- -----------------------------------------------------------------------------
-- 3. Rattrapage : agrège les v_days derniers jours (jusqu'à hier inclus).
--    90 jours couvrent les vues du Hub (7, 30 et 90 jours). Mettre 0 pour ne
--    rien rattraper.
-- -----------------------------------------------------------------------------
do $$
declare
  v_days int := 90;
  v_day date;
  v_rows int := 0;
begin
  if v_days > 0 then
    for v_day in
      select d::date
      from generate_series(current_date - v_days, current_date - 1, interval '1 day') as d
    loop
      v_rows := v_rows + public.hub_collect_daily_kpis(v_day);
    end loop;
  end if;
  raise notice 'Rattrapage : % jour(s), % ligne(s) organisation × jour écrites.', v_days, v_rows;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Contrôle : les tâches du Hub et l'état de kpi_tenant_daily
--    Attendu : hub-daily-kpi-rollup, hub-evaluate-alerts et hub-purge-sync-runs,
--    toutes active = true ; dernier_jour = hier.
-- -----------------------------------------------------------------------------
select jobname, schedule, command, active
from cron.job
where jobname like 'hub-%'
order by jobname;

select count(*) as lignes_kpi,
       count(distinct tenant_id) as organisations,
       min(metric_date) as premier_jour,
       max(metric_date) as dernier_jour
from public.kpi_tenant_daily;
