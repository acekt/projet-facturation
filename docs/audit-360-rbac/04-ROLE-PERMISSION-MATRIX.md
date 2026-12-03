# 04 — Matrice complète des droits

> **Audit statique, 03/12/2026.** Le rôle utilisé par le serveur est celui du **cookie**, sauf mention « (base) ».
>
> **Légende** :
> - **✓** : droit explicitement accordé par un contrôle ;
> - **✓i** : accordé implicitement, sans contrôle de rôle (session valide suffit) ;
> - **✓p** : accordé sur ses **propres** documents seulement ;
> - **✗** : refus explicite côté serveur ;
> - **—** : sans objet.
>
> **Colonne « Superadmin »** : le super-administrateur de plateforme est **refusé sur le Desktop**. Il n'agit sur les données d'une entreprise **que** par le Cloud (`is_superadmin()` dans les politiques RLS) et par les actions du Hub.
>
> Chemins desktop relatifs à `apps/desktop/`. **NV** = non vérifié.

## 1. Desktop

| Module | Opération | Admin | Opérateur | Superadmin | Contrôle interface | Contrôle serveur |
|---|---|:-:|:-:|:-:|---|---|
| **Utilisateurs** | Consulter, créer | ✓ | ✗ | — | Menu (`roles: ['admin']`) ; `ADMIN_ONLY_PAGES` | `user.actions.ts:22, 51` |
| | Modifier (rôle, activation, mot de passe) | ✓ (pas soi-même vers opérateur ; dernier administrateur protégé) | ✗ | — | idem | `user.actions.ts:128, 143-160, 189-193` |
| | Supprimer (*soft delete*) | ✓ (pas soi-même ; dernier administrateur protégé) | ✗ | — | idem | `user.actions.ts:212-232` |
| | Changer son propre mot de passe | ✓i | ✓i | — | Dialogue | `changeOwnPassword` (session) |
| **Clients** | Consulter | ✓i | ✓i | — | — | Session et tenant |
| | Créer, modifier | ✓ | ✓ | — | `ClientViews.tsx:55` (`canEdit`) | `client.actions.ts:52, 91` (personnel) |
| | Supprimer | ✓ | ✗ | — | `ClientViews.tsx:56` | `client.actions.ts:149` |
| **Catalogue** (services et articles) | Consulter | ✓i | ✓i | — | — | Session et tenant |
| | Créer, modifier, supprimer | ✓ | ✗ | — | `ServiceViews.tsx:51` (`isAdmin`) ; `EditorItemsTable` (`Permissions.manageCatalog`) | `service.actions.ts:63, 117, 175` (direct) |
| **Stock** | Consulter le catalogue, les mouvements, les alertes | ✓i | ✓i | — | — | Session ; tenant filtré dans `StockRepository` |
| | Mouvement manuel (entrée, sortie) | ✓ | ✓ (règle du 20/11) | — | `stock.tsx:57` | `stock.actions.ts:55` (personnel) ; auteur tracé |
| **Devis** | Consulter (toute l'équipe, ADR-0097) | ✓i | ✓i | — | — | Session et tenant |
| | Créer | ✓ (base) | ✓ (base) | — | `quotes.tsx:293` | `quote.actions.ts:96-97`. Rôle **relu en base**, mais `is_active` n'est pas vérifié |
| | Modifier | ✓ | ✓p | — | `QuoteViews.tsx:194-203` | Filtre par auteur (`QuoteRepository.findWithStatus`) |
| | Marquer envoyé ou refusé | ✓ | ✓p | — | idem | `quote.actions.ts:419` (base), puis l. 423 (cookie). **Deux sources dans la même action** |
| | Convertir en facture | ✓ | ✓p | — | idem | `quote.actions.ts:451-452` (base) ; `QuoteService.ts:80` ; `InvoiceService.ts:204` |
| | Supprimer | ✓ | ✗ | — | `QuoteViews.tsx:203` | `quote.actions.ts:390` |
| | Dupliquer | ✗ | ✓p | — | — | `QuoteService.ts:268` (**seul l'opérateur**). Code **inaccessible** : aucun appelant |
| **Factures** | Consulter (toute l'équipe) | ✓i | ✓i | — | — | Session et tenant |
| | Créer, émettre | ✓i | ✓i | — | `invoices.tsx:337` | Session seule ; numérotation à l'émission |
| | Modifier un brouillon | ✓ | ✓p | — | `InvoiceViews.tsx:171` (`canModify`) | `InvoiceService.updateDraftInvoice` (filtre `findById` par auteur, `InvoiceService.ts:325`) |
| | Supprimer un brouillon | ✓ | ✓p | — | `Permissions.deleteDraftInvoice` | `invoice.actions.ts:188` |
| | Annuler une facture émise | ✓ | ✗ | — | `Permissions.cancelIssuedInvoice` | `invoice.actions.ts:191` |
| **Paiements** | Consulter, historique | ✓i | ✓i | — | — | Session et tenant |
| | Encaisser (toute facture émise) | ✓ | ✓ | — | `Permissions.recordPayment` | `payment.actions.ts:54` |
| | Annuler (motif obligatoire) | ✓ | ✗ | — | `Permissions.cancelPayment` | `payment.actions.ts:157` |
| **Avoirs** | Consulter | ✓ | ✓ | — | — | `credit-note.actions.ts:28, 67` (personnel) |
| | Émettre | ✓ | ✓p (factures dont il est l'auteur) | — | Page Factures : `canModify`, **cohérent**. Page Avoirs : `canCreate` = personnel, **incohérent** | `Permissions.issueCreditNote` (`credit-note.actions.ts:125`) |
| | Supprimer | ✓ | ✗ | — | `credit-notes.tsx:72` | `credit-note.actions.ts:149` |
| | Rembourser | ✓ | ✗ | — | `credit-notes.tsx:72` | `credit-note.actions.ts:255` (direct ; `Permissions.refundCreditNote` n'est pas utilisée) |
| **Livre** | Consulter, résumé, justificatif | ✓i | ✓i | — | — | Session et tenant |
| | Créer une écriture | ✓ | ✓ | — | — | `ledger.actions.ts:98` (personnel) |
| | Supprimer une écriture | ✓ | ✓p | — | `ledger.tsx:127-130` | `ledger.actions.ts:136, 148` |
| **Tableau de bord** | Indicateurs | ✓ (complet) | ✓ (périmètre restreint) | — | `dashboard.tsx:23` | `MetricsRepository` (22 conditions). **Repli sur le premier administrateur** si l'utilisateur est introuvable et que le cookie dit « admin » (`dashboard.actions.ts:33-37`) |
| **Paramètres** | Consulter (**y compris `smtpPass`**) | ✓ | ✓ | — | Page visible ; lecture seule pour l'opérateur (`settings.tsx:30, 144`) | `settings.actions.ts:16` (personnel), `SELECT *` |
| | Modifier | ✓ | ✗ | — | `settings.tsx:54` | `settings.actions.ts:34` |
| | Tester ou enregistrer le SMTP | ✓ | ✗ | — | Fenêtre de partage | `share.actions.ts:84` |
| | Préférence Cloud du poste | ✓ | ✗ | — | `CloudSyncSettingsCard` (`isAdmin`) | `cloud-preference.actions.ts:25` |
| **Listes personnalisables** | Consulter | ✓i | ✓i | — | — | Session et tenant |
| | Ajouter, retirer | ✓i | ✓i | — | — | **Aucun contrôle de rôle** (`custom-options.actions.ts:72, 138`, API-01) |
| **Journal d'audit** | Consulter, paginer | ✓ | ✗ | — | Menu ; `ADMIN_ONLY_PAGES` | `audit.actions.ts:11, 49` |
| | Exporter | ✓ | ✗ (même source) | — | `DataExportModal` | Mêmes actions (NV) |
| **Partage** | Journaliser, envoyer un e-mail | ✓i | ✓i | — | Fenêtre de partage | Session ; SMTP du **serveur** (`getServerEnv`) |
| **Copilot** | Questions, suggestions | ✓i | ✓i | — | Panneau | **Aucune session exigée** : repli sur le premier utilisateur actif, ou sur `system-copilot` en `admin` (F6) |
| **Synchronisation** | Lancer | ✓i | ✓i | — | `cloud-sync-runner` | Session et jeton Supabase (`sync.actions.ts:80-81`) |
| **Installation** | `setupApp` | Sans session | Sans session | — | Page `/setup` | `SetupService.isInitialized()` (refus si déjà installé) |
| | `enrollExistingTenant` | Sans session | Sans session | — | Assistant | Identifiants Cloud vérifiés par Supabase ; rôle lu dans le profil Cloud. **Aucune garde « déjà installé » trouvée** (NV) |
| **Sauvegardes** | Quotidienne, avant migration | Automatique | Automatique | — | — | Aucune action utilisateur ; restauration absente (OPS-02) |
| **Licences** | Consulter, modifier | — | — | ✓ | Hub | `requireSuperadmin` (Hub) |

## 2. Cloud (Supabase), accès direct par l'API avec un jeton utilisateur

| Opération | Admin du tenant | User du tenant | Superadmin | Contrôle |
|---|:-:|:-:|:-:|---|
| Lire et écrire les tables métier de son tenant | ✓ | **✓ (sans distinction)** | ✓ (tous les tenants) | RLS `tenant_id = current_tenant_id() OR is_superadmin()` (`20261013_desktop_sync.sql:293-294`) |
| Rattacher un membre (`attach_member`) | ✓ | ✗ | ✓ | Fonction SQL (`20261013_attach_member.sql:23-28`) |
| Données de plateforme (tenants, licences, télémétrie, annonces) | Lecture de son tenant | Lecture de son tenant | ✓ | `is_superadmin()` |

**Conséquence.** Les restrictions de l'opérateur (annuler, supprimer, rembourser…) **n'existent que dans les actions du Desktop**. Un opérateur muni d'un jeton Supabase valide (Cloud activé) pourrait, par l'API REST, faire ce que le Desktop lui interdit sur les données de son tenant. **NV** : rien n'a été exécuté, et la synchronisation pourrait ensuite ramener ces écritures sur le poste.

## 3. Hub (plateforme)

| Opération | Superadmin | Autres |
|---|:-:|:-:|
| Tenants : créer, suspendre, accès d'urgence (*break-glass*) | ✓ | ✗ |
| Licences, annonces, options, alertes, télémétrie, audit de sécurité | ✓ | ✗ |

Toutes ces opérations passent par `requireSuperadmin()`. Les droits du Hub sont **isolés** de ceux du Desktop : aucun rôle Desktop n'y donne accès, et le super-administrateur est refusé sur le Desktop.
