# Mission 08 — Phase 0 : cartographie exhaustive de Facturier

> **Date** : 18 novembre 2026. **Base** : `main` à `cabf247`, avec l'arbre de travail non commité décrit dans `CURRENT_STATE.md` (les trois empreintes de contrôle étaient identiques au début de la session).
>
> **Nature** : inventaire statique, en lecture seule. Je n'ai lancé ni l'application, ni un test, ni ouvert une base de données. Aucun fichier applicatif n'a été modifié.
>
> **Méthode** : énumération des fichiers par `git ls-files` (suivis et non suivis, hors `node_modules`), puis recherches ciblées (`grep`) dans le code. Les nombres d'éléments interactifs sont des **comptages par motif** : ce sont des ordres de grandeur, pas des vérifications.

## Niveaux de preuve utilisés dans ce document

La phase 0 recense. Elle n'évalue pas encore.

- **Non évalué** : élément recensé, pas encore audité. C'est le cas de toutes les fonctionnalités, interfaces et workflows de ce document.
- **ANALYSÉ** : code inspecté de façon ciblée, comportement non exécuté. Ce niveau ne s'applique qu'aux zones de risque du §9.
- **À CONFIRMER** : indice relevé, information insuffisante pour conclure.

Aucun élément n'est **TESTÉ** ni **VALIDÉ** à ce stade.

---

## 1. Structure fonctionnelle

```
                         ┌──────────────────────────────────────────────┐
                         │  HUB (apps/web-hub, Next 16, super-admins)   │
                         │  16 pages · 14 actions serveur · MFA TOTP     │
                         └───────────────┬──────────────────────────────┘
                                         │ Supabase (Postgres + Auth + Storage)
                                         │ 21 tables · RLS · schéma private
                  ┌──────────────────────┴───────────────────────┐
                  │ envoi/réception (CloudSyncService)            │ annonces, drapeaux,
                  │ 10 tables métier + paramètres                 │ licence, télémétrie
┌─────────────────┴──────────────────────────────────────────────┴───────────────┐
│ POSTE DESKTOP (apps/desktop)                                                   │
│                                                                                │
│  Electron (main.js, main/*.js)                                                 │
│   ├─ fenêtre principale durcie · 14 canaux IPC · impression/PDF · WhatsApp      │
│   ├─ mise à jour automatique · secrets chiffrés · journaux masqués              │
│   └─ serveur Next standalone en utilityProcess                                  │
│        ├─ proxy.ts : routes publiques /login, /setup ; session signée           │
│        ├─ instrumentation.ts : sauvegarde quotidienne, arrêt propre             │
│        ├─ 71 Server Actions (19 fichiers)  ──►  services / repositories          │
│        │                                         └─► SQLite WAL (22 tables)      │
│        └─ Interface React : /login · /setup · / (shell, 18 vues)               │
│                                                                                │
│  Moteur fiscal unique : packages/database (réexporté par lib/fiscal, math-logic)│
│  Composants partagés : packages/ui (35 composants)                             │
└────────────────────────────────────────────────────────────────────────────────┘
```

## 2. Synthèse chiffrée

| Élément | Nombre | Détail |
|---|---|---|
| Fichiers analysés | 406 desktop, 87 Hub | Suivis et non suivis |
| Routes Next du desktop | 3 pages et 1 route API | `/`, `/login`, `/setup`, `/api/health` |
| Vues du shell desktop | 18 | 14 modules chargés à la demande, le tableau de bord, et les variantes création et modification des éditeurs |
| Composants d'interface desktop (`.tsx`) | 106 | `components/`, `app/login`, `app/setup` |
| Server Actions desktop | **71**, plus 1 alias | 19 fichiers `app/actions/*.actions.ts` |
| Canaux IPC Electron | 14 requêtes et 2 événements | `main.js`, `main/ipc.js`, `main/updater.js`, exposés par `preload.js` |
| Tables SQLite locales | 22 | Sans compter les tables temporaires `*_new` des migrations |
| Migrations SQLite | 12 | `0001` à `0012` ; `0011` et `0012` non suivies par Git |
| Tables cloud | 21 | `supabase/migrations/*.sql` |
| Hub | 16 pages, 14 actions serveur, 46 fichiers `.tsx` | |
| Composants partagés `packages/ui` | 35 | |
| **Modules fonctionnels** | **38** | 28 desktop, 10 Hub (§3) |
| **Interfaces recensées** | **77 entrées, 93 surfaces** | 59 desktop et 18 Hub. Les 93 surfaces comptent séparément les 6 étapes de l'installation, les 5 onglets des paramètres, les 4 modales utilisateurs, les 3 fenêtres cachées et les 3 pages MFA (§4) |
| **Fonctionnalités recensées** | **175** | §5 |
| **Workflows recensés** | **63** | 56 desktop, 7 Hub (§6) |
| Fichiers de tests unitaires desktop exécutés par Vitest | 80 | 16 rendent des composants React, 23 utilisent SQLite, 5 se limitent à lire le code source |
| Fichiers de tests desktop **jamais exécutés** | 43 | 26 d'intégration, 4 de sécurité, 3 de performance et 10 Playwright, hors du périmètre `tests/unit/**` ; Playwright n'a jamais été lancé |
| Tests Hub | 8 fichiers | Non examinés en phase 0 |

## 3. Modules

Abréviations : « actions » désigne les Server Actions ; « sync » signifie que les données partent vers le cloud.

### 3.1 Desktop

| ID | Module | Fichiers principaux | Actions | Tables locales | Sync |
|---|---|---|---|---|---|
| M01 | Installation (premier démarrage) | `app/setup/*`, `SetupService` | `setupApp` | `users`, `settings` | Création du compte cloud |
| M02 | Rattachement d'un poste à une organisation existante | `EnrollmentService` | `enrollExistingTenant` | `users`, `settings` | Lecture du cloud |
| M03 | Authentification et session | `app/login/*`, `lib/api/auth.ts`, `lib/auth/supabaseSession.ts`, `proxy.ts` | `loginUser`, `logoutUser`, `getMe`, `changeOwnPassword`, `syncSupabaseSession` | `users` | Session Supabase |
| M04 | Shell et navigation | `protected-app-shell`, `layout/*`, `command-navigation`, `hooks/*` | — | — | — |
| M05 | Tableau de bord | `components/dashboard/*`, `MetricsRepository` | `getDashboardMetrics`, `getInitialAppBootstrap` | Lecture de toutes les tables | — |
| M06 | Clients | `pages/clients*` | 5 actions client | `clients` | Oui |
| M07 | Services et catalogue | `pages/services*`, `EditorItemsTable` | 5 actions service | `services` | Oui |
| M08 | Stock | `pages/stock*`, `StockRepository` | 4 actions stock | `stock_movements`, `services` | **Non** |
| M09 | Devis | `pages/quotes*`, `quote-editor`, `QuoteService` | 7 actions devis | `quotes`, `quote_items`, `sequences` | Oui |
| M10 | Factures | `pages/invoices*`, `invoice-editor`, `InvoiceService`, `InvoiceRepository`, `numbering.ts` | 5 actions facture | `invoices`, `invoice_items`, `sequences` | Oui |
| M11 | Paiements | `PaymentDialog`, `PaymentRepository` | 5 actions paiement | `payments` ; écrit aussi dans `ledger_entries` (à confirmer) | Oui |
| M12 | Avoirs | `pages/credit-notes`, `features/credit-notes/*`, `CreditNoteService` | 5 actions avoir | `credit_notes`, `credit_note_items`, `stock_movements` | Oui |
| M13 | Livre des comptes | `pages/ledger*`, `LedgerRepository` | 6 actions livre | `ledger_entries` | **Non** |
| M14 | Documents (A4, aperçu, impression, PDF) | `document-a4`, `features/document-a4/*`, `pdf-document`, `fullscreen-document-viewer`, `electron-print` | — | — | — |
| M15 | Partage (e-mail, WhatsApp) | `ShareDocumentModal`, `ShareService`, `SmtpMailer` | 3 actions partage | `audit_logs` (à confirmer) | — |
| M16 | Exports Excel | `DataExportModal`, `ExportService`, `excel-export` | Actions de lecture des autres modules | — | — |
| M17 | Utilisateurs et rôles | `pages/users*`, `user-editor`, `UserRepository`, `cloudMembers` | 4 actions utilisateur | `users`, `pending_cloud_members` | Membres cloud |
| M18 | Paramètres | `pages/settings`, `features/settings/*` | `getSettings`, `updateSettings` | `settings` | Oui, `tenant_settings` (en quarantaine) |
| M19 | Listes personnalisables | `EditableSelect` | 3 actions d'options | `custom_select_options` | **Non** |
| M20 | Journal d'audit | `pages/audit-logs`, `lib/api/audit.ts` | 2 actions audit | `audit_logs` | Oui |
| M21 | Notifications | `pages/notifications`, cloche de `topbar` | Lecture du store | — | — |
| M22 | Copilot IA | `components/ai/*`, `ai-copilot.actions.ts` (1 395 lignes) | 3 actions, plus 1 alias | Lecture | API Gemini |
| M23 | Synchronisation cloud | `CloudSyncService`, `cloud-sync-runner`, `data-sync`, `localSchema` | `runCloudSync` | `sync_meta`, `sync_failures`, `sync_tombstones`, `sync_conflicts` | Oui |
| M24 | Licence, télémétrie, canal Hub | `license.ts`, `TelemetryReporter`, `hub-cache.ts`, `announcement-banner` | 2 actions Hub | `hub_cache` | Réception |
| M25 | Persistance locale | `lib/db.ts`, `lib/db/migrations/*`, `lib/backup.ts`, `instrumentation.ts`, `deviceId` | — | Toutes | — |
| M26 | Socle Electron | `main.js`, `main/*.js`, `preload.js` | 14 canaux IPC | — | Mise à jour |
| M27 | Moteur fiscal | `packages/database/src/fiscal` | — | — | — |
| M28 | Composants partagés | `packages/ui` | — | — | — |

