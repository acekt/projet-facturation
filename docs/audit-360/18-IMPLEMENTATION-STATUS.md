# 18 — Inventaire central des fonctionnalités (référence de l'audit)

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).

## Règles d'attribution des statuts

| Statut | Signification dans ce document |
|---|---|
| **TERMINÉE ET VALIDÉE** | Implémentée, reliée, et validée par une preuve **indépendante et actuelle** |
| **IMPLÉMENTÉE MAIS NON VALIDÉE** | Implémentation et liaison confirmées dans le code ; seules des validations **historiques** et **internes** existent |
| **PARTIELLEMENT IMPLÉMENTÉE** | Une partie du mécanisme manque |
| **FRONTEND SEUL** | Écran sans traitement serveur |
| **BACKEND SEUL** | Traitement serveur sans écran |
| **NON IMPLÉMENTÉE** | Aucun code identifiable |
| **CASSÉE OU INCOHÉRENTE** | Le code contredit la règle déclarée, ou présente un défaut confirmé |
| **NON VÉRIFIABLE** | Hors de portée d'un audit statique |

**Aucune fonctionnalité ne reçoit le statut « TERMINÉE ET VALIDÉE ».**
- Aucun test n'a été exécuté pendant cet audit.
- Les validations disponibles sont historiques (20 au 24/11/2026), réalisées par la même série de missions, sur des copies de la base, sans recette par l'utilisateur final en conditions réelles.

Ces validations historiques sont indiquées dans la colonne « Tests » sous la forme « hist. ».

**Abréviations des colonnes**
- **FE** : frontend ; **BE** : backend.
- **Origine** : H = [HEAD], M = [LOCAL-MODIFIÉ], N = [NON-SUIVI].
- **Tests** : fichiers de `apps/desktop/tests` sauf mention contraire.

## Inventaire

