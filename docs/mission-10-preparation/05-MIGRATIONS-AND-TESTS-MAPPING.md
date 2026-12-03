# 05 — Correspondance entre migrations, code, tests et ADR

> **Préparation documentaire, en lecture seule. Aucun test n'a été exécuté pendant cette mission.** Les résultats cités sont **historiques**. Chacun est rattaché à sa date et à sa source, et n'est jamais transposé à aujourd'hui. Les sources « ADR-009x » et « CURRENT_STATE » sont des sources **internes** aux missions de Claude, et non des preuves indépendantes.

## 1. Migrations SQLite locales

| Migration | Changement | Origine | Code qui en dépend | Test associé | ADR | Groupe |
|---|---|---|---|---|---|---|
| `0010_high_load_indexes` (**publiée dans HEAD, puis modifiée localement**) | Ajoute 2 index : `idx_ledger_tenant_date_type`, `idx_invoices_tenant_status_date` | Préexistant | Requêtes du livre et des factures (performance uniquement) | Aucun | — | V01 (décision D-06) |
| `0011_smtp_from_email` | `ALTER TABLE settings ADD COLUMN smtpFromEmail` | Préexistant | `SmtpMailer.ts`, `SettingsRepository.ts`, onglets des paramètres | `onboarding-settings-parity.test.tsx` (indirect) | 0072 | V01 |
| `0012_sync_conflicts` | Table `sync_conflicts` (journal des conflits de synchronisation) | M06 | `CloudSyncService.ts` (import direct) | `tests/unit/integrity/sync-non-destructive`, `sync-two-installations`, `sync-quarantine-timeouts` ; `cloud-sync.test.ts` | 0089 | V07 |
| `0013_settings_tenant_id` | `settings.tenant_id` (M08-018) | M08 | `SettingsRepository.ts`, `settings.actions.ts`, `EnrollmentService.ts`, `migrateLegacy.ts`, `sync/localSchema.ts` (présence de `tenant_id` sur `settings`) | `m08-018-settings-tenant.test.ts` (import direct) | 0091 | V07 |
| `0014_normalize_document_statuses` | Normalise les statuts des documents (majuscules, `EXPIRE` → `EXPIRED`…) | M09 L2 | `lib/constants.ts`, `quote-validity.ts`, `QuoteService`, `InvoiceService`, `MetricsRepository` | `m09-lot2-cycle-commercial.test.ts` (import direct) ; `module3-correctif.test.ts` adapté (`'cancelled'` → `'CANCELLED'`) | 0096 | V07 |
| `index.ts` (registre) | Importe 0011 à 0014 ; sauvegarde vérifiée avant chaque migration | Mixte (M06 et M08 pour la part de Claude) | Démarrage de la base (`lib/db.ts`) | `backup-wal-restore.test.ts` (sauvegarde) | 0089 | S : V01 ; C : V07 |

**Migrations à intégrer ensemble.** 0011, 0012, 0013 et 0014, accompagnées du registre `index.ts` dans son état actuel. Il ne faut ni en omettre une, ni les renuméroter : les bases déjà migrées le sont par numéro de version.

### Migrations Supabase (PostgreSQL)

| Migration | Où | Origine | Tests | ADR |
|---|---|---|---|---|
| 8 migrations existantes et `deploy_all_migrations.sql` | `supabase/` sur `main`, **non modifiées** | HEAD | — | — |
| `20261117120000_f3_platform_admins_profiles_lockdown.sql` | Branche F3 seulement | M04B à M04D | `tenant_isolation_rls.test.sql` (version F3, 810 lignes) | 0087 (branche F3) |
| `20261117130000_f3_member_guards_platform_active_legacy.sql` | Branche F3 | M04D à M04K | idem ; `concurrency/attach_member_race.sh` | 0087 |
| `20261117140000_f3_attach_member_target_lock.sql` | Branche F3 | M04F à M04H | idem | 0087 |

Le schéma réellement déployé sur Supabase est **NON VÉRIFIÉ** : aucun accès distant.

## 2. Corrections et tests