### 3.2 Hub et cloud

| ID | Module | Fichiers | Actions |
|---|---|---|---|
| H01 | Connexion et MFA | `app/login`, `app/mfa/*`, `lib/auth/dal.ts`, `proxy.ts` | `login`, `logout` |
| H02 | Vue d'ensemble | `app/admin/page.tsx`, `overview-charts` | Lecture |
| H03 | Organisations (tenants) | `app/admin/tenants/*`, `tenants-table`, `tenant-360-view` | `createTenantAction`, `toggleTenantStatusAction`, `updateTenantPlanAction`, `updateTenantNotesAction`, `breakGlassAccessAction` |
| H04 | Licences et plans | `app/admin/licences`, `licenceActions` | `getPlansAndLicences`, `extendLicenseAction`, `createPlanAction` |
| H05 | Finance | `app/admin/finance`, `financeQueries` | Lecture |
| H06 | Adoption | `app/admin/adoption`, `adoptionQueries` | Lecture |
| H07 | Flotte de synchronisation | `app/admin/sync`, `fleetQueries` | Lecture |
| H08 | Sécurité et audit du Hub | `app/admin/security`, `securityQueries`, `lib/audit.ts` | Lecture |
| H09 | Annonces et alertes | `app/admin/announcements`, `app/admin/alerts`, `announcementActions` | `getAnnouncementsAndAlerts`, `createAnnouncementAction`, `toggleAnnouncementAction`, `resolveAlertAction` |
| H10 | Paramètres du Hub | `app/admin/settings` | — |

**Cloud (Supabase)**. Tables : `tenants`, `profiles`, `plans`, `tenant_settings`, `tenant_flags`, `clients`, `services`, `quotes`, `quote_items`, `invoices`, `invoice_items`, `payments`, `credit_notes`, `credit_note_items`, `audit_logs`, `hub_audit_logs`, `announcements`, `alerts`, `alert_rules`, `kpi_tenant_daily`, `sync_devices`, `sync_runs`. Tests pgTAP dans `supabase/tests/database/`.

**Constat vérifié par l'inventaire** : le cloud n'a **aucune table** pour `ledger_entries`, `stock_movements`, `custom_select_options` ni `sequences`. Le livre, le stock et les listes personnalisées ne sont donc **pas synchronisés**. Cela confirme la constatation de l'audit 05.

## 4. Interfaces

**Colonnes**

- **Tests** : nombre de fichiers de test qui référencent le composant, sous la forme *unitaires exécutés / hors périmètre (jamais exécutés)*. Une référence ne prouve pas que le comportement est testé ; la phase 1 qualifiera chaque test.
- **Droits** : « tous » signifie les rôles `admin` et `user`.
- **Tests manquants** : ce que la phase 0 identifie déjà ; la liste sera complétée par module.

### 4.1 Accès, installation et cadre

| ID | Interface | Emplacement | Objectif et actions | Dépendances | Droits | Workflows | Tests | Tests manquants |
|---|---|---|---|---|---|---|---|---|
| I01 | Route racine | `app/page.tsx` → shell | Point d'entrée ; redirige vers `/setup` ou `/login` | `proxy.ts`, `getSession` | Session | W03, W08 | 0 / 1 | Redirections réelles selon l'état d'installation |
| I02 | Connexion | `/login`, `login-client.tsx` | Saisie identifiant et mot de passe, retours d'erreur (17 notifications), session cloud | `loginUser`, `syncSupabaseSession` | Public | W03, W04 | 0 / 4 (`loginUser` en intégration) | Aucun test de l'écran ; échecs, blocage, double soumission |
| I03 | Assistant d'installation (6 étapes) | `/setup`, `setup-client`, `StepIdentity`, `StepCompany`, `StepBilling`, `StepBank`, `StepSecurity`, `StepAdmin`, `SetupLeftPanel` | Identité, société, facturation (taux, préfixes), banque, sécurité, administrateur ; validation | `setupApp`, `useSetupWizard` | Public ; refusé une fois l'installation faite | W01 | 1 par étape (sauf `StepCompany` et `setup-client` : 0) / 1 | Parcours complet sur base vide ; refus d'une seconde installation ; panne du cloud pendant l'installation |
| I04 | Shell protégé | `protected-app-shell.tsx` | Routage des 18 vues, garde des pages admin, préchargement, raccourcis `Ctrl+K` et `Ctrl+J` | Store Zustand, 14 modules | Session | W08 | 1 / 0 | Accès direct d'un `user` à une vue admin ; échec de chargement d'un module |
| I05 | Navigation latérale et dialogue de déconnexion | `layout/navigation.tsx` | 11 entrées en 5 groupes, filtrées par rôle ; confirmation de déconnexion | `logoutUser` | Tous ; `users` et `audit` réservés à `admin` | W07, W08 | 4 / 2 | Déconnexion hors ligne |
| I06 | Barre supérieure | `layout/topbar.tsx` | Cloche de notifications, menu utilisateur, copilot, palette, changement de mot de passe, déconnexion | `logoutUser` | Tous | W06, W07, W46 | 1 / 0 | Contenu de la cloche ; état sans notification |
| I07 | Palette de commandes | `layout/command-menu.tsx`, `lib/command-navigation.ts` | 16 commandes : 5 créations, 11 navigations | Shell | Filtrage par rôle à confirmer | W08 | 0 / 0 | Aucun test ; commandes admin pour un `user` |
| I08 | Bannière d'annonces | `layout/announcement-banner.tsx` | Affiche et ferme les annonces du Hub | `getDesktopAnnouncementsAction` | Tous (action sans session, §9) | W50 | 0 / 0 | Aucun test |
| I09 | Tiroir Copilot IA | `ai/FacturierCopilotDrawer.tsx` | Questions en langage naturel, suggestions selon le contexte | 3 actions copilot | Tous (session vérifiée ; tests F6 rouges) | W55 | 1 / 0 | Refus sans session (F6) ; service indisponible ; délai |
| I10 | Changement de mot de passe forcé | `auth/force-password-change-dialog.tsx` | Exige un nouveau mot de passe à la première connexion | `changeOwnPassword` | Session | W05 | 0 / 0 | Aucun test |
| I11 | Frontière d'erreur | `error-boundary.tsx` | Capture les erreurs de rendu et propose de reprendre | — | — | Transverse | 1 / 0 | Reprise effective après erreur |

### 4.2 Pilotage

