-- OUTIL D'AUDIT — Mission 05. LABORATOIRE LOCAL UNIQUEMENT (jamais la production).
-- Mesure du coût de la RLS sur la requête de pull. Tout est fait dans UNE transaction annulée (ROLLBACK).
-- Usage : docker exec -i supabase_db_facturier-supabase-lab psql -U postgres -d postgres -X -q -t -A < rls_explain.sql
\set ON_ERROR_STOP 1
BEGIN;
SET LOCAL statement_timeout = '120s';
SELECT 'type tenant_id invoices = ' || data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='invoices' AND column_name='tenant_id';
INSERT INTO public.tenants (id, name) VALUES ('00000000-0000-4000-a000-0000000a0505','Audit05 T1'), ('00000000-0000-4000-a000-0000000a0506','Audit05 T2');
INSERT INTO auth.users (id, instance_id, aud, role, email) VALUES ('00000000-0000-4000-b000-0000000a0505','00000000-0000-0000-0000-000000000000','authenticated','authenticated','audit05@lab.local');
INSERT INTO public.profiles (id, tenant_id, email, role, is_active) VALUES ('00000000-0000-4000-b000-0000000a0505','00000000-0000-4000-a000-0000000a0505','audit05@lab.local','admin', true);
INSERT INTO public.invoices (id, tenant_id, number, total)
  SELECT gen_random_uuid(), t, 'FAC-' || g, 1000 FROM generate_series(1,50000) g, (VALUES ('00000000-0000-4000-a000-0000000a0505'),('00000000-0000-4000-a000-0000000a0506')) v(t);
SELECT 'factures insérées (transaction) = ' || count(*) FROM public.invoices WHERE tenant_id IN ('00000000-0000-4000-a000-0000000a0505','00000000-0000-4000-a000-0000000a0506');
SELECT '--- A. postgres (RLS contournée) : première page du pull';
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT * FROM public.invoices WHERE tenant_id = '00000000-0000-4000-a000-0000000a0505' ORDER BY server_updated_at, id LIMIT 1000;
SELECT '--- B. postgres : page avec curseur composite';
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT * FROM public.invoices WHERE tenant_id = '00000000-0000-4000-a000-0000000a0505' AND (server_updated_at > now() - interval '1 day' OR (server_updated_at = now() - interval '1 day' AND id > '00000000-0000-0000-0000-000000000000')) ORDER BY server_updated_at, id LIMIT 1000;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000a0505', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000a0505","role":"authenticated","aal":"aal1"}', true);
SELECT '--- C. authenticated (RLS active) : première page du pull';
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT * FROM public.invoices WHERE tenant_id = '00000000-0000-4000-a000-0000000a0505' ORDER BY server_updated_at, id LIMIT 1000;
SELECT '--- D. authenticated : page avec curseur composite';
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT * FROM public.invoices WHERE tenant_id = '00000000-0000-4000-a000-0000000a0505' AND (server_updated_at > now() - interval '1 day' OR (server_updated_at = now() - interval '1 day' AND id > '00000000-0000-0000-0000-000000000000')) ORDER BY server_updated_at, id LIMIT 1000;
SELECT '--- E. authenticated : comptage sans filtre explicite (RLS seule)';
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT count(*) FROM public.invoices;
SELECT '--- F. isolation : lignes visibles du tenant 2 = ' || count(*) FROM public.invoices WHERE tenant_id = '00000000-0000-4000-a000-0000000a0506';
RESET ROLE;
SELECT '--- G. postgres : comptage sans filtre (référence)';
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT count(*) FROM public.invoices;
ROLLBACK;
SELECT 'après ROLLBACK : tenants Audit05 = ' || count(*) FROM public.tenants WHERE id IN ('00000000-0000-4000-a000-0000000a0505','00000000-0000-4000-a000-0000000a0506');