Colonnes de statut : **Écrit** = présent localement ; **Versionné** = suivi par Git ; **Exécuté** = exécution historique documentée ; **Résultat** = dernier résultat documenté.

| Correction ou fonctionnalité | Code (groupe) | Tests | Écrit | Versionné | Exécuté (historique) | Résultat (historique) | ADR |
|---|---|---|---|---|---|---|---|
| Synchronisation non destructive, quarantaine, conflits (M06) | V07, V10 | `integrity/sync-non-destructive`, `sync-quarantine-timeouts`, `sync-two-installations`, `cloud-sync.test.ts` | Oui | Non | 18/11, suite complète | Réussi (531 tests ; 29 échecs connus, hors de ces fichiers). Source : CURRENT_STATE §6 | 0089 |
| Lectures sans effet de bord (M06) | V12 (`InvoiceRepository`) | `integrity/invoice-read-no-side-effects` | Oui | Non | 18/11 | Réussi (même source) | 0089 |
| Sauvegarde cohérente WAL (M06) | V08 | `integrity/backup-wal-restore` | Oui | Non | 18/11 | Réussi (même source) | 0089 |
| Instrumentation et arrêt propre (M06, M08-001) | V08 | `integrity/instrumentation-runtime` | Oui | Non | 19/11 et 24/11 (ciblé) | Réussi (rapports M08 et ADR-0093) | 0089 |
| Latence navigation et déconnexion Supabase | V10, V11 | `supabase-session-logout.test.ts` | Oui | Non | 17/11 (mission ADR-0088), puis 23/11 | **Résultat non consolidé** dans une source écrite ; à réexécuter | 0088, 0092 |
| Cloud activable par poste, instance unique, splash | V09, V10 | `cloud-sync-preference` (7 tests), `main-single-instance-splash` (4 tests) | Oui | Non | 23/11 (ciblé) | Tests décrits comme réussis dans l'ADR-0092 | 0092 |
| Stock et livre tenus par l'opérateur ; annulation par statut (M08) | V12 | `m08-correctifs-stock-annulation`, `components/stock-history-isolation`, `components/toast-stock-empty-state`, `m08-007-008-016` | Oui | Non | 20/11 au 24/11 (ciblé) | `m08-correctifs-stock-annulation` : 17 tests réussis ; harnais 08 : 71 sur 73 scénarios conformes, avec 2 écarts connus (ADR-0090) | 0090 |
| `settings.tenant_id`, base de démonstration (M08-018) | V07, V13 | `m08-018-settings-tenant`, `scripts/demo-seed/vitest.demo-seed.config.ts` | Oui | Non | 20/11 | **Résultat non consolidé** (rapport M08) | 0091 |
| Paquet autonome, santé du serveur, pré-rendu sans base (M08-020, M08-023) | V09 | `packaging-standalone-tracing`, `packaging-main-process-files`, `main-server-own-health` (3 tests), `pages-no-db-at-prerender` | Oui | Non | 20/11 | `packaging-standalone-tracing` échoue sur l'ancienne configuration et réussit sur la nouvelle ; installeur construit dans une **copie isolée** (ADR-0091, rapport M08) | 0091 |
| Création visible (M08-024) | V12 | `m08-024-creation-visible` | Oui | Non | 23/11 | **Résultat non consolidé** (rapport M08) | 0092 |
| Inactivité de session, remboursement plafonné (M09 L1) | V11, V12 | `components/session-idle-guard`, `m09-lot1-securite-tresorerie`, `CreditNoteService.test` | Oui | Non | 24/11 | 44 fichiers, 274 tests réussis (ADR-0093) | 0093 |
| Table unique des droits, annulation de paiement (M09 L4) | V11, V12 | `m09-lot4-corrections-droits`, `components/invoice-cancel-payment`, `continuous-audit-ui-rbac-security` | Oui | Non | 24/11 | 149 sur 151 ; **2 échecs** dans `continuous-audit-ui-rbac-security` (ADR-0094) | 0094 |
| Numérotation à l'émission (M09 L3) | V12 | `m09-lot3-numerotation` | Oui | Non | 24/11 | 146 sur 146 (ADR-0095) | 0095 |
| Cycle commercial, statuts (M09 L2) | V07, V12 | `m09-lot2-cycle-commercial`, `module3-correctif` | Oui | Non | 24/11 | Tout réussi sauf 2 échecs connus (ADR-0096) | 0096 |
| Visibilité de l'équipe, brouillons côté serveur (M09 L5) | V12 | `m09-lot5-visibilite-equipe` (8 tests décrits), `module3-curative`, `module3-preventif` | Oui | Non | 24/11 | **Résultat chiffré non consolidé** dans l'ADR-0097 | 0097 |
| **Défauts F1 à F6** (tests rouges volontaires) | Aucun correctif | `security/tenant-isolation-hardening.test.ts` | Oui | Non | 17/11 au 24/11 | **26 échecs volontaires au 18/11, puis 25 au 24/11** (B6 résolu). Ce n'est pas un état actuel | — |
| RLS multi-tenant Supabase | Branche F3 | `tenant_isolation_rls.test.sql`, en **deux versions** (locale : 229 lignes ; F3 : 810 lignes) | Oui | Version F3 seulement | 17/11, branche F3, laboratoire **local** | pgTAP 151/151 ; concurrence 260/260 ; Hub 76/76 | 0087 |
| Socle préexistant (interface, dates, A4, Copilot…) | V01 à V04 | 21 tests de V04, `ai-copilot.test.tsx` | Oui | Non | 17/11, 23:54Z, suite complète | 512 tests : 483 réussis, 29 échoués (CURRENT_STATE §6). Les 29 échecs comprennent les 26 échecs volontaires | 0070 à 0086 |
| Harnais d'audit 08 | V14 | `tests/audit-08/**` (13 fichiers) | Oui | Non | 19/11 au 24/11 | 88 sur 88 (ADR-0093 à 0096) | — |
| Banc de performance 05 | V14 | `tests/performance/audit-05/**` | Oui | Non | 17/11 | Mesures, et non tests de réussite (`05-benchmarks.md`) | — |