| ID | Interface | Emplacement | Objectif et actions | Dépendances | Droits | Workflows | Tests | Tests manquants |
|---|---|---|---|---|---|---|---|---|
| I12 | Tableau de bord administrateur | `dashboard/admin.tsx`, `DashboardRevenueChart`, `DashboardActivityTimeline`, `skeleton` | Indicateurs animés, graphique du chiffre d'affaires, activité récente, squelettes | `getDashboardMetrics` | `admin` | W09 | 1 / 0 (chronologie : 0) ; spécifications Playwright `dashboard-qa` jamais exécutées | Exactitude des indicateurs contre la base ; gros volume |
| I13 | Tableau de bord utilisateur | `dashboard/user.tsx` | Vue réduite pour l'opérateur | `getDashboardMetrics` | `user` | W09 | 0 / 0 | Aucun test |
| I14 | Livre des comptes | `pages/ledger.tsx`, `LedgerKPIs` | Vue par mois et par année, indicateurs, filtres, export, justificatifs | 4 actions livre, export | Tous | W34–W36 | 0 / 0 | Aucun test des composants (la logique est testée à part, à confirmer) |
| I15 | Saisie d'une écriture | `ledger/LedgerEntryDialog.tsx` | Recette ou dépense, montant, mode, référence, justificatif | `createLedgerEntryAction` | Tous | W34 | 0 / 0 | Aucun test ; montants invalides ; image trop lourde |
| I16 | Détail d'une écriture | `ledger/LedgerEntryDetailsDialog.tsx` | Consultation, justificatif, suppression | `getLedgerProofImageAction`, `deleteLedgerEntryAction` | Tous (à confirmer) | W35 | 0 / 0 | Aucun test |
| I17 | Notifications | `pages/notifications.tsx` | Centre de notifications (retards, échéances…) | Store | Tous | W46 | 0 / 0 | Aucun test ; sources à confirmer |
| I18 | Journal d'audit | `pages/audit-logs.tsx` | Historique paginé, tri, export | `getPaginatedAuditLogs`, export | `admin` | W45 | 0 / 0 (actions : 2) | Aucun test de l'écran |

### 4.3 Cycle commercial

| ID | Interface | Emplacement | Objectif et actions | Dépendances | Droits | Workflows | Tests | Tests manquants |
|---|---|---|---|---|---|---|---|---|
| I19 | Liste des devis | `pages/quotes.tsx`, `QuoteViews` | Vues, recherche, tri, pagination ; voir, modifier, aperçu, PDF, partager, convertir, supprimer ; export | Actions devis, `getInvoices` | Tous | W18–W22, W37 | 3 / 3 | Conversion répétée ; pagination à gros volume |
| I20 | Éditeur de devis (création, modification) | `pages/quote-editor.tsx` et sous-composants `editor/*` | En-tête, client, lignes, remise, notes, validité, synthèse fiscale, assistance IA | `createQuote`, `updateQuote`, `getQuoteById`, copilot | Tous | W18, W19 | 2 / 1 | Données invalides, abandon avec modifications, double enregistrement |
| I21 | Détail d'un devis | `quotes/QuoteDetailsDialog.tsx` | Consultation ; modifier, aperçu, convertir | `convertQuoteToInvoice` | Tous | W21 | 1 / 0 | Devis déjà converti (verrouillage) |
| I22 | Suppression d'un devis | `quotes/QuoteDeleteDialog.tsx` | Confirmation | `deleteQuote` | Tous (à confirmer) | W22 | 1 / 0 | Devis converti ; droits |
| I23 | Liste des factures | `pages/invoices.tsx`, `InvoiceViews`, `InvoiceFilterBar` | Vues, filtres, tri, pagination, badge « annulée » ; voir, modifier, aperçu, PDF, paiement, avoir, annuler, supprimer ; export | Actions facture, paiement, avoir, devis | Tous | W23–W28, W37 | 7 / 3 (filtres : 0) | Filtres combinés ; cohérence des statuts après paiement ou avoir |
| I24 | Éditeur de facture (création, modification) | `pages/invoice-editor.tsx` et `editor/*` | Comme l'éditeur de devis, avec numérotation et stock | `createInvoice`, `updateInvoice`, copilot | Tous | W23, W24 | 2 / 0 | Stock insuffisant ; client inactif ; modification d'une facture payée |
| I25 | Détail d'une facture | `invoices/InvoiceDetailsDialog.tsx` | Lignes, paiements, aperçu, paiement | Historique des paiements | Tous | W27 | 1 / 0 | Facture annulée ou soldée |
| I26 | Enregistrement d'un paiement | `invoices/PaymentDialog.tsx` | Montant, mode, date, référence | `createPayment` | Tous (contrôle de rôle à confirmer) | W27 | 3 / 0 | Trop-perçu, paiement nul, double clic, facture annulée |
| I27 | Annulation d'une facture | `invoices/InvoiceCancelDialog.tsx` | Confirmation avec motif | `updateInvoice` (à confirmer) | À confirmer | W25 | 1 / 0 | Facture payée ou avec avoir |
| I28 | Suppression d'une facture | `invoices/InvoiceDeleteDialog.tsx` | Confirmation | `deleteInvoice` | À confirmer | W26 | 1 / 0 | Respect de la suppression logique ; effet sur la numérotation |
| I29 | Liste des avoirs | `pages/credit-notes.tsx`, `CreditNoteViews` | Vues, statuts (crédit client, remboursable, remboursé, imputé), aperçu, PDF, partage, remboursement ; export | Actions avoir | Tous | W29–W31 | 1 / 0 (vues : 2) | Remboursement répété |
| I30 | Création d'un avoir | `features/credit-notes/CreateCreditNoteModal.tsx`, `CreditNoteFormBody`, `CreditNoteSuccessView` | Choix des lignes et quantités, motif, plafond | `createCreditNote`, `getInvoices` | Tous ; garde de licence | W29 | 1 / 0 (formulaire : 0) | Dépassement du plafond ; avoirs successifs ; réintégration du stock |
| I31 | Détail d'un avoir | `credit-notes/CreditNoteDetailsDialog.tsx` | Consultation, aperçu, PDF | — | Tous | W29 | 1 / 0 | — |

### 4.4 Référentiels

| ID | Interface | Emplacement | Objectif et actions | Dépendances | Droits | Workflows | Tests | Tests manquants |
|---|---|---|---|---|---|---|---|---|
| I32 | Liste des clients | `pages/clients.tsx`, `ClientViews` | Vues, recherche, ajouter, modifier, activer ou désactiver, voir, supprimer ; export | 5 actions client | Tous | W10–W14 | 3 / 2 (vues : 0) | Recherche et filtres ; client avec documents |
| I33 | Formulaire client | `clients/ClientFormDialog.tsx` | Création et modification | `createClient`, `updateClient` | Tous | W10, W11 | 0 / 0 | Aucun test de l'écran ; doublons ; NIF invalide |
| I34 | Détail d'un client | `clients/ClientDetailsDialog.tsx` | Fiche et historique des paiements | `getClientPaymentHistory` | Tous | W12 | 1 / 0 | Historique volumineux |
| I35 | Suppression d'un client | `clients/ClientDeleteDialog.tsx` | Confirmation | `deleteClient` | Tous (à confirmer) | W14 | 0 / 0 | Client lié à des factures |
| I36 | Catalogue des services | `pages/services.tsx`, `ServiceViews` | Vues, recherche, création, modification, détail, suppression ; export | 5 actions service | Tous | W15, W16 | 4 / 2 (vues : 0) | Service suivi en stock |
| I37 | Formulaire service | `services/ServiceFormDialog.tsx` | Nom, prix, régime fiscal, suivi du stock, listes personnalisées | `createService`, `updateService`, options | Tous | W15–W17 | 2 / 0 | Prix négatif, doublon |
| I38 | Détail d'un service | `services/ServiceDetailsDialog.tsx` | Consultation | — | Tous | W16 | 0 / 0 | Aucun test |
| I39 | Suppression d'un service | `services/ServiceDeleteDialog.tsx` | Confirmation | `deleteService` | Tous (à confirmer) | W16 | 0 / 0 | Service utilisé dans des documents |
| I40 | Gestion du stock | `pages/stock.tsx` | Catalogue, filtre par état, alertes de stock bas, sortie de stock, export | 4 actions stock | Tous | W32, W33 | 2 / 0 | Seuils, stock négatif |
| I41 | Mouvement de stock | `stock/StockMovementDialog.tsx` | Entrée, sortie, ajustement | `recordStockMovement` | Tous ; ajustement réservé à `admin` (§9, R04) | W32 | 0 / 0 | Aucun test de l'écran ; droits |
| I42 | Historique du stock | `stock/StockHistoryDialog.tsx` | Mouvements par service, filtres | `getStockMovements` | Tous | W32 | 1 / 0 | Historique volumineux |
| I43 | Listes personnalisables | `common/EditableSelect.tsx` | Ajout et retrait d'options dans les listes déroulantes | 3 actions d'options | Tous (aucun contrôle de rôle) | W17 | 0 / 0 (actions : 1) | Option utilisée, puis retirée |