| ID | Module | Fonctionnalité | Règle métier | FE | BE | Données | Tests | Statut | Preuves |
|---|---|---|---|---|---|---|---|---|---|
| F-001 | Socle | Instance unique et retour au premier plan | Une seule fenêtre | — | `main.js:25` (M), `window.js` (M) | — | `main-single-instance-splash` (N) ; hist. 24/11 | IMPLÉMENTÉE MAIS NON VALIDÉE | ADR-0092 |
| F-002 | Socle | Splash et contrôle de santé | Échec si le serveur fils meurt | `public/splash.html` | `main/server.js:134-210` (M) | — | `main-server-own-health` (N) | IMPLÉMENTÉE MAIS NON VALIDÉE | M08-021 |
| F-003 | Socle | Message de démarrage impossible | Aucune donnée ouverte | — | `main.js` (M) | — | statique | IMPLÉMENTÉE MAIS NON VALIDÉE | ADR-0092 |
| F-004 | Socle | Mises à jour automatiques | Téléchargement à la demande | `UpdateManager.tsx` | `main/updater.js` (H) | — | `phase3-packaging-autoupdater` (statique) | PARTIELLEMENT IMPLÉMENTÉE | Publication contradictoire (DEV-02), jamais vérifiée |
| F-005 | Base | Migrations versionnées 1 à 14 | `PRAGMA user_version` | — | `lib/db/migrations` (H, M, N) | toutes | `sqlite-migrations-hardening` (H) | IMPLÉMENTÉE MAIS NON VALIDÉE | 11 à 14 non commitées (DAT-03) |
| F-006 | Base | Sauvegarde avant migration | `VACUUM INTO` vérifié | — | `migrations/index.ts:40-80` (M) | fichiers | `integrity/backup-wal-restore` (N) | IMPLÉMENTÉE MAIS NON VALIDÉE | ADR-0089 |
| F-007 | Base | Sauvegarde quotidienne vérifiée (7 conservées) | `backup()`, `integrity_check`, comptages | — | `lib/backup.ts` (M), `instrumentation-node.ts` (N) | fichiers | `backup` (H), `integrity/*` (N) | IMPLÉMENTÉE MAIS NON VALIDÉE | Jamais observée en exploitation (`CURRENT_STATE.md`, 18/11) |
| F-008 | Base | **Restauration d'une sauvegarde** | — | — | — | — | — | **NON IMPLÉMENTÉE** | OPS-02 |
| F-009 | Base | Arrêt propre | Fermeture de SQLite | — | `instrumentation-node.ts:19-27` (N) | — | `integrity/instrumentation-runtime` (N) | IMPLÉMENTÉE MAIS NON VALIDÉE | ADR-0089 |
| F-010 | Installation | Assistant en 6 étapes | Refus si déjà initialisée ; refus des valeurs factices | `app/setup/*` (M) | `setupApp` (M) | `settings`, `users` | `setup-validation-anti-dummy` (H), `onboarding-settings-parity` (N) | IMPLÉMENTÉE MAIS NON VALIDÉE | M08-023 |
| F-011 | Installation | Rattachement d'un poste à une organisation cloud existante | — | **aucun écran** | `enrollExistingTenant` (M), `EnrollmentService` (H) | `users`, `sync_meta` | `phase2-enrollment-license-migration` (H) | **BACKEND SEUL** | UI-03 |
| F-012 | Session | Connexion locale | bcrypt ; 5 essais / 15 min | `login-client.tsx` (M) | `loginUser` (M) | `users` | `rbac-and-password` (H) ; `tests/security/*` (non exécutés) | IMPLÉMENTÉE MAIS NON VALIDÉE | SEC-08, SEC-10 |
| F-013 | Session | Connexion cloud | Rôle et tenant imposés par le cloud (attendu) | `login-client.tsx` | `syncSupabaseSession` (M) | `users` | `tenant-isolation-hardening` groupe B (rouge, hist.) | **CASSÉE OU INCOHÉRENTE** | F1 / SEC-01 |
| F-014 | Session | Délai d'inactivité | Réglable ; défaut 60 min | `session-idle-guard.tsx` (N) | `session-activity.ts` (N) | `settings.sessionTimeout` | `session-idle-guard` (N) ; hist. 24/11 | IMPLÉMENTÉE MAIS NON VALIDÉE | ADR-0093 |
| F-015 | Session | Révocation (désactivation, changement de rôle) | Effet immédiat (attendu) | — | `getSession` ne relit pas la base | — | aucun | **PARTIELLEMENT IMPLÉMENTÉE** | AUTH-01 |
| F-016 | Session | Changement de mot de passe imposé | Première connexion | `force-password-change-dialog.tsx` (M) | `changeOwnPassword` (M) | `users` | `rbac-and-password` | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-017 | Session | Mot de passe oublié | E-mail | `login-client.tsx:301` | Supabase | — | aucun | PARTIELLEMENT IMPLÉMENTÉE | Cloud uniquement |
| F-018 | Coquille | Navigation par rôle et badges | Menus administrateur | `navigation.tsx` (M) | — | store | `ui-wiring-sprint-a` (H) | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-019 | Coquille | Recherche Ctrl+K | — | `command-menu.tsx` (M) | — | store | aucun identifié | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-020 | Tableau de bord | Indicateurs administrateur et opérateur, périodes | Retard calculé ; annulées exclues | `dashboard/*` (M) | `getDashboardMetrics`, `MetricsRepository` (M) | toutes | `dashboard-executive-360` (M) | IMPLÉMENTÉE MAIS NON VALIDÉE | « CA Encaissé » en TTC (UI-09) |
| F-021 | Notifications | Retards, stock, avoirs à rembourser ; lu par utilisateur | Remboursement dû seulement si trop-perçu | `notifications.tsx` (N), `topbar.tsx` | `counters.ts` (M) | store | `m09-lot5` (N) | IMPLÉMENTÉE MAIS NON VALIDÉE | ADR-0093, ADR-0097 |
| F-022 | Livre | Saisie manuelle IN/OUT, justificatif | L'opérateur supprime ses saisies | `ledger/*` (M) | `ledger.actions` (M), `LedgerRepository` (M) | `ledger_entries` | `account-ledger` (H), `ledger-ui-wiring` (H) | IMPLÉMENTÉE MAIS NON VALIDÉE | Non synchronisé |
| F-023 | Livre | Écritures automatiques (encaissement, remboursement) | Non supprimables à la main | — | `payment.actions.ts:120-124` (M) | `ledger_entries` | `m09-lot1` (N) | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-024 | Audit | Journal d'audit paginé et filtré | Réservé à l'administrateur | `audit-logs.tsx` | `getPaginatedAuditLogs` (M) | `audit_logs` | `audit-sorting-formatting` (H) | IMPLÉMENTÉE MAIS NON VALIDÉE | Listes personnalisables non tracées |
| F-025 | Devis | Brouillon côté serveur | Ni envoyable ni convertible | `quote-editor.tsx` (M) | `createQuote` (M) | `quotes` | `m09-lot5` (N) | IMPLÉMENTÉE MAIS NON VALIDÉE | ADR-0097 |
| F-026 | Devis | Création « En attente », modification | Client actif ; auteur ou administrateur | idem | `quote.actions`, `QuoteService` (M) | `quotes`, `quote_items` | `m09-lot2` (N), `QuoteService` (intégration, non exécuté) | IMPLÉMENTÉE MAIS NON VALIDÉE | ADR-0096 |
| F-027 | Devis | Marquer envoyé ou refusé | Auteur ou administrateur | `QuoteViews.tsx` (M) | `updateQuoteStatus` (M) | `quotes` | `m09-lot2` | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-028 | Devis | Expiration calculée | Fin du jour local | listes | `quote-validity.ts` (N) | — | `m09-lot2` | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-029 | Devis | Conversion en facture | Mêmes contrôles qu'une facture | `quotes.tsx` | `convertQuoteToInvoice`, `QuoteService` (M) | `invoices` | `m09-lot2` ; hist. 24/11 | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-030 | Devis | Duplication | — | **aucun écran** | `QuoteService` | — | — | **BACKEND SEUL** | UI-02 |
| F-031 | Devis | Suppression (non converti) | Administrateur | `QuoteDeleteDialog` (pages) | `deleteQuote` | `quotes` | — | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-032 | Factures | Brouillon `BRO-…` | Ni numéro ni stock | `invoice-editor.tsx:744` (M) | `InvoiceService` (M), `numbering.ts` (M) | `invoices` | `m09-lot3` (N) ; hist. 24/11 | IMPLÉMENTÉE MAIS NON VALIDÉE | ADR-0095 |
| F-033 | Factures | Émission, numéro définitif, déduction du stock | Garde chronologique ; client actif ; stock suffisant | `invoice-editor.tsx:742` | `createInvoice`, `InvoiceService` (M) | `invoices`, `sequences`, `stock_movements` | `m09-lot3`, `updateInvoiceStatus` (H), `fiscal-calculations` (H) | IMPLÉMENTÉE MAIS NON VALIDÉE | FAC-064/065 à trancher |
| F-034 | Factures | Annulation d'une facture émise | Administrateur ; sans paiement ; avoir et réintégration du stock ; devis rouvert | `InvoiceCancelDialog.tsx` (M) | `deleteInvoice` (M) | `invoices`, `credit_notes` | `m08-correctifs-stock-annulation` (N) | IMPLÉMENTÉE MAIS NON VALIDÉE | ADR-0090, ADR-0094, ADR-0096 |
| F-035 | Factures | Retard calculé, statuts normalisés | Échéance dépassée | listes | `invoice-logic.ts`, migration 0014 (N) | `invoices` | `updateInvoiceStatus` | IMPLÉMENTÉE MAIS NON VALIDÉE | Effet sur la base installée simulé le 24/11 (ADR-0096) |
| F-036 | Paiements | Encaissement par tout opérateur, plafonné | Reste dû moins avoirs | `PaymentDialog.tsx` (M) | `createPayment` (M) | `payments`, `ledger_entries` | `payment-history` (H), `m09-lot4` (N) ; hist. 24/11 | IMPLÉMENTÉE MAIS NON VALIDÉE | ADR-0094 |
| F-037 | Paiements | Annulation avec motif | Administrateur ; refus si remboursement | `InvoiceDetailsDialog.tsx` (M) | `deletePayment` (M) | `payments`, `ledger_entries` | `components/invoice-cancel-payment` (N) | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-038 | Paiements | Historique des paiements d'un client | — | `ClientDetailsDialog.tsx` (M) | `getClientPaymentHistory` | `payments` | `payment-history` | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-039 | Avoirs | Émission (retour ou geste) | Cumul ≤ facture ; pas sur brouillon ni facture annulée | `CreateCreditNoteModal.tsx` (M) | `createCreditNote`, `CreditNoteService` (M) | `credit_notes`, `stock_movements` | `CreditNoteService` (M), `m09-lot1` (N) | IMPLÉMENTÉE MAIS NON VALIDÉE | ADR-0093 |
| F-040 | Avoirs | Remboursement plafonné au trop-perçu | Administrateur | `CreditNoteViews.tsx` (M) | `refundCreditNoteAction` (M) | `ledger_entries` | `m09-lot1` | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-041 | Avoirs | Suppression avec ressortie du stock | Administrateur | **aucun écran** | `deleteCreditNote` (M) | `stock_movements` | `m08-007-008-016` (N) | **BACKEND SEUL** | UI-04 |
| F-042 | Documents | Aperçu A4, impression, PDF | Mentions DGI, montant en lettres | `document-a4.tsx`, `features/document-a4/*` | IPC `print-*`, `export-pdf` | — | `document-a4-single-page-and-logo` (N), `amount-in-words` (H) | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-043 | Partage | E-mail SMTP avec PDF joint | Tracé au journal d'audit | `ShareDocumentModal.tsx` (M) | `share.actions` (M), `SmtpMailer` | `audit_logs` | `share-document` (M) | IMPLÉMENTÉE MAIS NON VALIDÉE | Client SMTP maison (INT-03) ; envoi réel jamais vérifié |
| F-044 | Partage | WhatsApp | Presse-papiers et PDF prêt | idem | IPC `app:open-whatsapp-in-app` (M) | — | `share-document` | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-045 | Exports | Excel (factures, devis, avoirs, clients) | En-tête de l'entreprise | `DataExportModal.tsx` (M) | `excel-export.ts` (H, côté client) | store | `data-ui-export-consistency` (H) | IMPLÉMENTÉE MAIS NON VALIDÉE | `ExportService` mort (DET-01) |
| F-046 | Clients | Création et modification partielle, nom unique | Contrôle dans le code | `clients/*` (M) | `client.actions` (M) | `clients` | `m08-007-008-016`, `m08-024` (N) | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-047 | Clients | Statut inactif bloquant | Pas de nouveau document | idem | `assertActiveClientForInvoice`, `checkQuoteClient` | `clients` | `m09-lot2` | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-048 | Clients | Suppression sans facture impayée | Administrateur | `ClientDeleteDialog.tsx` | `deleteClient` (M) | `clients` | `phase3-clients` (intégration, non exécuté) | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-049 | Catalogue | Gestion des prestations et articles | Administrateur (`manageCatalog`) | `services/*` (M) | `service.actions` (M) | `services` | `m09-lot4` (N) | IMPLÉMENTÉE MAIS NON VALIDÉE | — |
| F-050 | Stock | Mouvements manuels et historique par article | Stock ≥ 0 | `stock/*` (M) | `stock.actions`, `StockRepository` (M) | `stock_movements` | `stock-management` (H), `stock-history-isolation` (N) | IMPLÉMENTÉE MAIS NON VALIDÉE | Non synchronisé |
| F-051 | Listes | Ajout et retrait de valeurs | **Aucun contrôle de rôle** | `EditableSelect.tsx` (M) | `custom-options.actions` (H) | `custom_select_options` | `module1-fields-and-dropdowns` (H) | **CASSÉE OU INCOHÉRENTE** (au regard du modèle de droits) | API-01 |
| F-052 | Utilisateurs | Création, rôle, suspension, retrait | Pas de suppression du dernier administrateur | `users/*`, `user-editor.tsx` | `user.actions` (M) | `users`, `pending_cloud_members` | `rbac-and-password`, `phase8-users` (intégration, non exécuté) | IMPLÉMENTÉE MAIS NON VALIDÉE | AUTH-01 (effet différé) |
| F-053 | Paramètres | 5 onglets | Écriture réservée à l'administrateur | `settings.tsx`, `features/settings/*` (M) | `settings.actions` (H) | `settings` | `settings-validation` (H, 1 échec hist.), `settings-layout-and-company-tab` (M) | **CASSÉE OU INCOHÉRENTE** (fuite du mot de passe SMTP) | SEC-06 |
| F-054 | Paramètres | Taxes par défaut réglables dans les éditeurs | — | codées en dur | — | — | — | NON IMPLÉMENTÉE | UI-08 |
| F-055 | Cloud | Réglage par poste (désactivé par défaut) | Administrateur | `CloudSyncSettingsCard.tsx` (N) | `cloud-preference.actions` (N), `cloudSyncPreference.ts` (N) | `cloud-sync.json` | `cloud-sync-preference` (N) | IMPLÉMENTÉE MAIS NON VALIDÉE | ADR-0092 |
| F-056 | Cloud | Synchronisation périodique (envoi et réception, LWW, conflits) | Non destructive | `cloud-sync-runner.tsx` (M) | `CloudSyncService` (M) | 11 tables | `cloud-sync`, `integrity/sync-*` (Supabase simulé) | IMPLÉMENTÉE MAIS NON VALIDÉE | Jamais vérifiée contre le vrai Supabase dans cet audit ; F2 |
| F-057 | Cloud | Arbitrage des conflits de numéro | — | **aucun écran** | `listOpenSyncConflicts`, `markSyncConflictResolved` | `sync_conflicts` | `integrity/sync-two-installations` | **BACKEND SEUL** | D4 |
| F-058 | Cloud | Synchronisation du livre, du stock et des listes | — | — | — | — | — | NON IMPLÉMENTÉE | SYN-02 |
| F-059 | Licence | Lecture seule en cas d'expiration ou de suspension | Création de devis, factures et avoirs bloquée | messages | `license.ts`, `assertLicenseAllowsCreation` (H) | `sync_meta` | `sync-telemetry-license` (H) | PARTIELLEMENT IMPLÉMENTÉE | Pas d'effet sur les clients, paiements et livre ; actif par défaut |
| F-060 | Licence | Limites d'utilisateurs et d'appareils | `max_users`, `max_devices` | Hub (affichage) | — | `plans` (cloud) | — | **NON IMPLÉMENTÉE** (application) | LIC-02 |
| F-061 | Licence | Durée maximale hors connexion | « 14 jours » (cité) | — | — | — | — | NON IMPLÉMENTÉE | LIC-01 |
| F-062 | Hub (desktop) | Bannière d'annonces, drapeaux | — | `announcement-banner.tsx` | `hub.actions` (H), `hub-cache.ts` (H) | `hub_cache` | `hub-channel` (H) | IMPLÉMENTÉE MAIS NON VALIDÉE | Dépend du Cloud |
| F-063 | Copilot | Questions et préremplissage | Session (attendu) | `FacturierCopilotDrawer.tsx` (N) | `ai-copilot.actions` (N) | lecture de toutes les tables | `ai-copilot` (N) | **CASSÉE OU INCOHÉRENTE** | F6 / SEC-05 ; aucune clé configurée |
| F-064 | Sécurité | Isolation par tenant (filtres) | Absolue (déclarée) | — | `tenant.ts` (H) | toutes | `tenant-isolation-hardening` groupes A et D (rouges, hist.) | **CASSÉE OU INCOHÉRENTE** | F4, F5 |
| F-065 | Fiscalité | Cascade DGI v1 ; v2 par ligne préparée | Montants entiers en XAF | éditeurs | `packages/database/src/fiscal` (H) | montants | `fiscal-calculations` (45), `phase1-fiscal-math` (H) | IMPLÉMENTÉE MAIS NON VALIDÉE | v2 non activée (ADR-0043) ; écart d'arrondi de −1 XAF signalé par l'audit 05 (hist.) |
| H-001 | Hub | Accès super-administrateur et MFA | MFA obligatoire (ADR-0007) | `/login`, `/mfa/*` | `dal.ts` (H) | `profiles` | `auth-security` (Hub) ; hist. 17/11 sur F3 | **CASSÉE OU INCOHÉRENTE** sur `main` | SEC-13 ; corrigé sur la branche F3 (non intégrée) |
| H-002 | Hub | Gestion des tenants et fiche 360° | — | `admin/tenants/*` | `tenants/actions.ts`, `tenant360.ts` | `tenants`… | `tenant-management` (Hub) | NON VÉRIFIABLE (comportement) / IMPLÉMENTÉE | — |
| H-003 | Hub | Licences et offres | — | `admin/licences` | `licenceActions.ts` | `plans`, `tenants` | `security-licences` (Hub) | NON VÉRIFIABLE / IMPLÉMENTÉE | — |
| H-004 | Hub | Finances, adoption, parc, sécurité | — | `admin/*` | `lib/kpi/*` | `kpi_tenant_daily`, `sync_runs`… | `sync-finance`, `adoption-health` (Hub) | NON VÉRIFIABLE / IMPLÉMENTÉE | — |
| H-005 | Hub | Annonces et alertes | — | `admin/announcements`, `alerts` | `announcementActions.ts`, `hub_evaluate_alerts` | `announcements`, `alerts` | `ux-navigation-resilience` (Hub) | NON VÉRIFIABLE / IMPLÉMENTÉE | — |