**Tests absents** :
- restauration de sauvegarde dans l'application (la fonction n'existe pas, OPS-02) ;
- révocation de session ;
- vérification de F1 à F6 une fois corrigés ;
- tests E2E de bout en bout dans la CI ;
- tests contre un Supabase réel.

**Tests non exécutés depuis longtemps** : 26 suites d'intégration et 4 suites de sécurité du desktop. `vitest.config.ts` n'inclut que `tests/unit/**` (DEV-05).

## 3. ADR et modifications qu'elles documentent

| ADR | Objet | Origine | Groupe | Statut des fichiers documentés |
|---|---|---|---|---|
| 0070 à 0082, 0084 | Tableaux, dédoublonnage, A4 et logo, typographie, intégration, dates, environnement (12-factor) | Préexistant | V05 | Socle V01 et V03 |
| 0083, 0085, 0086 | Copilot (suggestions, modèle Gemini, résilience) | Préexistant | V02 | V02 |
| 0087 | Verrouillage F3 (Hub, `platform_admins`, `attach_member`) | M04 | **Branche F3** | Branche F3 |
| 0088 | Latence de navigation et de connexion | Claude | V11 | V10, V11 |
| 0089 | Intégrité, synchronisation, sauvegardes | M06 | V08 | V07, V08, V10 |
| 0090 | Traçabilité du stock, annulation de facture par statut | M08 | V12 | V12 |
| 0091 | `settings.tenant_id`, base de démonstration | M08 | V12 | V07, V13 |
| 0092 | Cloud par poste, instance unique, splash | M08 | V10 | V09, V10 |
| 0093 à 0097 | Lots 1 à 5 de la mission 09 | M09 | V12 | V11, V12, V07 |

**Contrôle à prévoir.** Les 27 ADR non suivies devront passer `npm run quality:decisions` au moment de l'intégration. Le dernier passage connu date du 18/11 (88 fiches valides) ; il y a désormais 97 fiches sur `main` et 98 en comptant F3.