### 4.5 Documents, partage et exports

| ID | Interface | Emplacement | Objectif et actions | Dépendances | Droits | Workflows | Tests | Tests manquants |
|---|---|---|---|---|---|---|---|---|
| I44 | Visionneuse plein écran | `fullscreen-document-viewer.tsx` | Aperçu A4, impression, export PDF, partage | IPC `print-*`, `export-pdf` | Tous | W38, W39 | 2 / 0 | Impression réelle sous Electron |
| I45 | Document A4 (rendu) | `document-a4.tsx`, `A4Header`, `A4FiscalSummary`, `A4Footer`, `pdf-document`, `pdf-styles` | Mise en page fiscale, logo, montant en lettres | Moteur fiscal, paramètres | — | W38 | 1 / 0 (A4 : 0 en direct) | Document de plusieurs pages ; exonérations |
| I46 | Modale de partage | `share/ShareDocumentModal.tsx` | E-mail SMTP, test de connexion, WhatsApp, enregistrement et ouverture du PDF | 3 actions partage, IPC | Tous | W40, W41 | 1 / 0 (lecture du source uniquement) | Envoi réel sur un SMTP de test ; erreurs réseau |
| I47 | Modale d'export | `export/DataExportModal.tsx` (1 150 lignes) | 9 périmètres Excel : tout, audit, clients, avoirs, factures, livre, devis, services, stock | Actions de lecture | Tous (audit réservé à `admin` ?) | W42 | 1 / 0 | Export de gros volume ; export de l'audit par un `user` |
| I48 | Modale de succès d'un document | `common/DocumentSuccessModal.tsx` (`CreationSuccessModal` en est un alias) | Après création : aperçu, téléchargement, partage, retour | — | Tous | W18, W23, W29 | 1 / 0 | — |
| I49 | Recherche et sélection d'un client (éditeurs) | `editor/ClientSelectCard.tsx`, `editor/DocumentCommercialHeader.tsx` | Deux variantes du même dialogue de recherche | `getClients`, `createClient` | Tous | W18, W23 | 0 et 1 / 0 | Variantes divergentes |
| I50 | Lignes et synthèse fiscale (éditeurs) | `editor/EditorItemsTable.tsx`, `editor/FiscalSummaryCard.tsx` | Lignes, quantités, remises, taxes activées, totaux | `getServices`, moteur fiscal | Tous | W18, W23 | 2 et 0 / 0 | Synthèse fiscale non testée |

### 4.6 Administration et paramètres

| ID | Interface | Emplacement | Objectif et actions | Dépendances | Droits | Workflows | Tests | Tests manquants |
|---|---|---|---|---|---|---|---|---|
| I51 | Liste des utilisateurs | `pages/users.tsx`, `UserTableRow` | Filtres ; modifier, changer le statut, réinitialiser le mot de passe, supprimer | `getUsers`, `updateUser`, `deleteUser` | `admin` | W43 | 2 / 2 (ligne : 0) | Désactivation de son propre compte ; dernier administrateur |
| I52 | Éditeur d'utilisateur | `pages/user-editor.tsx`, `UserRoleSelector`, `UserSummaryCard`, `PasswordStrengthIndicator` | Création et modification, rôle, mot de passe | `createUser`, `updateUser` | `admin` | W43 | 2 / 0 | Adresse en double ; mot de passe faible |
| I53 | Modales utilisateurs (4) | `users/UserModals.tsx` : statut, « Suppression définitive », mot de passe affiché une fois, réinitialisation | Confirmations | `updateUser`, `deleteUser` | `admin` | W43 | 0 / 0 | Aucun test |
| I54 | Paramètres (5 onglets) | `pages/settings.tsx` ; onglets `company`, `billing`, `bank`, `security`, `system` | Société (logo, NIF, RCCM) ; facturation (taux, taxes, préfixes) ; banque ; sécurité ; système | `getSettings`, `updateSettings` | Tous en lecture ; écriture à confirmer | W44 | Onglets 1 à 2 / page 0 / 2 | Modification par un `user` ; logo trop lourd ; changement de taux après émission |
| I55 | Gestionnaire de mises à jour | `settings/UpdateManager.tsx` | Vérifier, télécharger, installer | IPC `updater:*` | À confirmer | W54 | 0 / 0 | Aucun test |

### 4.7 Fenêtres et surfaces techniques Electron

| ID | Interface | Emplacement | Objectif | Droits | Workflows | Tests | Tests manquants |
|---|---|---|---|---|---|---|---|
| I56 | Fenêtre principale | `main/window.js` | Hôte de l'application, isolation du contexte | — | Tous | `phase3-packaging-autoupdater` (à confirmer) | Démarrage réel, arrêt propre |
| I57 | Fenêtre WhatsApp intégrée | `main/ipc.js`, `app:open-whatsapp-in-app` | Partage WhatsApp | — | W41 | 0 | Aucun test |
| I58 | Fenêtres cachées d'impression et de PDF (3) | `main/ipc.js` : `print-document`, `export-pdf`, `app:render-pdf-buffer` | Rendu hors écran | — | W38, W39 | 0 | Fuite de fenêtres en cas d'erreur |
| I59 | Santé du serveur | `app/api/health/route.ts` | Sonde utilisée au démarrage | Public | W56 | 0 / 1 | — |

### 4.8 Hub

Dans ce tableau, la colonne « Tests » rattache les fichiers de tests Hub d'après leur nom seulement. Ce rattachement n'est pas vérifié.

| ID | Interface | Emplacement | Objectif | Droits | Workflows | Tests |
|---|---|---|---|---|---|---|
| HI01 | Connexion | `app/login` | Authentification Supabase | Public | H01 | `auth-security` |
| HI02 | MFA (accueil, enrôlement, vérification) | `app/mfa`, `mfa/enroll`, `mfa/verify` | TOTP, niveau AAL2 | Session | H01 | `auth-security` |
| HI03 | Racine | `app/page.tsx` | Redirection | — | H01 | — |
| HI04 | Vue d'ensemble | `admin/page.tsx` | Indicateurs du parc | Super-admin | H02 | `hub-pages-render` |
| HI05 | Organisations | `admin/tenants` | Liste, création, suspension, plan, notes | Super-admin | H03 | `tenant-management` |
| HI06 | Fiche 360 d'une organisation | `admin/tenants/[id]` | Vue consolidée, accès d'urgence (break-glass) | Super-admin | H03 | `tenant-management` |
| HI07 | Licences | `admin/licences` | Prolongation, création de plans | Super-admin | H04 | `security-licences` |
| HI08 | Finance | `admin/finance` | Revenus et abonnements | Super-admin | H05 | `sync-finance` |
| HI09 | Adoption | `admin/adoption` | Entonnoir d'adoption | Super-admin | H05 | `adoption-health` |
| HI10 | Flotte de synchronisation | `admin/sync` | État des postes | Super-admin | H05 | `sync-finance` |
| HI11 | Sécurité | `admin/security` | Audit du Hub | Super-admin | H05 | À confirmer |
| HI12 | Alertes | `admin/alerts` | Résolution | Super-admin | H06 | À confirmer |
| HI13 | Annonces | `admin/announcements` | Création, activation | Super-admin | H06 | À confirmer |
| HI14 | Paramètres | `admin/settings` | — | Super-admin | H07 | À confirmer |
| HI15 | Shell d'administration | `components/admin/*` : barre latérale, en-tête, palette, menu mobile, fil d'Ariane, barre de progression | Navigation | Super-admin | Transverse | `ux-navigation-resilience` |
| HI16 | États d'erreur, de chargement, introuvable | `admin/error.tsx`, `loading.tsx`, `not-found.tsx` | — | — | Transverse | À confirmer |
| HI17 | Thème | `theme-toggle`, `theme-provider` | — | — | — | — |
| HI18 | Notifications | `toast-context` | Retours d'action | — | — | — |

## 5. Fonctionnalités recensées (175)

Une fonctionnalité est ici une capacité distincte, accessible à l'utilisateur ou exécutée par le système. Statut de toutes : **Non évalué**.

**M01 Installation** : F001 assistant en 6 étapes ; F002 validation du schéma ; F003 création de l'organisation et de l'administrateur ; F004 création du compte cloud ; F005 refus d'une seconde installation.

