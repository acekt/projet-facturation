# 08 — Base de données et modèle de données

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).
>
> **Méthode.** Le schéma a été reconstitué **uniquement à partir des migrations et du code**. Aucune base n'a été ouverte, même en lecture. La base de développement, les sauvegardes et la base installée n'ont été relevées que par leurs métadonnées (taille, date).
>
> Le schéma réel d'une base, locale ou distante, peut donc différer de ce qui suit. Le schéma Supabase distant, en particulier, est **NON VÉRIFIÉ**.

## 1. Deux systèmes de migrations distincts

| Système | Cible | Emplacement | Mécanisme | Nombre |
|---|---|---|---|---|
| **A. Desktop** | SQLite local (better-sqlite3), un fichier par poste | `apps/desktop/lib/db/migrations/0001…0014_*.ts` et `index.ts` | Migrations TypeScript `up(db)`, version dans `PRAGMA user_version`, exécution au démarrage du serveur (`lib/db.ts`). Sauvegarde `VACUUM INTO` vérifiée avant chaque migration (`index.ts:40-80`) | 14 |
| **B. Cloud** | PostgreSQL Supabase (un projet partagé par toutes les entreprises) | `supabase/migrations/*.sql`, plus le bundle `supabase/deploy_all_migrations.sql` | SQL appliqué par la CLI Supabase ou à la main. Aucun déploiement automatisé dans le dépôt | 8, plus 1 bundle |

Les deux schémas sont **reliés par le code de synchronisation**, pas par un outil commun. La table de correspondance (`lib/sync/localSchema.ts:19-29`) et la liste des colonnes exclues (`CloudSyncService.ts:421-431`) sont maintenues à la main.

## 2. Inventaire A — migrations desktop (SQLite)

| Version | Fichier | Origine | Objectif | Changements identifiables |
|---:|---|---|---|---|
| 1 | `0001_initial_schema.ts` (428 l.) | HEAD | Schéma initial | Tables `settings` (ligne unique `id=1`), `clients`, `services`, `quotes`, `quote_items`, `invoices`, `invoice_items`, `payments`, `credit_notes`, `credit_note_items`, `users`, `sequences`, `audit_logs`, `sync_meta`, `sync_tombstones`, `sync_failures`, `pending_cloud_members`, `hub_cache` |
| 2 | `0002_schema_hardening.ts` (503 l.) | HEAD | Montants entiers et contraintes | Reconstruit 9 tables (`*_new`, puis `RENAME`) : montants en `INTEGER` avec `CHECK >= 0`, `tenant_id NOT NULL`, `deletedAt`, `updated_at`, `synced_at`, listes de statuts autorisés (`CHECK status IN (...)`) ; colonnes de logo dans `settings` ; une vingtaine d'index par tenant |
| 3 | `0003_backfill_and_sync_schema.ts` | HEAD | Rattrapage | `created_by` rempli à partir de la facture, ou à défaut du **premier administrateur** ; appel à `ensureSyncSchema()` (déclencheurs de synchronisation) |
| 4 | `0004_stock_management.ts` | HEAD | Stock | `services` : `trackStock`, `stockQuantity`, `minStockAlert`, `unit` ; table `stock_movements` |
| 5 | `0005_account_ledger.ts` | HEAD | Livre de trésorerie | Table `ledger_entries` (type `IN` ou `OUT`, `CHECK amount >= 0`) et ses index |
| 6 | `0006_item_service_link.ts` | HEAD | Lien entre ligne et article | `serviceId` sur les trois tables de lignes, avec index |
| 7 | `0007_selective_taxes_and_cleanup.ts` | HEAD | Taxes au choix | Changements non détaillés par l'outil d'extraction : NON VÉRIFIÉ en détail |
| 8 | `0008_smtp_settings.ts` | HEAD | Messagerie | `settings.smtpHost`, `smtpPort`, `smtpUser`, `smtpPass` (**mot de passe en clair**), `smtpSecure` |
| 9 | `0009_ux_stock_audit_ledger_excellence.ts` | HEAD | Interface | `ledger_entries.proofImage`, `services.stockItemName`, table `custom_select_options` |
| 10 | `0010_high_load_indexes.ts` | **LOCAL-MODIFIÉ** | Index de performance | 9 index (factures par statut et date, livre, paiements, stock…) |
| 11 | `0011_smtp_from_email.ts` | **NON-SUIVI** | Messagerie | `settings.smtpFromEmail` |
| 12 | `0012_sync_conflicts.ts` | **NON-SUIVI** | Intégrité de la synchronisation (ADR-0089) | Table `sync_conflicts` et index des conflits ouverts |
| 13 | `0013_settings_tenant_id.ts` | **NON-SUIVI** | Mission 08 | `settings.tenant_id` (nullable) |
| 14 | `0014_normalize_document_statuses.ts` | **NON-SUIVI** | Mission 09 (ADR-0096) | Normalise les statuts : par exemple `OVERDUE` vers `UNPAID`, le retard devenant calculé (détail : ADR-0096) |