## Synthèse par statut (desktop F-001 à F-065)

| Statut | Nombre | Fonctionnalités |
|---|---:|---|
| TERMINÉE ET VALIDÉE | 0 | — (voir la règle en tête de document) |
| IMPLÉMENTÉE MAIS NON VALIDÉE | 47 | Toutes les autres, de F-001 à F-065 |
| PARTIELLEMENT IMPLÉMENTÉE | 4 | F-004, F-015, F-017, F-059 |
| BACKEND SEUL | 4 | F-011, F-030, F-041, F-057 |
| NON IMPLÉMENTÉE | 5 | F-008, F-054, F-058, F-060, F-061 |
| CASSÉE OU INCOHÉRENTE | 5 | F-013, F-051, F-053, F-063, F-064 (plus H-001 pour le Hub) |
| FRONTEND SEUL | 0 | — |
| NON VÉRIFIABLE | Hub H-002 à H-005 (comportement) | — |

La colonne « IMPLÉMENTÉE MAIS NON VALIDÉE » regroupe des fonctionnalités **cohérentes dans le code** et dotées de **validations historiques**. Pour les passer en « TERMINÉE ET VALIDÉE », il faudrait :
1. ré-exécuter les suites sur le code actuel ;
2. obtenir une recette par l'utilisateur, sur l'application construite depuis un code **commité**.