**M02 Rattachement** : F006 rattacher un poste à une organisation cloud existante. **Aucun écran ne le permet** (§9, R01).

**M03 Authentification** : F007 connexion par identifiant ou e-mail ; F008 limitation des tentatives ; F009 session signée et expiration ; F010 synchronisation de la session cloud ; F011 déconnexion avec confirmation, bornée à 2 s ; F012 mot de passe forcé à la première connexion ; F013 changement volontaire du mot de passe ; F014 redirections par `proxy.ts` ; F015 refus du rôle `superadmin` sur le desktop.

**M04 Shell** : F016 navigation par groupes filtrée par rôle ; F017 garde des vues admin ; F018 barre supérieure ; F019 palette de 16 commandes ; F020 raccourcis clavier ; F021 préchargement au repos ; F022 nouvelle tentative de chargement des modules ; F023 garde des modifications non enregistrées ; F024 frontière d'erreur ; F025 thème clair et sombre ; F026 bannière d'annonces.

**M05 Tableau de bord** : F027 indicateurs administrateur ; F028 graphique du chiffre d'affaires ; F029 chronologie d'activité ; F030 tableau de bord opérateur ; F031 amorçage initial des données ; F032 squelettes de chargement.

**M06 Clients** : F033 liste et vues ; F034 recherche et tri ; F035 création ; F036 modification ; F037 fiche et historique des paiements ; F038 activation et désactivation ; F039 suppression logique ; F040 export ; F041 recherche et création depuis les éditeurs.

**M07 Services** : F042 catalogue et vues ; F043 création ; F044 modification ; F045 détail ; F046 suppression ; F047 export ; F048 régime fiscal par service ; F049 lien entre article et service ; F050 sélection dans les lignes de document.

**M08 Stock** : F051 catalogue et filtre par état ; F052 entrée et sortie manuelles ; F053 ajustement (admin) ; F054 historique ; F055 alertes de stock bas ; F056 déduction automatique à la facturation ; F057 réintégration par avoir ; F058 export.

**M09 Devis** : F059 liste, filtres, tri, pagination ; F060 éditeur ; F061 calcul fiscal en direct ; F062 statuts ; F063 conversion en facture ; F064 verrouillage du devis converti ; F065 suppression ; F066 détail ; F067 aperçu, PDF, partage ; F068 export ; F069 numérotation `DEV`.

**M10 Factures** : F070 liste, filtres, tri, pagination ; F071 badge « annulée » ; F072 éditeur ; F073 numérotation `FAC` annuelle, avec préfixe de poste ; F074 contrôle du client et du stock ; F075 annulation avec motif ; F076 suppression logique ; F077 détail ; F078 aperçu, PDF, partage ; F079 avoir depuis la facture ; F080 paiement depuis la liste ou le détail ; F081 export ; F082 lecture sans effet de bord (ADR-0089) ; F083 fiscalité par ligne v2 (désactivée, ADR-0043).

**M11 Paiements** : F084 paiement total ou partiel ; F085 recalcul du statut (payée, partielle, impayée, en retard) ; F086 historique par facture ; F087 historique par client ; F088 écriture associée au livre (à confirmer) ; F089 suppression d'un paiement (action sans écran).

**M12 Avoirs** : F090 création depuis une facture ; F091 plafond cumulé ; F092 recalcul du solde ; F093 liste et vues ; F094 détail ; F095 remboursement ou imputation ; F096 aperçu, PDF, partage ; F097 export ; F098 réintégration du stock ; F099 suppression d'un avoir (action sans écran) ; F100 numérotation `AVR`.

**M13 Livre** : F101 vue par mois et par année ; F102 indicateurs ; F103 recette ou dépense ; F104 justificatif en image ; F105 consultation du justificatif ; F106 détail ; F107 suppression ; F108 synthèse ; F109 filtre par date ; F110 export.

**M14 Documents** : F111 rendu A4 fiscal ; F112 logo de la société ; F113 montant en lettres ; F114 visionneuse plein écran ; F115 impression native ; F116 export PDF ; F117 enregistrement du PDF et ouverture du dossier ; F118 modale de succès après création.

**M15 Partage** : F119 envoi par e-mail depuis l'application ; F120 test de connexion SMTP ; F121 WhatsApp dans une fenêtre intégrée ; F122 WhatsApp par lien externe ; F123 trace des partages.

**M16 Exports** : F124 export Excel mis en forme, 9 périmètres ; F125 choix de la période.

**M17 Utilisateurs** : F126 liste et filtres ; F127 création ; F128 modification et rôle ; F129 activation et désactivation ; F130 réinitialisation du mot de passe, affiché une seule fois ; F131 suppression ; F132 membres cloud en attente, chiffrés (ADR-0003) ; F133 indicateur de robustesse du mot de passe.

**M18 Paramètres** : F134 société (logo, NIF, RCCM) ; F135 facturation (taux, taxes actives, préfixes) ; F136 banque ; F137 sécurité ; F138 système ; F139 paramètres SMTP.

**M19 Listes personnalisables** : F140 ajout et retrait d'options.

