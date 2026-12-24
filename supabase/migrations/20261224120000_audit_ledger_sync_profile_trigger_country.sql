-- =============================================================================
-- Migration : 20261224120000_audit_ledger_sync_profile_trigger_country.sql
-- Audit fonctionnel desktop + Hub du 24/12/2026 (ADR-0103).
--
--   D10 : le livre des comptes (ledger_entries) n'avait pas de table Cloud : les recettes et dépenses saisies sur un
--         poste n'existaient que sur ce poste. Table Cloud alignée sur le modèle des tables synchronisées
--         (colonnes snake_case, server_updated_at, index de synchronisation, RLS par organisation).
--         Les mouvements de stock restent locaux : le stock (services.stock_quantity) est propre au poste
--         (colonnes exclues de la synchronisation), synchroniser l'historique seul le rendrait incohérent.
--   H7  : le trigger on_auth_user_created (création du profil à l'inscription) n'existait que dans la base de
--         production : le Cloud ne pouvait pas être reconstruit à partir du dépôt.
--   H6  : pays par défaut d'une organisation : Gabon (et non Cameroun). Les lignes existantes ne sont pas modifiées.
--
-- Idempotente. Ne supprime aucune donnée. N'utilise que des fonctions présentes en production
-- (public.current_tenant_id, public.is_superadmin, public.touch_server_updated_at, public.handle_new_user).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Livre des comptes synchronisé (D10)
-- ---------------------------------------------------------------------------
create table if not exists public.ledger_entries (
  id text primary key,
  tenant_id text not null,
  date text,
  type text,
  category text,
  description text,
  amount double precision,
  payment_method text,
  reference text,
  counterparty text,
  linked_invoice_id text,
  linked_payment_id text,
  created_by text,
  created_at text,
  deleted_at text,
  updated_at timestamptz,
  server_updated_at timestamptz not null default now()
);

create index if not exists idx_ledger_entries_sync on public.ledger_entries (tenant_id, server_updated_at, id);

drop trigger if exists trg_ledger_entries_server_ts on public.ledger_entries;
create trigger trg_ledger_entries_server_ts before insert or update on public.ledger_entries
  for each row execute function public.touch_server_updated_at();

alter table public.ledger_entries enable row level security;
drop policy if exists tenant_isolation_ledger_entries on public.ledger_entries;
create policy tenant_isolation_ledger_entries on public.ledger_entries
  for all to authenticated
  using (tenant_id = (select public.current_tenant_id()) or (select public.is_superadmin()))
  with check (tenant_id = (select public.current_tenant_id()) or (select public.is_superadmin()));

revoke all on table public.ledger_entries from anon;
grant select, insert, update, delete on table public.ledger_entries to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Création du profil à l'inscription (H7)
-- ---------------------------------------------------------------------------
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 3. Pays par défaut (H6)
-- ---------------------------------------------------------------------------
alter table public.tenants alter column country set default 'Gabon';