**Constats**

- **[DAT-03] Migrations non commitées.** Les migrations 11 à 14 ne sont **pas commitées**, et la 10 est modifiée. Une installation construite depuis `main` s'arrêterait à la version 10 alors que les bases existantes sont en 11 ou plus (historique : la base de dev était en 11 le 18/11, `CURRENT_STATE.md` §5.2). Statut : CONFIRMÉ.
- **[DAT-04] Tables créées hors migrations.** `lib/sync/localSchema.ts` (`ensureSyncSchema`), `lib/device/deviceId.ts` et `lib/db/migrateLegacy.ts` créent elles aussi `sync_meta`, `sync_tombstones`, `pending_cloud_members`, `sync_failures` et `hub_cache` avec `CREATE TABLE IF NOT EXISTS`. `sync_meta` est ainsi créée à **trois** endroits. Statut : CONFIRMÉ.
- **[DAT-05] Table `tenants` absente du desktop.** `lib/api/license.ts:85` lit une table locale `tenants` qu'**aucune migration desktop ne crée** ; l'erreur est absorbée par un `catch`. Cette branche est morte. Statut : CONFIRMÉ.

## 3. Inventaire B — migrations Supabase (PostgreSQL)

| Ordre | Fichier | Lignes | Objectif | Changements identifiables |
|---:|---|---:|---|---|
| 1 | `20261013_attach_member.sql` | 50 | Rattachement d'un membre | Contrainte `profiles_role_check` ; fonction `public.attach_member(...)` |
| 2 | `20261013_desktop_sync.sql` | 303 | Réplication | 13 tables : `tenants`, `profiles`, `clients`, `services`, `quotes`, `quote_items`, `invoices`, `invoice_items`, `payments`, `credit_notes`, `credit_note_items`, `audit_logs`, `tenant_settings`. Fonctions `current_tenant_id()`, `is_superadmin()`, `touch_server_updated_at()` ; 6 politiques RLS ; 4 index ; 1 déclencheur |
| 3 | `20261020_hub_security.sql` | 158 | Sécurité du Hub | `custom_access_token_hook`, `is_superadmin_aal2()`, table `hub_audit_logs` avec 2 politiques, `log_hub_action()` |
| 4 | `20261021_hub_telemetry_kpis.sql` | 453 | Offres et télémétrie | `plans` (`max_users` 5, `max_devices` 3 par défaut) ; colonnes de licence sur `tenants` (`status`, `plan_id`, `trial_ends_at`, `license_expires_at`, `country` par défaut **'Cameroun'**…) ; tables `sync_devices`, `sync_runs`, `kpi_tenant_daily`, `alert_rules`, `alerts`, `announcements`, `tenant_flags` ; 12 politiques |
| 5 | `20261028_cleanup_legacy_tables.sql` | 29 | Nettoyage | `DROP TABLE clients_legacy, invoices_legacy CASCADE` |
| 6 | `20261028_correctif_sync_lww_and_kpis.sql` | 93 | Synchronisation | 11 index `(tenant_id, server_updated_at, id)` ; fonction `sync_lww_guard()` et 9 déclencheurs (le dernier écrit l'emporte, côté serveur) |
| 7 | `20261028_curatif_hub_alerts_and_channel.sql` | 137 | Alertes | `hub_metric_value()`, `hub_evaluate_alerts()` |
| 8 | `20261028_schema_hardening.sql` | 294 | Durcissement RLS | Schéma `private` ; `private.current_tenant_id()` et `private.is_superadmin()` ; 5 index de clés étrangères ; 8 politiques `tenant_isolation_*` recréées |

**Branche F3, non intégrée.** Trois migrations n'existent que sur `security/f3-rls-platform-admins` [AUTRE-WORKTREE:facturier-sec-f3] : `20261117120000_f3_platform_admins_profiles_lockdown.sql`, `…_f3_member_guards_platform_active_legacy.sql` et `20261117140000_f3_attach_member_target_lock.sql`. Elles s'accompagnent d'environ 810 lignes de tests pgTAP. Voir [16](16-GIT-PROJECT-HISTORY.md).

**Constats**

- **[DAT-02] Bundle incomplet.** `deploy_all_migrations.sql` (daté du 22/10) **ne regroupe que les migrations 1 à 4**. Les quatre migrations du 28/10 n'y figurent pas. Un déploiement fait à partir du bundle donnerait un schéma sans `private.*`, sans garde LWW serveur et sans index de synchronisation. Statut : CONFIRMÉ (comparaison des fichiers).
- **État réel du cloud inconnu.** Les migrations réellement appliquées au projet distant ne sont pas connues. Historique : `CURRENT_STATE.md` §5.1 rapportait le 18/11 que la production « diverge du dépôt » (schéma `private` absent, tables `*_legacy` et rôle `powersync` présents) [R]. Statut : NON VÉRIFIÉ.
- **[DAT-06] Tables sans équivalent cloud.** Il n'existe pas de table cloud pour `ledger_entries`, `stock_movements`, `custom_select_options`, `sequences` ni `users` (le cloud utilise `profiles`). Ces données **ne quittent jamais le poste**. Statut : CONFIRMÉ.

## 4. Modèle de données local (ERD reconstitué)

```mermaid
erDiagram
  settings ||--o| settings : "ligne unique id=1"
  clients ||--o{ quotes : clientId
  clients ||--o{ invoices : clientId
  clients ||--o{ credit_notes : clientId
  quotes ||--o{ quote_items : "quoteId (ON DELETE CASCADE)"
  quotes |o--o{ invoices : "quoteId (conversion)"
  invoices ||--o{ invoice_items : "invoiceId (ON DELETE CASCADE)"
  invoices ||--o{ payments : "invoiceId (ON DELETE CASCADE)"
  invoices ||--o{ credit_notes : invoiceId
  credit_notes ||--o{ credit_note_items : creditNoteId
  services ||--o{ stock_movements : serviceId
  services |o--o{ invoice_items : "serviceId (sans FK déclarée)"
  services |o--o{ quote_items : "serviceId (sans FK déclarée)"
  invoices |o--o{ ledger_entries : "linkedInvoiceId (sans FK)"
  payments |o--o{ ledger_entries : "linkedPaymentId (sans FK)"
  users |o--o{ audit_logs : "userId (sans FK)"
  users |o--o{ invoices : "created_by (sans FK)"
```

Les relations « sans FK » sont **logiques** : elles sont déduites des noms de colonnes et du code, sans contrainte déclarée. Statut : PARTIELLEMENT CONFIRMÉ.

## 5. Les tables, une par une

| Table | Responsabilité métier | Colonnes principales | Alimentée par | Lue par | Intégrité |
|---|---|---|---|---|---|
| `settings` | Identité de l'entreprise, taux, préfixes, banque, messagerie, délai de session | `companyName`, `nif`, `rccm`, `tvaRate`, `tpsRate`, `cssRate`, `invoicePrefix`, `quotePrefix`, `companyCode`, `sessionTimeout`, `smtp*`, `tenant_id` | `setup.actions`, `settings.actions` | Toute l'application, par `getSettings` | `CHECK (id = 1)`. **`smtpPass` en clair, renvoyé à toute session** ([SEC-06](21-EVIDENCE-REGISTER.md)) |
| `users` | Comptes locaux | `username` UNIQUE, `email` UNIQUE, `password` (bcrypt), `role` CHECK admin/user, `is_active`, `force_password_change`, `tenant_id` (nullable) | `setup`, `user.actions`, `syncSupabaseSession` | Authentification, utilisateurs | Non reconstruite par 0002 : `tenant_id` nullable. `UNIQUE(email)` absent d'une base neuve selon l'audit 05 (historique) : NON VÉRIFIÉ |
| `clients` | Clients | `name`, `email`, `phone`, `nif`, `rccm`, `status` active/inactive, `deletedAt` | `client.actions`, synchronisation | Éditeurs, listes | Unicité du nom **contrôlée dans le code**, pas par la base (`client.actions.ts`) |
| `services` | Catalogue et stock | `unitPrice` INTEGER, `category`, `trackStock`, `stockQuantity`, `minStockAlert`, `unit`, `stockItemName` | `service.actions`, `stock.actions`, facturation | Éditeurs, stock | Le stock non négatif est vérifié dans le code ([02](02-FUNCTIONAL-ANALYSIS.md)) |
| `quotes`, `quote_items` | Devis | `number` UNIQUE, montants, `status`, `validUntil`, `created_by` | `QuoteService`, `quote.actions` | Devis, conversion | `number` est UNIQUE **globalement** (pas par tenant) en local |
| `invoices`, `invoice_items` | Factures | `number` UNIQUE (provisoire `BRO-…` pour un brouillon), `quoteId`, `dueDate`, montants, `status` | `InvoiceService`, `invoice.actions` | Toute l'application | Liste des statuts autorisés large, héritée (0002:223), puis normalisée par 0014 |
| `payments` | Encaissements | `amount`, `paymentMethod`, `date`, `reference`, `deletedAt` | `payment.actions` | Fiche facture, tableau de bord | Plafond au reste dû **contrôlé dans le code** (`payment.actions.ts:86-90`). Référence `REG-` aléatoire, sans contrainte d'unicité |
| `credit_notes`, `credit_note_items` | Avoirs | `invoiceId`, `total`, `status` open/applied/cancelled, `reason` | `CreditNoteService`, `credit-note.actions` | Avoirs, solde de la facture | Cumul plafonné au montant de la facture (code) |
| `ledger_entries` | Livre de trésorerie | `type` IN/OUT, `category`, `amount`, `linkedInvoiceId`, `linkedPaymentId`, `proofImage` | Paiements (automatique), remboursements, saisie manuelle | Livre, tableau de bord | Liens sans FK ; **non synchronisée** |
| `stock_movements` | Historique du stock | `serviceId` (FK), `type`, `quantity`, `previousStock`, `newStock`, `referenceDoc` | Factures, avoirs, saisie manuelle | Historique du stock | **Non synchronisée** |
| `custom_select_options` | Listes déroulantes | `groupKey`, `value`, `label`, `isDeleted`, `tenant_id` (défaut `'default_tenant'`) | `custom-options.actions` | Formulaires | Suppression logique par `isDeleted`, et non par `deletedAt` : convention divergente |
| `sequences` | Compteurs de numérotation | `name`, `current_value`, `last_year` | `lib/api/numbering.ts` | idem | **Locale, non synchronisée** : risque de collision entre postes ([SYN-11](21-EVIDENCE-REGISTER.md)) |
| `audit_logs` | Journal d'audit | `userId`, `action`, `entityType`, `entityId`, `details`, `createdAt`, `tenant_id` (nullable) | `lib/api/audit.ts` (`logAudit`) | Journal d'audit (administrateur) | Synchronisée vers le cloud |
| `sync_meta`, `sync_tombstones`, `sync_failures`, `sync_conflicts`, `pending_cloud_members`, `hub_cache` | Mécanique de synchronisation | Curseurs, suppressions à propager, quarantaine, conflits, comptes cloud en attente (mot de passe chiffré AES-GCM), cache du Hub | `lib/sync/*` | idem | Voir [13](13-INTEGRATIONS-SYNC-AUDIT.md) |

## 6. Problèmes potentiels identifiés

| ID | Problème | Preuve | Statut | Gravité |
|---|---|---|---|---|
| DAT-01 | Deux schémas (local et cloud) alignés à la main ; des colonnes locales sont exclues (`nif`, `rccm` des clients ; stock des services) | `CloudSyncService.ts:421-431` | CONFIRMÉ | Moyenne |
| DAT-02 | Bundle de déploiement cloud incomplet | §3 | CONFIRMÉ | Élevée |
| DAT-03 | Migrations 11 à 14 non commitées | §2 | CONFIRMÉ | Élevée |
| DAT-04 | Tables créées hors migrations, à plusieurs endroits | §2 | CONFIRMÉ | Faible |
| DAT-05 | Lecture d'une table `tenants` inexistante en local | `lib/api/license.ts:83-98` [HEAD] | CONFIRMÉ | Faible (branche morte) |
| DAT-06 | Livre, stock, listes et compteurs absents du cloud | §3 | CONFIRMÉ | Élevée pour le multi-postes |
| DAT-07 | `tenants.country` vaut « Cameroun » par défaut, alors que le produit vise le Gabon | `20261021_hub_telemetry_kpis.sql` | CONFIRMÉ | Faible |
| DAT-08 | Bases SQLite présentes dans un ancien dossier de build (`release/win-unpacked/.../standalone/data/database.sqlite`, `test.sqlite`) : risque d'embarquer des données dans un paquet | Métadonnées de l'empreinte (`20-sensibles-depot-metadonnees.txt`) | CONFIRMÉ (présence) ; contenu NON VÉRIFIÉ, volontairement | Élevée si le dossier est publié |
| DAT-09 | `number` UNIQUE global en local, alors que le cloud impose `UNIQUE(tenant_id, number)` (historique, mission 06) | 0002:118, 209, 339 | PARTIELLEMENT CONFIRMÉ | Moyenne |
| DAT-10 | `ON DELETE CASCADE` sur les lignes et les paiements. Les suppressions sont logiques, mais une suppression physique (script, réparation) effacerait les paiements | 0001, 0002 | CONFIRMÉ | Moyenne |
| DAT-11 | Clés étrangères absentes pour `serviceId`, `linked*`, `created_by` et `userId` | §4 | CONFIRMÉ | Faible |

## 7. Sauvegarde et restauration côté base

Traité dans [15-OPERATIONS-MAINTENANCE.md](15-OPERATIONS-MAINTENANCE.md). En bref :

- les sauvegardes sont vérifiées ;
- **aucune restauration n'existe dans l'application** ;
- la procédure du `RUNBOOK` est contredite par le code.