**M20 Audit** : F141 journal paginé et trié ; F142 traces écrites par 12 fichiers (11 fichiers d'actions et un repository) ; F143 export.

**M21 Notifications** : F144 centre de notifications ; F145 cloche de la barre supérieure.

**M22 Copilot** : F146 état du service ; F147 suggestions selon le contexte ; F148 question en langage naturel ; F149 assistance dans les éditeurs.

**M23 Synchronisation** : F150 synchronisation périodique ; F151 envoi par lots et réception paginée ; F152 conflits enregistrés (`sync_conflicts`) ; F153 quarantaine (`sync_failures`) ; F154 tombstones ; F155 indicateur d'état et hydratation du store.

**M24 Licence et Hub** : F156 statut de licence mis en cache ; F157 passage en lecture seule ; F158 annonces ; F159 drapeaux de fonctionnalités ; F160 télémétrie du poste.

**M25 et M26 Persistance et Electron** : F161 migrations versionnées et sauvegarde pré-migration ; F162 sauvegarde quotidienne vérifiée et rotation ; F163 arrêt propre ; F164 identifiant de poste ; F165 secrets chiffrés et journaux masqués ; F166 contrôle de provenance IPC ; F167 mise à jour automatique ; F168 ouverture contrôlée des liens externes.

**Hub** : F169 connexion et MFA ; F170 indicateurs du parc ; F171 gestion des organisations (création, suspension, plan, notes) ; F172 accès d'urgence (break-glass) audité ; F173 licences et plans ; F174 finance, adoption, flotte, sécurité ; F175 annonces et alertes.

## 6. Workflows recensés (63)

Statut de tous : **Non évalué**. La colonne « Signal de test » indique seulement qu'un test existant semble concerné ; elle ne vaut pas validation.

| ID | Workflow | Modules | Point d'entrée | Effets sur les autres modules | Signal de test |
|---|---|---|---|---|---|
| W01 | Première installation du poste | M01, M03, M23 | I03 | Organisation locale et cloud, administrateur, paramètres | Unitaire partiel ; intégration jamais exécutée |
| W02 | Rattachement d'un second poste | M02 | **Aucun écran** | Utilisateur et organisation locaux | Aucun |
| W03 | Connexion locale | M03 | I02 | Session, journal d'audit | Intégration jamais exécutée |
| W04 | Synchronisation de la session cloud | M03, M23 | I02 | Jeton cloud | Tests F1 rouges |
| W05 | Mot de passe forcé à la première connexion | M03, M17 | I10 | `users` | Aucun |
| W06 | Changement volontaire du mot de passe | M03 | I06 | `users` | Aucun |
| W07 | Déconnexion | M03, M04 | I05, I06 | Purge de la session locale | `supabase-session-logout` |
| W08 | Navigation, palette, raccourcis, garde des vues admin | M04 | I04–I07 | — | Partiel |
| W09 | Consultation du tableau de bord | M05 | I12, I13 | Lecture de tous les modules | Partiel |
| W10 | Création d'un client | M06 | I32, I33, I49 | Disponible dans les éditeurs, synchronisé | Unitaire (18 références) |
| W11 | Modification d'un client | M06 | I33 | Documents existants (nom figé ou non : à confirmer) | Unitaire |
| W12 | Consultation d'un client et de ses paiements | M06, M11 | I34 | — | Unitaire |
| W13 | Activation et désactivation d'un client | M06 | I32 | Refus dans les éditeurs | À confirmer |
| W14 | Suppression d'un client | M06 | I35 | Documents liés ; tombstone | Unitaire |
| W15 | Création d'un service (avec ou sans stock) | M07, M08 | I36, I37 | Catalogue des éditeurs ; stock | Unitaire |
| W16 | Modification, consultation, suppression d'un service | M07 | I36–I39 | Documents liés | Unitaire |
| W17 | Gestion des listes personnalisables | M19 | I43 | Formulaires | Unitaire (1) |
| W18 | Création d'un devis | M09, M06, M07, M27 | I19, I20 | Séquence `DEV` | Unitaire ; e2e jamais exécuté |
| W19 | Modification d'un devis | M09 | I20 | Lignes (suppression physique : §9, R06) | Unitaire |
| W20 | Changement de statut d'un devis | M09 | I19 | — | Unitaire (1) |
| W21 | Conversion d'un devis en facture | M09, M10, M08 | I21 | Facture, séquence `FAC`, stock, verrouillage du devis | Unitaire |
| W22 | Suppression d'un devis | M09 | I22 | — | Unitaire |
| W23 | Création d'une facture | M10, M06, M07, M08, M27 | I23, I24 | Séquence, stock, tableau de bord, synchronisation | Unitaire ; e2e jamais exécuté |
| W24 | Modification d'une facture | M10 | I24 | Stock, lignes, totaux | Unitaire |
| W25 | Annulation d'une facture | M10, M08, M11 | I27 | Statut, stock, solde | Unitaire (1) |
| W26 | Suppression d'une facture | M10 | I28 | Règle de suppression logique, tombstones refusées (ADR-0089) | Unitaire |
| W27 | Paiement total ou partiel | M11, M10, M13 | I25, I26 | Statut de la facture, livre (à confirmer), tableau de bord | Unitaire |
| W28 | Suppression d'un paiement | M11 | **Aucun écran** | Statut de la facture | Aucun |
| W29 | Émission d'un avoir | M12, M10, M08 | I23, I30 | Solde, plafond, stock, séquence `AVR` | Unitaire |
| W30 | Remboursement ou imputation d'un avoir | M12, M13 | I29 | Statut de l'avoir, livre (à confirmer) | Unitaire (1) |
| W31 | Suppression d'un avoir | M12 | **Aucun écran** | Solde de la facture | Aucun |
| W32 | Mouvement manuel de stock et alertes | M08 | I40–I42 | Disponibilité dans les éditeurs | Unitaire |
| W33 | Mouvements automatiques (facture, avoir) | M08, M10, M12 | Indirect | — | Unitaire |
| W34 | Saisie d'une écriture au livre | M13 | I14, I15 | Indicateurs, tableau de bord | Aucun sur l'action |
| W35 | Consultation et suppression d'une écriture | M13 | I16 | — | Aucun |
| W36 | Synthèse et filtres du livre | M13 | I14 | — | Lecture du source |
| W37 | Recherche, filtres, tri, pagination des listes (9 listes) | M06–M13, M17, M20 | Listes | — | Partiel |
| W38 | Aperçu et impression d'un document | M14 | I44, I45 | — | Partiel, sans Electron réel |
| W39 | Export PDF, enregistrement, ouverture du dossier | M14, M26 | I44, I46 | Système de fichiers | Aucun en réel |
| W40 | Envoi d'un document par e-mail (et test SMTP) | M15, M18 | I46 | Trace du partage | Lecture du source |
| W41 | Partage WhatsApp | M15, M26 | I46, I57 | — | Aucun |
| W42 | Export Excel (9 périmètres) | M16 | I47 | — | Unitaire (1) |
| W43 | Cycle de vie d'un utilisateur | M17, M23 | I51–I53 | Membres cloud, journal d'audit | Unitaire |
| W44 | Modification des paramètres | M18, M27, M23 | I54 | Nouveaux documents, synchronisation (en quarantaine) | Unitaire (onglets) |
| W45 | Consultation du journal d'audit | M20 | I18 | — | Unitaire (actions) |
| W46 | Notifications | M21 | I06, I17 | — | Aucun |
| W47 | Synchronisation cloud (envoi, réception, conflits, quarantaine) | M23 | Automatique | Toutes les tables synchronisées | `tests/unit/integrity` (27) |
| W48 | Fonctionnement hors ligne et reprise | M23, M03 | Transverse | — | Partiel |
| W49 | Passage en lecture seule (licence) | M24 | Transverse | Création bloquée (factures, devis, avoirs seulement : §9, R03) | Unitaire |
| W50 | Annonces et drapeaux du Hub | M24 | I08 | — | Unitaire |
| W51 | Télémétrie du poste | M24 | Automatique | Hub (flotte) | Unitaire |
| W52 | Sauvegarde quotidienne, pré-migration, arrêt propre | M25, M26 | Automatique | — | Unitaire ; jamais en réel |
| W53 | Restauration d'une sauvegarde | M25 | **Aucun écran ni procédure applicative** | — | Aucun |
| W54 | Mise à jour automatique | M26 | I55 | — | Unitaire (packaging) |
| W55 | Copilot IA | M22 | I09, éditeurs | Envoi au fournisseur IA | Unitaire ; F6 rouge |
| W56 | Démarrage : migrations, serveur, sonde de santé | M25, M26 | Automatique | — | Unitaire |
| H01 | Connexion au Hub avec MFA | H01 | HI01, HI02 | — | `auth-security` |
| H02 | Gestion d'une organisation (création, suspension, plan, notes) | H03 | HI05 | Licence des postes | `tenant-management` |
| H03 | Accès d'urgence à une organisation | H03 | HI06 | Piste d'audit du Hub | À confirmer |
| H04 | Licences et plans | H04 | HI07 | Lecture seule des postes | `security-licences` |
| H05 | Consultation des indicateurs (finance, adoption, flotte, sécurité) | H02, H05–H08 | HI04, HI08–HI11 | — | Partiel |
| H06 | Annonces et alertes | H09 | HI12, HI13 | Bannière des postes | À confirmer |
| H07 | Paramètres du Hub | H10 | HI14 | — | À confirmer |

## 7. Dépendances entre modules

### 7.1 Effets d'une opération sur les autres modules

```
Client (M06) ─┐
Service (M07) ┼─► Devis (M09) ──conversion──► Facture (M10) ──► Stock (M08) : déduction
Options (M19)─┘                                  │
                                                 ├─► Paiement (M11) ──► statut de la facture
                                                 │        └──► Livre (M13) (à confirmer)
                                                 ├─► Avoir (M12) ──► solde, statut ; Stock : réintégration
                                                 │        └──► Livre (M13) (à confirmer)
                                                 └─► Documents (M14) ─► Partage (M15)
Paramètres (M18) : taux, préfixes, société ─► Moteur fiscal (M27), Documents (M14), numérotation
Tous les modules métier ─► Journal d'audit (M20), Tableau de bord (M05), Exports (M16), Copilot (M22)
Tables synchronisées ─► Synchronisation (M23) ─► Cloud ─► Hub (H02–H08)
Hub (H04, H09) ─► Licence et annonces (M24) ─► lecture seule et bannière sur le poste
```

### 7.2 Points de couplage relevés

- **Moteur fiscal unique** : aucun calcul de taxe codé en dur n'a été trouvé en dehors de `packages/database`. `lib/fiscal` et `lib/math-logic` se contentent de le réexporter.
- **Statut d'une facture** : il est recalculé à quatre endroits : `payment.actions`, `credit-note.actions`, `invoice-logic`, `CreditNoteService`.
- **Mouvements de stock** : ils sont déclenchés par `InvoiceService`, `QuoteService` (conversion) et `CreditNoteService`.
- **Livre des comptes** : il est référencé par `payment.actions`, `credit-note.actions`, `MetricsRepository`, `ai-copilot`, `backup` et `CloudSyncService`.
- **Journal d'audit** : il est écrit par 12 fichiers (11 fichiers d'actions et `LedgerRepository`). **Il n'est pas écrit** par les actions de stock, de partage, de listes personnalisables, de synchronisation ni du copilot.
- **Hydratation au démarrage** : `data-sync.tsx` appelle 8 fichiers d'actions. Une action lente bloque les suivantes (Server Actions exécutées une par une, audit 05).

## 8. Surfaces techniques

### 8.1 Server Actions desktop : contrôles visibles par lecture

**Colonnes**

- **Session** : nombre d'appels à `getSession`.
- **Rôle** : nombre de comparaisons de rôle.
- **Tenant** : appels à `resolveActiveTenantId` (R) ou à `buildTenantFilter` (B).
- **Licence** : appels à `assertLicenseAllowsCreation`.
- **Sans écran** : actions qu'aucun composant n'appelle.
- **Sans test unitaire** : actions qu'aucun test de `tests/unit` ne cite.

| Fichier | Actions | Session | Rôle | Tenant | Licence | Sans écran | Sans test unitaire |
|---|---|---|---|---|---|---|---|
| `ai-copilot` | 3 (+1 alias) | 1 | 0 | R4 B7 | — | — | — |
| `audit` | 2 | 2 | 2 | R3 B3 | — | — | — |
| `auth` | 5 | 3 | 1 | R5 | — | `getMe` | `logoutUser`, `getMe`, `changeOwnPassword` |
| `client` | 5 | 5 | 3 | R6 B6 | — | `getClientById` | — |
| `credit-note` | 5 | 5 | 6 | R6 B5 | 2 | `getCreditNoteById`, `deleteCreditNote` | `deleteCreditNote` |
| `custom-options` | 3 | 3 | 0 | R4 | — | — | — |
| `dashboard` | 2 | 2 | 3 | R2 | — | — | `getInitialAppBootstrap` |
| `hub` | 2 | **0** | 0 | — | — | `checkFeatureFlagAction` | — |
| `invoice` | 5 | 5 | 1 | R6 | 2 | — | — |
| `ledger` | 6 | 6 | 2 | R7 | — | — | 5 sur 6 |
| `payment` | 5 | 5 | 4 | R6 B4 | — | `deletePayment`, `getInvoicePaymentHistory` | `deletePayment` |
| `quote` | 7 | 7 | 3 | R8 B2 | 2 | — | — |
| `service` | 5 | 5 | 3 | R6 B6 | — | `getServiceById` | — |
| `settings` | 2 | 2 | 2 | R2 | — | — | 2 sur 2 |
| `setup` | 2 | **0** (normal avant installation) | 0 | — | — | `enrollExistingTenant` | 2 sur 2 |
| `share` | 3 | 3 | 0 | R3 | — | — | 3 sur 3 |
| `stock` | 4 | 4 | 1 | `session.tenantId` direct | — | — | — |
| `sync` | 1 | 1 | 0 | — | — | — | — |
| `user` | 4 | 4 | 8 | R5 B3 | — | — | — |

Ces comptages montrent la présence d'un contrôle, pas sa justesse. Les failles F4 et F5 se trouvent justement dans `resolveActiveTenantId` et `buildTenantFilter`.

### 8.2 Canaux IPC

| Canal | Rôle | Remarque |
|---|---|---|
| `app:report-ready`, `app:get-version`, `app:get-userData-path` | Démarrage, informations | — |
| `app:open-external` | Ouverture d'une URL externe | Validation de l'URL à vérifier (phase 3) |
| `app:show-item-in-folder` | Ouverture d'un dossier | Validation du chemin à vérifier (phase 3) |
| `print-to-pdf`, `print-document`, `export-pdf`, `app:render-pdf-buffer`, `app:save-and-reveal-pdf` | Impression et PDF (fenêtres cachées) | Fermeture des fenêtres en cas d'erreur à vérifier |
| `app:open-whatsapp-in-app` | Fenêtre WhatsApp | — |
| `updater:check`, `updater:download`, `updater:install` ; événements `updater:status`, `updater:progress` | Mise à jour | — |

`validateSender` est cité 13 fois dans `main/ipc.js` et 5 fois dans `main/updater.js`. Toutes les fenêtres créées déclarent `nodeIntegration: false` et `contextIsolation: true` ; les fenêtres annexes déclarent aussi `sandbox: true`. Le menu d'application est supprimé.

### 8.3 Tables : local et cloud

| Local seulement | Local et cloud | Cloud seulement |
|---|---|---|
| `ledger_entries`, `stock_movements`, `custom_select_options`, `sequences`, `hub_cache`, `pending_cloud_members`, `sync_meta`, `sync_failures`, `sync_tombstones`, `sync_conflicts`, `users` (le cloud utilise `profiles`) | `clients`, `services`, `quotes`, `quote_items`, `invoices`, `invoice_items`, `payments`, `credit_notes`, `credit_note_items`, `audit_logs`, `settings` ↔ `tenant_settings` | `tenants`, `profiles`, `plans`, `tenant_flags`, `hub_audit_logs`, `announcements`, `alerts`, `alert_rules`, `kpi_tenant_daily`, `sync_devices`, `sync_runs` |

## 9. Premières zones de risque

Ces points viennent de la cartographie. Ils sont **ANALYSÉS** ou **À CONFIRMER**, jamais testés. Les gravités sont provisoires ; la phase indiquée les confirmera ou les écartera.

| ID | Constat | Preuve à ce stade | Gravité provisoire | Phase |
|---|---|---|---|---|
| R01 | **Le rattachement d'un second poste n'a pas d'écran.** `enrollExistingTenant` n'est appelée nulle part dans l'interface, et l'assistant d'installation n'appelle que `setupApp`. De plus, l'action ne vérifie pas que le poste est déjà installé : un poste en service pourrait être rattaché à une autre organisation, avec les données locales de la première. Les installations multi-caisses (ADR-0018 et 0019) ne sont donc pas accessibles depuis le produit | ANALYSÉ (`setup.actions.ts`, recherche dans `app/` et `components/`) | Majeure | 1 et 3 |
| R02 | `hub.actions.ts` n'appelle jamais `getSession`. Les annonces et les drapeaux sont lisibles sans session | ANALYSÉ | Mineure, à confirmer selon le contenu de `hub_cache` | 3 |
| R03 | **La lecture seule de licence n'est appliquée qu'aux factures, devis et avoirs** (création). Clients, services, paiements, livre, stock, utilisateurs et paramètres restent modifiables | ANALYSÉ, comptage de `assertLicenseAllowsCreation` ; à comparer avec ADR-0019 | Majeure, à confirmer | 2 et 3 |
| R04 | `recordStockMovement` interdit à un `user` les ajustements manuels, mais **accepte de sa part les types `INVOICE_DEDUCTION` et `CREDIT_NOTE_RESTOCK`**. Un appel direct pourrait donc modifier le stock sans facture ni avoir | ANALYSÉ (`stock.actions.ts:46`) | Majeure | 3 |
| R05 | Huit actions exportées n'ont aucun écran : `getMe`, `getClientById`, `getCreditNoteById`, `deleteCreditNote`, `checkFeatureFlagAction`, `deletePayment`, `getInvoicePaymentHistory`, `getServiceById`. `deleteCreditNote` et `deletePayment` n'ont **ni écran ni test**. Il faut vérifier dans la documentation Next 16.4 si une action non référencée reste appelable | ANALYSÉ, et À CONFIRMER pour l'exposition | Majeure si elles sont exposées | 3 |
| R06 | Lors de la modification d'un devis ou d'une facture, les lignes retirées sont **supprimées physiquement** (`DELETE FROM quote_items` et `invoice_items`). Un test de présence de la colonne `deletedAt` existe juste avant, ce qui peut en faire un simple repli | À CONFIRMER (`InvoiceService.ts:334-393`, `quote.actions.ts:342`) | Majeure si c'est le chemin normal (synchronisation et piste comptable) | 3 |
| R07 | L'interface annonce une « Suppression définitive » d'utilisateur, alors qu'aucun `DELETE FROM users` n'existe dans le code | ANALYSÉ | Mineure (libellé trompeur) | 5 |
| R08 | **Il n'existe aucune restauration de sauvegarde** dans l'application : ni écran, ni action, ni procédure. Les sauvegardes sont produites mais leur usage n'est pas outillé | ANALYSÉ (recherche de « restore » et « restaur ») | Majeure | 1 et 3 |
| R09 | **43 fichiers de tests ne sont jamais exécutés** (intégration, sécurité, performance, Playwright). Aucun test unitaire ne vise les écrans de connexion, de journal d'audit, de notifications, du livre, de la palette, de la bannière, des mises à jour, des modales utilisateurs ni du mouvement de stock | ANALYSÉ | Majeure (couverture) | Toutes |
| R10 | **Composants orphelins** : `features/invoices/InvoiceDeleteDialog`, `features/quotes/QuoteDeleteDialog`, `features/invoices/InvoiceFilters`, `features/quotes/QuoteFilters`, `printable-document` ne sont importés nulle part. Le crochet `useAnimatedNumber` existe en deux exemplaires. Deux variantes du dialogue de recherche de client coexistent | ANALYSÉ | Mineure (backlog) | 5 |
| R11 | **Deux états de session Playwright sont suivis par Git** (`tests/e2e/.auth/adminState.json` et `operatorState.json`). Chacun contient un cookie `auth_session` signé, expiré depuis le 03/10/2026. Les fichiers sont présents sur le disque et inchangés, mais invisibles pour le `ls` de Git Bash (attributs Windows probables) | ANALYSÉ, sans lire les valeurs des cookies | Mineure (expirés, signés par un secret local) | 3 |
| R12 | Le journal d'audit n'enregistre pas les mouvements de stock, les partages, les listes personnalisables ni les synchronisations | ANALYSÉ (comptage de `logAudit`) | Majeure pour le stock, à confirmer | 2 et 3 |
| R13 | `SetupService.isInitialized` ne compte que les utilisateurs actifs et non supprimés. Si aucun utilisateur actif ne reste, l'installation peut être relancée par-dessus les données | À CONFIRMER | Majeure si c'est atteignable | 3 |
| R14 | Le livre, le stock, les listes personnalisables et les séquences ne sont pas synchronisés. Un poste perdu emporte ces données | ANALYSÉ (§8.3) | Majeure | 3 |
| R15 | Risques déjà connus et toujours ouverts : failles F1, F2, F4, F5 et F6 ; paramètres en quarantaine (`smtp_host`) ; latence à gros volume ; écart d'arrondi de 1 XAF | Rapports antérieurs | — | 2, 3, 4 |
| R16 | `lib/db.ts` revient à un fichier `database.sqlite` dans le dossier courant (chemin hérité) quand aucun autre chemin n'est résolu. Un lancement mal configuré pourrait ouvrir une autre base que celle attendue | À CONFIRMER (`lib/db.ts:64-65`) | Mineure | 3 |

## 10. Plan détaillé des phases suivantes

### 10.1 Correspondance avec les livrables

| Phase de la mission | Livrable |
|---|---|
| 0 Cartographie | `00-inventory.md` (ce document) |
| 1 Workflows | `02-workflow-audit.md` |
| 2 Métier, fiscalité, comptabilité | `03-business-data-security.md`, partie A |
| 3 Données et sécurité | `03-business-data-security.md`, partie B |
| 4 Performances | `04-performance-audit.md` |
| 5 Interfaces et interactions | `01-interface-audit.md` et `05-visual-cleanup-backlog.md` |
| Synthèse | `06-final-report.md` |

### 10.2 Lot 0 : préparation de l'environnement de preuve

Ce lot précède toute exécution. Il ne modifie aucun fichier applicatif.

1. **Suite de référence.** Lancer `npx vitest run` dans `apps/desktop`, depuis PowerShell. Attendu : les 29 échecs connus, et aucun autre. Les tests n'écrivent que dans des bases temporaires.
2. **Harnais d'audit.** Écrire, dans un dossier propre à la mission (par exemple `apps/desktop/tests/audit-08/` avec sa propre configuration, comme le banc `audit-05`), des tests qui appellent **les vraies Server Actions** sur une base temporaire, avec une session simulée. Les données sont synthétiques : un tenant A, un tenant B, un `admin` et un `user` par tenant.
3. **Application réelle sur base temporaire.** La variable `TEST_DB_PATH` (`lib/db.ts:12`, utilisée par `playwright.config.ts`) permet de lancer `next dev`, puis Playwright, sur une copie synthétique, sans toucher `apps/desktop/data/database.sqlite`. **Ce lancement demande votre autorisation.** Lors de la session précédente, l'arrêt de processus avait été refusé par le classificateur de permissions.
4. **Cloud.** Tant que la décision D3 n'est pas prise, aucun test ne touche un Supabase réel. La synchronisation se teste avec `tests/helpers/fake-supabase.ts`, et la RLS avec pgTAP sur le labo local uniquement.

Critère de sortie : la suite de référence est reproduite, le harnais tourne sur une base temporaire, et le lancement réel est autorisé ou explicitement écarté.

### 10.3 Phase 1 : workflows

Elle se mène par lots, un lot par session au plus. Chaque lot produit sa section de `02-workflow-audit.md` et une passation.

| Lot | Workflows | Contenu |
|---|---|---|
| 1A Référentiels | W10–W17, W32, W33 | Clients, services, listes, stock |
| 1B Cycle commercial | W18–W31 | Devis, conversion, facture, paiement total et partiel, annulation, avoir |
| 1C Pilotage | W09, W34–W37, W45, W46 | Tableau de bord, livre, audit, notifications, listes |
| 1D Documents | W38–W42 | Aperçu, PDF, impression, e-mail, WhatsApp, exports |
| 1E Accès et administration | W01–W08, W43, W44 | Installation, connexion, mots de passe, utilisateurs, paramètres |
| 1F Système | W47–W56 | Synchronisation, hors ligne, licence, Hub, sauvegardes, mises à jour, copilot |
| 1G Hub | H01–H07 | Sur le labo local seulement |

Pour chaque workflow, la grille de la mission s'applique : parcours nominal, champs manquants, données invalides, doublons, annulation, retour arrière, erreur réseau, erreur de base, interruption, répétition, conséquences sur les autres modules. Chaque effet est vérifié **dans la base temporaire**, pas seulement dans l'interface.

Critère de validation d'un workflow : chaque cas de la grille est TESTÉ, avec sa preuve (test, journal ou capture), ou classé NON TESTABLE avec sa raison.

### 10.4 Phase 2 : métier, fiscalité, comptabilité

- **Moteur fiscal** : tables de cas contrôlés comparées à ADR-0041, 0043 et 0056. Cas limites : remise totale, quantités décimales, taxes désactivées, régimes v2, très grands montants, arrondis (écart de −1 XAF).
- **Paiements, soldes et statuts** : toutes les transitions, y compris trop-perçu, paiement après annulation et avoir après paiement.
- **Avoirs** : plafond cumulé, avoirs successifs, remboursement et imputation, réintégration du stock.
- **Numérotation** : changement d'année, préfixe de poste, unicité, absence de renumérotation (ADR-0089), décision D1 rappelée.
- **Cohérence relationnelle** : client, documents, paiements, écritures du livre, stock.

Aucune règle fiscale ne sera modifiée. Toute divergence sera signalée avec sa source.

### 10.5 Phase 3 : données et sécurité

- **Matrice d'accès automatisée** : chacune des 71 actions, appelée sans session, avec le rôle `user`, depuis l'autre tenant et en licence expirée. Résultat attendu documenté pour chaque cas.
- Les 26 tests rouges F1–F6 sont à relancer tels quels, sans modification.
- R01 à R06, R11 à R14 et R16 sont à confirmer ou à écarter.
- **IPC** : validation de l'URL et du chemin, fermeture des fenêtres cachées.
- **Synchronisation entre deux installations** avec `fake-supabase` : conflits, tombstones, interruption, reprise.
- **Sauvegarde et restauration** : vérification d'une restauration manuelle sur une base temporaire (R08).
- **RLS** : pgTAP sur le labo local.

### 10.6 Phase 4 : performances

- Reprise du banc `audit-05` (paliers S, M, L) pour éviter de mesurer deux fois ce qui l'a déjà été.
- Ajout de mesures manquantes : temps d'ouverture de chaque vue (traces Playwright), temps de chaque action, nombre de requêtes SQL par action (détection des requêtes N+1), rendus React inutiles (Profiler), mémoire, appels sans délai maximal.
- Les conditions de chaque mesure sont consignées : machine, volume, base, version.

### 10.7 Phase 5 : interfaces et interactions

- Grille par interface (I01 à I59, HI01 à HI18) : fonction réelle de chaque bouton, liens, validations, états de chargement, d'erreur et sans données, confirmations, double soumission, gros volume, droits affichés contre droits appliqués côté serveur.
- Les éléments parasites, redondants ou orphelins (R07, R10…) vont dans `05-visual-cleanup-backlog.md`, sans aucune modification.

### 10.8 Gestion du contexte

- Une phase ou un lot par session.
- En fin de lot : rapport intermédiaire et passation dans la section correspondante.
- Ce document sert d'index : les identifiants I, W, F et R sont stables et repris dans les rapports suivants.
