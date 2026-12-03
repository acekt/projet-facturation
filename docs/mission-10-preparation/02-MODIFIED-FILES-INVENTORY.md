# 02 — Inventaire exhaustif des fichiers modifiés et non suivis

> **Préparation documentaire, en lecture seule.** Inventaire généré à partir de l'empreinte initiale du 01/12/2026 à 00:35 (346 entrées). Les chemins `apps/desktop/…` sont abrégés sans ce préfixe ; les autres sont donnés depuis la racine.

## 1. Synthèse

| Mesure | Valeur |
|---|---:|
| Fichiers suivis modifiés | 172 |
| Fichiers suivis supprimés localement | 0 |
| Fichiers non suivis | 174 |
| Fichiers identiques à HEAD (hors inventaire) | tous les autres fichiers suivis |
| Fichiers présents uniquement dans un autre worktree | 12 (branche F3, voir [06](06-WORKTREE-AND-BRANCH-ANALYSIS.md)) |
| **Total** | **346** |

### Par origine (détail et preuves dans [03](03-CHANGE-PROVENANCE.md))

| Origine | Fichiers |
|---|---:|
| TRAVAIL DE MISSION (Claude Code) | 151 |
| MIXTE : préexistant + Claude Code | 57 |
| PRÉEXISTANT, auteur non déterminé | 137 |
| GÉNÉRÉ (next dev) | 1 |

### Par catégorie

Une seule catégorie principale par fichier (règle sur le chemin) ; `SECURITY`, `SYNC` et `COPILOT` l'emportent sur `SOURCE` et `UI`.

| Catégorie | Fichiers |
|---|---:|
| UI | 94 |
| TEST | 85 |
| SOURCE | 61 |
| DOCUMENTATION | 44 |
| ADR | 27 |
| SECURITY | 11 |
| SYNC | 7 |
| MIGRATION | 6 |
| CONFIGURATION | 5 |
| COPILOT | 2 |
| BUILD | 2 |
| GENERATED | 1 |
| DATA | 1 |
| SECRET, DATA réelle (bases, `.env.local`) | 0 dans l'inventaire : les 155 fichiers sensibles sont ignorés (voir [01](01-INITIAL-STATE.md) §5) |
| CI-CD | 0 : `.github/workflows/release.yml` n'est pas modifié |

## 2. Légende des colonnes

- **Groupe** : `S:` = état du 17/11 intégré dans la série S ; `C:` = contenu actuel intégré dans la série C. Voir [04](04-INTEGRATION-GROUPS.md) et [08](08-PROPOSED-COMMIT-PLAN.md).
- **Missions** : missions de Claude Code qui ont écrit dans le fichier, d'après les journaux de session (Write/Edit) et les commandes PowerShell ou Node vérifiées. Vide pour les fichiers préexistants.
- **Dépendances** : fichiers **non suivis** de l'inventaire que le contenu actuel importe. Les dépendances vers des fichiers suivis ne sont pas listées : elles seront contrôlées par le typecheck de chaque groupe.
- **Décision** : `Intégrer`, ou renvoi à une décision de [10](10-USER-DECISIONS.md).

## 3. Fichiers suivis modifiés (172)

| Chemin | Catégorie | Taille | Modifié le | Origine | Confiance | Missions | Groupe | Dépendances | Risque | Décision |
|---|---|---:|---|---|---|---|---|---|---|---|
| `.env.example` | CONFIGURATION | 1.7 Ko | 2026-11-16 23:04 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Faible | Intégrer |
| `app/actions/audit.actions.ts` | SOURCE | 4.9 Ko | 2026-11-10 16:59 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen : logique métier | Intégrer |
| `app/actions/auth.actions.ts` | SECURITY | 22.6 Ko | 2026-11-24 02:07 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L1 | S:V01 + C:V11 | lib/api/session-activity.ts | Élevé : sécurité | Intégrer |
| `app/actions/client.actions.ts` | SOURCE | 9.4 Ko | 2026-11-24 01:14 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (23/11, ADR-0092) | S:V01 + C:V12 |  | Moyen : logique métier | Intégrer |
| `app/actions/credit-note.actions.ts` | SOURCE | 16.8 Ko | 2026-11-24 15:13 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (23/11, ADR-0092), M09 L1 | S:V01 + C:V12 | lib/permissions.ts | Moyen : logique métier | Intégrer |
| `app/actions/dashboard.actions.ts` | SOURCE | 25.3 Ko | 2026-11-13 23:12 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen : logique métier | Intégrer |
| `app/actions/invoice.actions.ts` | SOURCE | 11.4 Ko | 2026-11-24 15:13 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11) | S:V01 + C:V12 | lib/permissions.ts | Moyen : logique métier | Intégrer |
| `app/actions/ledger.actions.ts` | SOURCE | 7.1 Ko | 2026-11-20 01:35 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11) | S:V01 + C:V12 |  | Moyen : logique métier | Intégrer |
| `app/actions/payment.actions.ts` | SOURCE | 13.5 Ko | 2026-11-24 15:13 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11), M09 L4 | S:V01 + C:V12 | lib/permissions.ts | Moyen : logique métier | Intégrer |
| `app/actions/quote.actions.ts` | SOURCE | 22.8 Ko | 2026-11-24 15:14 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L2, M09 L5 | S:V01 + C:V12 |  | Moyen : logique métier | Intégrer |
| `app/actions/service.actions.ts` | SOURCE | 9.9 Ko | 2026-11-20 01:08 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11) | S:V01 + C:V12 |  | Moyen : logique métier | Intégrer |
| `app/actions/setup.actions.ts` | SOURCE | 5.8 Ko | 2026-11-23 20:29 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (23/11, ADR-0092) | S:V01 + C:V10 | lib/cloud/cloudSyncPreference.ts | Moyen : logique métier | Intégrer |
| `app/actions/share.actions.ts` | SOURCE | 7.7 Ko | 2026-11-16 15:30 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 | lib/env.ts | Moyen : logique métier | Intégrer |
| `app/actions/stock.actions.ts` | SOURCE | 3.3 Ko | 2026-11-20 01:36 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V12 |  | Moyen : logique métier | Intégrer |
| `app/actions/sync.actions.ts` | SYNC | 3.2 Ko | 2026-11-23 20:29 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (23/11, ADR-0092) | S:V01 + C:V10 | lib/cloud/cloudSyncPreference.ts | Élevé : synchronisation | Intégrer |
| `app/actions/user.actions.ts` | SOURCE | 11.4 Ko | 2026-11-10 16:59 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen : logique métier | Intégrer |
| `app/globals.css` | UI | 6.6 Ko | 2026-11-13 17:22 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `app/login/login-client.tsx` | SECURITY | 24.0 Ko | 2026-11-24 02:08 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | ADR-0088, M08 (23/11, ADR-0092), M09 L1 | S:V03 + C:V11 |  | Élevé : sécurité | Intégrer |
| `app/login/page.tsx` | SECURITY | 0.8 Ko | 2026-11-20 07:34 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V09 |  | Élevé : sécurité | Intégrer |
| `app/setup/components/SetupLeftPanel.tsx` | UI | 14.8 Ko | 2026-11-16 21:44 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `app/setup/components/StepAdmin.tsx` | UI | 9.6 Ko | 2026-11-13 16:09 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `app/setup/components/StepBank.tsx` | UI | 5.8 Ko | 2026-11-16 21:44 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 | lib/constants/company.ts | Moyen | Intégrer |
| `app/setup/components/StepBilling.tsx` | UI | 9.3 Ko | 2026-11-16 21:44 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 | lib/constants/company.ts | Moyen | Intégrer |
| `app/setup/components/StepCompany.tsx` | UI | 2.6 Ko | 2026-11-13 14:10 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `app/setup/components/StepIdentity.tsx` | UI | 12.2 Ko | 2026-11-16 21:44 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 | lib/constants/company.ts | Moyen | Intégrer |
| `app/setup/components/StepSecurity.tsx` | SECURITY | 3.0 Ko | 2026-11-13 14:20 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 | lib/constants/company.ts | Faible | Intégrer |
| `app/setup/hooks/useSetupWizard.ts` | UI | 14.5 Ko | 2026-11-16 21:44 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 | lib/constants/company.ts | Moyen | Intégrer |
| `app/setup/page.tsx` | UI | 0.5 Ko | 2026-11-20 07:34 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V09 |  | Moyen | Intégrer |
| `app/setup/setup-client.tsx` | UI | 9.6 Ko | 2026-11-16 21:44 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/auth/force-password-change-dialog.tsx` | SECURITY | 13.0 Ko | 2026-11-17 22:42 | TRAVAIL DE MISSION (Claude Code) | Confirmée | ADR-0088 | C:V11 |  | Élevé : sécurité | Intégrer |
| `components/cloud-sync-runner.tsx` | SYNC | 5.2 Ko | 2026-11-23 20:30 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (23/11, ADR-0092), M06 | S:V03 + C:V10 |  | Élevé : synchronisation | Intégrer |
| `components/dashboard/DashboardRevenueChart.tsx` | UI | 23.6 Ko | 2026-11-14 06:30 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 | lib/hooks/useAnimatedNumber.ts | Moyen | Intégrer |
| `components/dashboard/admin.tsx` | UI | 40.9 Ko | 2026-11-14 00:55 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 | lib/hooks/useAnimatedNumber.ts | Moyen | Décision D-04 (donnée personnelle) |
| `components/dashboard/user.tsx` | UI | 17.9 Ko | 2026-11-13 23:12 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/data-sync.tsx` | SYNC | 7.6 Ko | 2026-11-11 11:03 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Faible | Intégrer |
| `components/document-a4.tsx` | UI | 14.7 Ko | 2026-11-14 06:31 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/editor/DocumentCommercialHeader.tsx` | UI | 14.5 Ko | 2026-11-12 12:35 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/editor/EditorItemsTable.tsx` | UI | 18.5 Ko | 2026-11-24 03:05 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L4 | S:V03 + C:V12 | lib/permissions.ts | Moyen | Intégrer |
| `components/editor/FiscalSummaryCard.tsx` | UI | 7.7 Ko | 2026-11-10 16:17 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/editor/QuoteEditorHeader.tsx` | UI | 1.7 Ko | 2026-11-10 16:17 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/editor/QuoteInfoCard.tsx` | UI | 2.1 Ko | 2026-11-12 12:35 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/error-boundary.tsx` | UI | 6.2 Ko | 2026-11-14 07:07 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/features/common/CreationSuccessModal.tsx` | UI | 0.2 Ko | 2026-11-13 16:08 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 | components/features/common/DocumentSuccessModal.tsx | Moyen | Intégrer |
| `components/features/common/EditableSelect.tsx` | UI | 11.6 Ko | 2026-11-12 12:14 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/features/common/PageHeader.tsx` | UI | 1.1 Ko | 2026-11-13 03:14 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/features/common/SortSelect.tsx` | UI | 3.9 Ko | 2026-11-13 11:51 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/features/credit-notes/CreateCreditNoteModal.tsx` | UI | 17.0 Ko | 2026-11-24 02:12 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L1 | S:V03 + C:V12 | components/features/common/DocumentSuccessModal.tsx | Moyen | Intégrer |
| `components/features/credit-notes/CreditNoteDetailsDialog.tsx` | UI | 14.6 Ko | 2026-11-13 03:14 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/features/credit-notes/CreditNoteViews.tsx` | UI | 24.1 Ko | 2026-11-24 14:06 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L2 | S:V03 + C:V12 |  | Moyen | Intégrer |
| `components/features/document-a4/A4FiscalSummary.tsx` | UI | 12.3 Ko | 2026-11-14 00:42 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/features/document-a4/A4Footer.tsx` | UI | 0.9 Ko | 2026-11-14 06:32 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/features/document-a4/A4Header.tsx` | UI | 4.8 Ko | 2026-11-14 00:42 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 | lib/constants/company-logo.ts | Moyen | Intégrer |
| `components/features/export/DataExportModal.tsx` | UI | 49.3 Ko | 2026-11-14 00:42 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/features/invoices/InvoiceFilters.tsx` | UI | 2.0 Ko | 2026-11-12 13:34 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/features/quotes/QuoteFilters.tsx` | UI | 1.9 Ko | 2026-11-12 13:34 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/features/settings/BankSettingsTab.tsx` | UI | 6.9 Ko | 2026-11-16 21:44 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 | lib/constants/company.ts | Moyen | Intégrer |
| `components/features/settings/BillingSettingsTab.tsx` | UI | 12.8 Ko | 2026-11-16 21:44 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 | lib/constants/company.ts | Moyen | Intégrer |
| `components/features/settings/CompanySettingsTab.tsx` | UI | 16.7 Ko | 2026-11-16 21:45 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 | lib/constants/company.ts | Moyen | Intégrer |
| `components/features/settings/SecuritySettingsTab.tsx` | SECURITY | 5.6 Ko | 2026-11-16 21:45 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 | lib/constants/company.ts | Faible | Intégrer |
| `components/features/settings/UpdateManager.tsx` | UI | 10.5 Ko | 2026-11-16 18:04 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/features/share/ShareDocumentModal.tsx` | UI | 33.1 Ko | 2026-11-12 12:35 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/fullscreen-document-viewer.tsx` | UI | 14.1 Ko | 2026-11-14 06:32 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/layout/command-menu.tsx` | UI | 12.2 Ko | 2026-11-12 12:35 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/layout/navigation.tsx` | UI | 15.6 Ko | 2026-11-24 02:10 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | ADR-0088 | S:V03 + C:V11 |  | Moyen | Intégrer |
| `components/layout/topbar.tsx` | UI | 23.9 Ko | 2026-11-17 22:42 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | ADR-0088 | S:V03 + C:V11 | components/pages/notifications.tsx | Moyen | Intégrer |
| `components/pages/audit-logs.tsx` | UI | 14.1 Ko | 2026-11-13 13:00 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/pages/clients.tsx` | UI | 23.1 Ko | 2026-11-23 19:22 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (23/11, ADR-0092) | S:V03 + C:V12 | hooks/use-reveal-created.ts | Moyen | Intégrer |
| `components/pages/clients/ClientDetailsDialog.tsx` | UI | 14.1 Ko | 2026-11-14 00:42 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/pages/clients/ClientFormDialog.tsx` | UI | 6.6 Ko | 2026-11-12 12:35 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/pages/clients/ClientViews.tsx` | UI | 19.7 Ko | 2026-11-23 19:49 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08-024 | S:V03 + C:V12 |  | Moyen | Intégrer |
| `components/pages/credit-notes.tsx` | UI | 14.9 Ko | 2026-11-24 02:11 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L1 | S:V03 + C:V12 |  | Moyen | Intégrer |
| `components/pages/invoice-editor.tsx` | UI | 31.4 Ko | 2026-11-24 09:15 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L3 | S:V03 + C:V12 | app/actions/ai-copilot.actions.ts | Moyen | Intégrer |
| `components/pages/invoices.tsx` | UI | 21.2 Ko | 2026-11-24 09:49 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L4 | S:V03 + C:V12 | lib/permissions.ts | Moyen | Intégrer |
| `components/pages/invoices/InvoiceCancelDialog.tsx` | UI | 3.3 Ko | 2026-11-24 14:04 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L2 | C:V12 |  | Moyen | Intégrer |
| `components/pages/invoices/InvoiceDetailsDialog.tsx` | UI | 20.5 Ko | 2026-11-24 03:04 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L4 | S:V03 + C:V12 | lib/permissions.ts | Moyen | Intégrer |
| `components/pages/invoices/InvoiceFilterBar.tsx` | UI | 3.5 Ko | 2026-11-13 11:51 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/pages/invoices/InvoiceViews.tsx` | UI | 21.1 Ko | 2026-11-24 03:05 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L4 | S:V03 + C:V12 | lib/permissions.ts | Moyen | Intégrer |
| `components/pages/invoices/PaymentDialog.tsx` | UI | 10.3 Ko | 2026-11-14 00:42 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/pages/ledger.tsx` | UI | 35.9 Ko | 2026-11-20 01:35 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11) | S:V03 + C:V12 |  | Moyen | Intégrer |
| `components/pages/ledger/LedgerEntryDetailsDialog.tsx` | UI | 11.1 Ko | 2026-11-20 01:35 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11) | S:V03 + C:V12 |  | Moyen | Intégrer |
| `components/pages/ledger/LedgerEntryDialog.tsx` | UI | 17.9 Ko | 2026-11-14 00:42 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/pages/ledger/LedgerKPIs.tsx` | UI | 5.6 Ko | 2026-11-13 03:14 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/pages/protected-app-shell.tsx` | UI | 14.9 Ko | 2026-11-24 15:15 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | ADR-0088, M09 L5 | S:V03 + C:V11 | components/ai/FacturierCopilotDrawer.tsx, components/auth/session-idle-guard.tsx, components/pages/notifications.tsx | Moyen | Intégrer |
| `components/pages/quote-editor.tsx` | UI | 28.7 Ko | 2026-11-24 15:15 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L5 | S:V03 + C:V12 | app/actions/ai-copilot.actions.ts | Moyen | Intégrer |
| `components/pages/quotes.tsx` | UI | 19.5 Ko | 2026-11-24 14:04 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L2 | S:V03 + C:V12 |  | Moyen | Intégrer |
| `components/pages/quotes/QuoteDetailsDialog.tsx` | UI | 12.8 Ko | 2026-11-13 03:14 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/pages/quotes/QuoteViews.tsx` | UI | 19.2 Ko | 2026-11-24 14:04 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L2 | S:V03 + C:V12 | lib/utils/quote-validity.ts | Moyen | Intégrer |
| `components/pages/services.tsx` | UI | 26.3 Ko | 2026-11-23 19:23 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (23/11, ADR-0092) | S:V03 + C:V12 | hooks/use-reveal-created.ts | Moyen | Intégrer |
| `components/pages/services/ServiceDetailsDialog.tsx` | UI | 4.2 Ko | 2026-11-13 16:08 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/pages/services/ServiceFormDialog.tsx` | UI | 10.1 Ko | 2026-11-12 12:35 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/pages/services/ServiceViews.tsx` | UI | 15.1 Ko | 2026-11-23 19:49 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08-024 | S:V03 + C:V12 |  | Moyen | Intégrer |
| `components/pages/settings.tsx` | UI | 9.6 Ko | 2026-11-23 20:30 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (23/11, ADR-0092) | S:V03 + C:V10 | components/features/settings/CloudSyncSettingsCard.tsx | Moyen | Intégrer |
| `components/pages/stock.tsx` | UI | 20.0 Ko | 2026-11-20 01:36 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11) | S:V03 + C:V12 |  | Moyen | Intégrer |
| `components/pages/stock/StockHistoryDialog.tsx` | UI | 14.8 Ko | 2026-11-20 06:55 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11) | S:V03 + C:V12 |  | Moyen | Intégrer |
| `components/pages/stock/StockMovementDialog.tsx` | UI | 4.6 Ko | 2026-11-12 12:35 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/pages/user-editor.tsx` | UI | 19.0 Ko | 2026-11-12 12:35 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/pages/users.tsx` | UI | 20.2 Ko | 2026-11-13 13:00 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/pages/users/UserTableRow.tsx` | UI | 6.8 Ko | 2026-11-13 13:00 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/providers.tsx` | UI | 5.1 Ko | 2026-11-14 07:21 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `lib/api/auth.ts` | SECURITY | 4.3 Ko | 2026-11-24 02:07 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L1 | C:V11 | lib/api/session-activity.ts | Élevé : sécurité | Intégrer |
| `lib/api/numbering.ts` | SOURCE | 4.3 Ko | 2026-11-24 03:38 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L3 | C:V12 |  | Moyen : logique métier | Intégrer |
| `lib/auth/supabaseSession.ts` | SYNC | 7.1 Ko | 2026-11-23 20:30 | TRAVAIL DE MISSION (Claude Code) | Confirmée | ADR-0088, M08 (23/11, ADR-0092) | C:V10 | app/actions/cloud-preference.actions.ts | Élevé : synchronisation | Intégrer |
| `lib/backup.ts` | SOURCE | 7.2 Ko | 2026-11-18 02:55 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M06 | S:V01 + C:V08 |  | Moyen | Intégrer |
| `lib/command-navigation.ts` | SOURCE | 2.2 Ko | 2026-11-10 17:25 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `lib/constants.ts` | SOURCE | 1.1 Ko | 2026-11-24 14:05 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L2 | C:V12 |  | Moyen | Intégrer |
| `lib/db.ts` | SOURCE | 8.3 Ko | 2026-11-24 02:07 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L1 | S:V01 + C:V11 | lib/api/session-activity.ts | Moyen | Intégrer |
| `lib/db/migrateLegacy.ts` | SOURCE | 13.1 Ko | 2026-11-14 06:32 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `lib/db/migrations/0010_high_load_indexes.ts` | MIGRATION | 1.3 Ko | 2026-11-10 15:56 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Élevé : schéma (user_version) | Décision D-06 (migration publiée modifiée) |
| `lib/db/migrations/index.ts` | MIGRATION | 5.1 Ko | 2026-11-24 14:03 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11), M06 | S:V01 + C:V07 | lib/db/migrations/0011_smtp_from_email.ts, lib/db/migrations/0012_sync_conflicts.ts, lib/db/migrations/0013_settings_tenant_id.ts, lib/db/migrations/0014_normalize_document_statuses.ts | Élevé : schéma (user_version) | Intégrer |
| `lib/electron-print.ts` | SOURCE | 11.4 Ko | 2026-11-14 06:32 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 | lib/constants/company-logo.ts | Moyen | Intégrer |
| `lib/repositories/InvoiceRepository.ts` | SOURCE | 5.2 Ko | 2026-11-24 15:13 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11), M09 L4, M06 | S:V01 + C:V12 |  | Moyen : logique métier | Intégrer |
| `lib/repositories/LedgerRepository.ts` | SOURCE | 9.2 Ko | 2026-11-20 01:37 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11) | S:V01 + C:V12 |  | Moyen : logique métier | Intégrer |
| `lib/repositories/MetricsRepository.ts` | SOURCE | 35.6 Ko | 2026-11-24 09:49 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L2 | S:V01 + C:V12 |  | Moyen : logique métier | Intégrer |
| `lib/repositories/QuoteRepository.ts` | SOURCE | 4.2 Ko | 2026-11-24 15:13 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L5 | S:V01 + C:V12 | lib/utils/quote-validity.ts | Moyen : logique métier | Intégrer |
| `lib/repositories/SettingsRepository.ts` | SOURCE | 4.5 Ko | 2026-11-13 01:07 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen : logique métier | Intégrer |
| `lib/repositories/StockRepository.ts` | SOURCE | 5.3 Ko | 2026-11-20 01:36 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11) | S:V01 + C:V12 |  | Moyen : logique métier | Intégrer |
| `lib/services/CreditNoteService.ts` | SOURCE | 13.7 Ko | 2026-11-24 02:09 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11), M09 L1 | S:V01 + C:V12 |  | Moyen : logique métier | Intégrer |
| `lib/services/InvoiceService.ts` | SOURCE | 19.3 Ko | 2026-11-24 09:50 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11), M09 L3 | S:V01 + C:V12 | lib/utils/quote-validity.ts | Moyen : logique métier | Intégrer |
| `lib/services/QuoteService.ts` | SOURCE | 12.5 Ko | 2026-11-24 15:14 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L2, M09 L3, M09 L5 | S:V01 + C:V12 | lib/utils/quote-validity.ts | Moyen : logique métier | Intégrer |
| `lib/services/SetupService.ts` | SOURCE | 3.1 Ko | 2026-11-13 14:10 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen : logique métier | Intégrer |
| `lib/services/ShareService.ts` | SOURCE | 13.1 Ko | 2026-11-13 01:28 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen : logique métier | Intégrer |
| `lib/services/SmtpMailer.ts` | SOURCE | 10.1 Ko | 2026-11-13 01:09 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `lib/store.ts` | SOURCE | 1.8 Ko | 2026-11-24 15:15 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L5 | S:V01 + C:V12 |  | Moyen : logique métier | Intégrer |
| `lib/store/slices/clientsSlice.ts` | SOURCE | 1.1 Ko | 2026-11-23 19:22 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (23/11, ADR-0092) | C:V12 | lib/store/insertByName.ts | Moyen : logique métier | Intégrer |
| `lib/store/slices/invoicesSlice.ts` | SOURCE | 4.8 Ko | 2026-11-23 19:22 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (23/11, ADR-0092) | C:V12 | lib/store/insertByName.ts | Moyen : logique métier | Intégrer |
| `lib/store/slices/operationsCacheSlice.ts` | SOURCE | 3.9 Ko | 2026-11-11 01:17 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen : logique métier | Intégrer |
| `lib/store/slices/settingsSlice.ts` | SOURCE | 3.7 Ko | 2026-11-24 15:15 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L5 | S:V01 + C:V12 |  | Moyen : logique métier | Intégrer |
| `lib/store/types.ts` | SOURCE | 3.7 Ko | 2026-11-13 01:08 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen : logique métier | Intégrer |
| `lib/sync/CloudSyncService.ts` | SYNC | 39.8 Ko | 2026-11-23 20:29 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (23/11, ADR-0092), M06 | S:V01 + C:V10 | lib/db/migrations/0012_sync_conflicts.ts | Élevé : synchronisation | Intégrer |
| `lib/types/api.ts` | SOURCE | 13.5 Ko | 2026-11-24 15:15 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `lib/utils.ts` | SOURCE | 3.3 Ko | 2026-11-14 00:42 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `lib/utils/action-error.ts` | SOURCE | 2.4 Ko | 2026-11-24 03:03 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L4 | C:V11 |  | Moyen | Intégrer |
| `lib/utils/auditFormatter.ts` | SOURCE | 11.3 Ko | 2026-11-10 16:59 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `lib/utils/counters.ts` | SOURCE | 5.8 Ko | 2026-11-24 02:10 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L1 | S:V01 + C:V12 |  | Moyen : logique métier | Intégrer |
| `lib/validations.ts` | SOURCE | 26.3 Ko | 2026-11-24 15:14 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11) | S:V01 + C:V12 |  | Moyen : logique métier | Intégrer |
| `main.js` | SOURCE | 8.1 Ko | 2026-11-23 20:28 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (23/11, ADR-0092), M08 (corrections 20/11), M06 | C:V09 |  | Élevé : démarrage et paquet | Intégrer |
| `main/backup.js` | SOURCE | 1.3 Ko | 2026-11-18 01:11 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V09 |  | Élevé : démarrage et paquet | Intégrer |
| `main/ipc.js` | SOURCE | 19.7 Ko | 2026-11-13 01:28 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Élevé : démarrage et paquet | Intégrer |
| `main/server.js` | BUILD | 13.1 Ko | 2026-11-20 07:00 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11), M06 | C:V09 |  | Élevé : démarrage et paquet | Intégrer |
| `main/window.js` | BUILD | 14.1 Ko | 2026-11-23 20:28 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (23/11, ADR-0092) | C:V09 |  | Élevé : démarrage et paquet | Intégrer |
| `next.config.mjs` | CONFIGURATION | 4.3 Ko | 2026-11-20 06:56 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11) | S:V01 + C:V09 |  | Élevé : démarrage et paquet | Intégrer |
| `package.json` | CONFIGURATION | 6.8 Ko | 2026-11-20 06:00 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11) | S:V01 + C:V09 |  | Élevé : démarrage et paquet | Intégrer |
| `tests/integration/quote-editor-mount.test.tsx` | TEST | 4.7 Ko | 2026-11-12 12:35 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 |  | Faible : test | Intégrer |
| `tests/unit/CreditNoteService.test.ts` | TEST | 7.2 Ko | 2026-11-24 02:17 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L1 | C:V12 |  | Faible : test | Intégrer |
| `tests/unit/audit-remediation-lots-1-4.test.ts` | TEST | 16.2 Ko | 2026-11-13 03:14 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 |  | Faible : test | Intégrer |
| `tests/unit/components/page-headers-audit-export-service-picker.test.tsx` | TEST | 4.7 Ko | 2026-11-12 12:05 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 |  | Faible : test | Intégrer |
| `tests/unit/components/pages/clients.test.tsx` | TEST | 8.6 Ko | 2026-11-12 13:51 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 |  | Faible : test | Intégrer |
| `tests/unit/components/pages/invoices.test.tsx` | TEST | 7.0 Ko | 2026-11-12 13:36 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 |  | Faible : test | Intégrer |
| `tests/unit/components/pages/services.test.tsx` | TEST | 10.4 Ko | 2026-11-13 12:50 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 |  | Faible : test | Intégrer |
| `tests/unit/continuous-audit-ui-rbac-security.test.ts` | TEST | 2.9 Ko | 2026-11-24 03:11 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L4 | C:V12 |  | Faible : test | Intégrer |
| `tests/unit/dashboard-executive-360.test.ts` | TEST | 17.6 Ko | 2026-11-14 00:52 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 | lib/hooks/useAnimatedNumber.ts | Faible : test | Intégrer |
| `tests/unit/desktop-phase1-correctif.test.ts` | TEST | 3.9 Ko | 2026-11-13 03:14 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 |  | Faible : test | Intégrer |
| `tests/unit/module3-correctif.test.ts` | TEST | 9.8 Ko | 2026-11-24 14:15 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L2 | C:V12 |  | Faible : test | Intégrer |
| `tests/unit/module3-curative.test.ts` | TEST | 6.6 Ko | 2026-11-24 15:28 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L5 | C:V12 |  | Faible : test | Intégrer |
| `tests/unit/module3-preventif.test.ts` | TEST | 9.0 Ko | 2026-11-24 15:28 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L5 | C:V12 |  | Faible : test | Intégrer |
| `tests/unit/settings-layout-and-company-tab.test.tsx` | TEST | 4.3 Ko | 2026-11-16 18:04 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 |  | Faible : test | Intégrer |
| `tests/unit/share-document.test.ts` | TEST | 8.6 Ko | 2026-11-13 03:14 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 |  | Faible : test | Intégrer |
| `tsconfig.json` | CONFIGURATION | 1.2 Ko | 2026-11-10 16:07 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Faible | Intégrer |
| `package.json` | CONFIGURATION | 1.2 Ko | 2026-11-10 15:42 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Élevé : démarrage et paquet | Intégrer |
| `packages/database/src/types/index.ts` | SOURCE | 9.8 Ko | 2026-11-24 14:06 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L2 | S:V01 + C:V07 |  | Moyen | Intégrer |
| `packages/ui/src/components/data-table.tsx` | UI | 5.3 Ko | 2026-11-13 13:00 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `packages/ui/src/components/date-picker.tsx` | UI | 2.5 Ko | 2026-11-14 00:42 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `packages/ui/src/components/dialog.tsx` | UI | 4.5 Ko | 2026-11-12 12:14 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `packages/ui/src/components/empty-state.tsx` | UI | 1.1 Ko | 2026-11-14 07:21 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `packages/ui/src/components/kpi-card.tsx` | UI | 5.8 Ko | 2026-11-13 03:14 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `packages/ui/src/components/pagination-custom.tsx` | UI | 2.2 Ko | 2026-11-13 11:51 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `packages/ui/src/components/search-bar.tsx` | UI | 1.6 Ko | 2026-11-13 11:51 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `packages/ui/src/components/select.tsx` | UI | 8.1 Ko | 2026-11-12 11:51 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `packages/ui/src/components/sonner.tsx` | UI | 0.6 Ko | 2026-11-14 07:21 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `packages/ui/src/components/table.tsx` | UI | 2.9 Ko | 2026-11-13 13:00 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `packages/ui/src/lib/utils.ts` | UI | 3.3 Ko | 2026-11-14 00:42 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `packages/ui/src/styles/theme.css` | UI | 8.9 Ko | 2026-11-13 03:14 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |

## 4. Fichiers non suivis (174)

| Chemin | Catégorie | Taille | Modifié le | Origine | Confiance | Missions | Groupe | Dépendances | Risque | Décision |
|---|---|---:|---|---|---|---|---|---|---|---|
| `CURRENT_STATE.md` | DOCUMENTATION | 18.7 Ko | 2026-11-18 20:49 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Passation 18/11 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `LAST_SESSION.md` | DOCUMENTATION | 15.1 Ko | 2026-11-18 20:49 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Passation 18/11 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `PROJECT_BRIEF.md` | DOCUMENTATION | 18.3 Ko | 2026-11-18 20:37 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Passation 18/11 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `AGENTS.md` | GENERATED | 0.7 Ko | 2026-11-18 22:49 | GÉNÉRÉ (next dev) | Probable |  | C:V17 |  | Faible : documentation | Décision D-09 |
| `app/actions/ai-copilot.actions.ts` | COPILOT | 56.7 Ko | 2026-11-17 00:26 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V02 | lib/env.ts | Élevé : F6, données sortantes | Décision D-03 (F6) |
| `app/actions/cloud-preference.actions.ts` | SYNC | 1.8 Ko | 2026-11-23 20:29 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (23/11, ADR-0092) | C:V10 | lib/cloud/cloudSyncPreference.ts | Élevé : synchronisation | Intégrer |
| `components/ai/FacturierCopilotDrawer.tsx` | COPILOT | 27.0 Ko | 2026-11-16 23:18 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V02 | app/actions/ai-copilot.actions.ts | Élevé : F6, données sortantes | Décision D-03 (F6) |
| `components/auth/session-idle-guard.tsx` | SECURITY | 3.6 Ko | 2026-11-24 02:08 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L1 | C:V11 |  | Élevé : sécurité | Intégrer |
| `components/features/common/DocumentSuccessModal.tsx` | UI | 7.0 Ko | 2026-11-13 17:22 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V03 |  | Moyen | Intégrer |
| `components/features/settings/CloudSyncSettingsCard.tsx` | UI | 3.6 Ko | 2026-11-23 20:30 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (23/11, ADR-0092) | C:V10 | app/actions/cloud-preference.actions.ts | Moyen | Intégrer |
| `components/pages/notifications.tsx` | UI | 29.4 Ko | 2026-11-24 09:49 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M09 L1 | S:V03 + C:V12 |  | Moyen | Intégrer |
| `hooks/use-reveal-created.ts` | UI | 2.2 Ko | 2026-11-23 19:49 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (23/11, ADR-0092) | C:V12 |  | Moyen | Intégrer |
| `hooks/useAnimatedNumber.ts` | UI | 0.2 Ko | 2026-11-14 00:55 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 | lib/hooks/useAnimatedNumber.ts | Moyen | Intégrer |
| `instrumentation-node.ts` | SOURCE | 2.0 Ko | 2026-11-18 23:04 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V08 |  | Élevé : démarrage et paquet | Intégrer |
| `instrumentation.ts` | SOURCE | 1.2 Ko | 2026-11-18 23:04 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06, M08 (audit) | C:V08 | instrumentation-node.ts | Élevé : démarrage et paquet | Intégrer |
| `lib/api/session-activity.ts` | SECURITY | 3.1 Ko | 2026-11-24 02:07 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L1 | C:V11 |  | Élevé : sécurité | Intégrer |
| `lib/cloud/cloudSyncPreference.ts` | SYNC | 1.9 Ko | 2026-11-23 20:29 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (23/11, ADR-0092) | C:V10 |  | Élevé : synchronisation | Intégrer |
| `lib/constants/company-logo.ts` | SOURCE | 530.4 Ko | 2026-11-13 01:02 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `lib/constants/company.ts` | SOURCE | 2.5 Ko | 2026-11-16 21:45 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `lib/db/migrations/0011_smtp_from_email.ts` | MIGRATION | 0.4 Ko | 2026-11-13 01:28 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Élevé : schéma (user_version) | Intégrer |
| `lib/db/migrations/0012_sync_conflicts.ts` | MIGRATION | 1.5 Ko | 2026-11-18 01:03 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V07 |  | Élevé : schéma (user_version) | Intégrer |
| `lib/db/migrations/0013_settings_tenant_id.ts` | MIGRATION | 1.5 Ko | 2026-11-20 05:18 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V07 |  | Élevé : schéma (user_version) | Intégrer |
| `lib/db/migrations/0014_normalize_document_statuses.ts` | MIGRATION | 3.2 Ko | 2026-11-24 14:03 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L2 | C:V07 |  | Élevé : schéma (user_version) | Intégrer |
| `lib/env.ts` | SECURITY | 4.0 Ko | 2026-11-16 23:04 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Faible | Intégrer |
| `lib/hooks/useAnimatedNumber.ts` | UI | 2.7 Ko | 2026-11-14 06:32 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V01 |  | Moyen | Intégrer |
| `lib/permissions.ts` | SECURITY | 2.4 Ko | 2026-11-24 15:13 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L4 | C:V11 |  | Élevé : sécurité | Intégrer |
| `lib/store/insertByName.ts` | SOURCE | 0.7 Ko | 2026-11-23 19:22 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (23/11, ADR-0092) | C:V12 |  | Moyen : logique métier | Intégrer |
| `lib/utils/quote-validity.ts` | SOURCE | 1.4 Ko | 2026-11-24 09:48 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L2 | C:V12 |  | Moyen | Intégrer |
| `scripts/clean-db-anomalies.js` | SOURCE | 2.1 Ko | 2026-11-13 11:51 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V06 |  | Moyen : données | Décision D-05 |
| `scripts/deduplicate-database.js` | SOURCE | 7.8 Ko | 2026-11-13 00:52 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V06 |  | Moyen : données | Décision D-05 |
| `scripts/demo-seed/README.md` | DOCUMENTATION | 5.1 Ko | 2026-11-20 06:07 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V13 |  | Moyen : données | Décision D-04 |
| `scripts/demo-seed/assets/logo-global-maintenance.png` | DATA | 194.9 Ko | 2026-11-19 20:15 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V13 |  | Moyen : données | Décision D-04 |
| `scripts/demo-seed/global-maintenance.seed.ts` | SOURCE | 27.4 Ko | 2026-11-24 14:16 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V13 |  | Moyen : données | Décision D-04 |
| `scripts/demo-seed/setup.ts` | SOURCE | 3.1 Ko | 2026-11-20 06:07 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V13 |  | Moyen : données | Décision D-04 |
| `scripts/demo-seed/vitest.demo-seed.config.ts` | TEST | 2.2 Ko | 2026-11-20 01:55 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V13 |  | Moyen : données | Décision D-04 |
| `scripts/diagnose-invoices-without-lines.ts` | SOURCE | 3.4 Ko | 2026-11-18 00:56 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V08 |  | Moyen : données | Intégrer |
| `scripts/seed-history-4years.ts` | SOURCE | 110.1 Ko | 2026-11-11 10:57 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V06 |  | Moyen : données | Décision D-05 |
| `tests/audit-08/harness/fixtures.ts` | TEST | 6.4 Ko | 2026-11-19 08:15 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 | tests/audit-08/harness/setup.ts | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/harness/setup.ts` | TEST | 4.8 Ko | 2026-11-19 08:19 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 |  | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/lot-0/00-harness-smoke.audit.test.ts` | TEST | 5.5 Ko | 2026-11-18 22:05 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 | tests/audit-08/harness/fixtures.ts, tests/audit-08/harness/setup.ts | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/lot-0/01-app-launch-smoke.audit.spec.ts` | TEST | 1.8 Ko | 2026-11-18 22:06 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 |  | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/lot-1a/10-clients.audit.test.ts` | TEST | 11.3 Ko | 2026-11-19 08:20 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 | tests/audit-08/harness/fixtures.ts | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/lot-1a/20-services.audit.test.ts` | TEST | 7.7 Ko | 2026-11-19 08:16 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 | tests/audit-08/harness/fixtures.ts | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/lot-1a/30-options.audit.test.ts` | TEST | 3.9 Ko | 2026-11-19 08:16 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 | tests/audit-08/harness/fixtures.ts | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/lot-1a/40-stock.audit.test.ts` | TEST | 9.8 Ko | 2026-11-20 01:39 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit), M08 (corrections 20/11) | C:V14 | tests/audit-08/harness/fixtures.ts | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/lot-1a/50-perf-observations.audit.test.ts` | TEST | 6.2 Ko | 2026-11-19 08:20 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 | tests/audit-08/harness/fixtures.ts | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/lot-1a/60-ui-referentiels.audit.spec.ts` | TEST | 6.3 Ko | 2026-11-19 08:36 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 |  | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/lot-1b/10-devis.audit.test.ts` | TEST | 6.8 Ko | 2026-11-19 08:52 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 | tests/audit-08/harness/fixtures.ts, tests/audit-08/lot-1b/_helpers.ts | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/lot-1b/20-factures.audit.test.ts` | TEST | 8.6 Ko | 2026-11-24 14:16 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 | tests/audit-08/harness/fixtures.ts, tests/audit-08/lot-1b/_helpers.ts | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/lot-1b/30-paiements-avoirs.audit.test.ts` | TEST | 11.2 Ko | 2026-11-24 03:12 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit), M09 L1, M09 L4 | C:V14 | tests/audit-08/harness/fixtures.ts, tests/audit-08/lot-1b/_helpers.ts | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/lot-1b/50-perf-observations.audit.test.ts` | TEST | 3.7 Ko | 2026-11-19 08:56 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 | tests/audit-08/harness/fixtures.ts, tests/audit-08/lot-1b/_helpers.ts | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/lot-1b/60-ui-cycle.audit.spec.ts` | TEST | 5.7 Ko | 2026-11-19 09:03 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 |  | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/lot-1b/_helpers.ts` | TEST | 2.1 Ko | 2026-11-19 08:52 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 | tests/audit-08/harness/fixtures.ts | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/playwright.audit-08.config.ts` | TEST | 1.6 Ko | 2026-11-18 22:48 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 |  | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/tools/launch-app.mjs` | TEST | 4.9 Ko | 2026-11-18 22:49 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 |  | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/tools/net-guard.cjs` | TEST | 2.0 Ko | 2026-11-18 22:09 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 |  | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/tools/seed-app-db-1b.seed.ts` | TEST | 1.4 Ko | 2026-11-19 08:56 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 | tests/audit-08/harness/fixtures.ts, tests/audit-08/lot-1b/_helpers.ts | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/tools/seed-app-db.seed.ts` | TEST | 1.7 Ko | 2026-11-19 08:19 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 | tests/audit-08/harness/fixtures.ts | Faible : test | Décision D-11 (outillage) |
| `tests/audit-08/vitest.audit-08.config.ts` | TEST | 2.4 Ko | 2026-11-18 22:04 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V14 |  | Faible : test | Décision D-11 (outillage) |
| `tests/helpers/fake-supabase.ts` | TEST | 10.9 Ko | 2026-11-18 00:55 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V08 |  | Faible : test | Intégrer |
| `tests/performance/audit-05/backend.audit.perf.ts` | TEST | 20.0 Ko | 2026-11-17 23:51 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M05 | C:V14 | app/actions/ai-copilot.actions.ts, tests/performance/audit-05/seed.ts, tests/performance/audit-05/stats.ts | Faible : test | Décision D-11 (outillage) |
| `tests/performance/audit-05/fiscal.audit.perf.ts` | TEST | 5.9 Ko | 2026-11-17 23:39 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M05 | C:V14 | tests/performance/audit-05/stats.ts | Faible : test | Décision D-11 (outillage) |
| `tests/performance/audit-05/seed.ts` | TEST | 15.9 Ko | 2026-11-17 23:23 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M05 | C:V14 | tests/performance/audit-05/stats.ts | Faible : test | Décision D-11 (outillage) |
| `tests/performance/audit-05/stats.ts` | TEST | 3.5 Ko | 2026-11-17 23:18 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M05 | C:V14 |  | Faible : test | Décision D-11 (outillage) |
| `tests/performance/audit-05/vitest.audit-05-existing.config.ts` | TEST | 1.2 Ko | 2026-11-17 23:41 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M05 | C:V14 |  | Faible : test | Décision D-11 (outillage) |
| `tests/performance/audit-05/vitest.audit-05.config.ts` | TEST | 2.3 Ko | 2026-11-17 23:21 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M05 | C:V14 |  | Faible : test | Décision D-11 (outillage) |
| `tests/unit/ai-copilot.test.tsx` | TEST | 24.2 Ko | 2026-11-17 00:25 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V02 | app/actions/ai-copilot.actions.ts, components/ai/FacturierCopilotDrawer.tsx | Élevé : F6, données sortantes | Décision D-03 (F6) |
| `tests/unit/animated-number-and-dashboard-motion.test.ts` | TEST | 2.8 Ko | 2026-11-14 00:17 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 | lib/hooks/useAnimatedNumber.ts | Faible : test | Intégrer |
| `tests/unit/cloud-sync-preference.test.ts` | TEST | 4.3 Ko | 2026-11-23 20:33 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (23/11, ADR-0092) | C:V10 | app/actions/cloud-preference.actions.ts, lib/cloud/cloudSyncPreference.ts | Élevé : synchronisation | Intégrer |
| `tests/unit/cloud-sync.test.ts` | TEST | 10.1 Ko | 2026-11-23 20:32 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (23/11, ADR-0092) | S:V04 + C:V10 | lib/cloud/cloudSyncPreference.ts | Élevé : synchronisation | Intégrer |
| `tests/unit/components/invoice-cancel-payment.test.tsx` | TEST | 1.9 Ko | 2026-11-24 03:08 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L4 | C:V12 |  | Faible : test | Intégrer |
| `tests/unit/components/pages/document-filters-and-sort.test.tsx` | TEST | 11.8 Ko | 2026-11-12 13:34 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 |  | Faible : test | Intégrer |
| `tests/unit/components/pages/select-mutual-exclusion.test.tsx` | TEST | 3.6 Ko | 2026-11-12 11:45 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 |  | Faible : test | Intégrer |
| `tests/unit/components/session-idle-guard.test.tsx` | TEST | 3.1 Ko | 2026-11-24 02:19 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L1 | C:V11 | components/auth/session-idle-guard.tsx | Élevé : sécurité | Intégrer |
| `tests/unit/components/stock-history-isolation.test.tsx` | TEST | 3.4 Ko | 2026-11-20 06:38 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V12 |  | Faible : test | Intégrer |
| `tests/unit/components/toast-stock-empty-state.test.tsx` | TEST | 7.9 Ko | 2026-11-20 01:39 | MIXTE : préexistant + Claude Code | Confirmée (séparation exacte au 17/11) | M08 (corrections 20/11) | S:V04 + C:V12 |  | Faible : test | Intégrer |
| `tests/unit/date-unification.test.ts` | TEST | 7.5 Ko | 2026-11-14 00:42 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 |  | Faible : test | Intégrer |
| `tests/unit/document-a4-single-page-and-logo.test.tsx` | TEST | 2.2 Ko | 2026-11-14 06:32 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 | lib/constants/company-logo.ts | Faible : test | Intégrer |
| `tests/unit/draft-and-item-service-link.test.ts` | TEST | 9.6 Ko | 2026-11-11 12:53 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 |  | Faible : test | Intégrer |
| `tests/unit/edit-prefill-ui.test.tsx` | TEST | 15.7 Ko | 2026-11-12 12:11 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 |  | Faible : test | Intégrer |
| `tests/unit/generic-placeholders.test.ts` | TEST | 2.5 Ko | 2026-11-12 12:33 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 |  | Faible : test | Intégrer |
| `tests/unit/integrity/backup-wal-restore.test.ts` | TEST | 8.8 Ko | 2026-11-18 01:02 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V08 | tests/helpers/fake-supabase.ts | Moyen : logique métier | Intégrer |
| `tests/unit/integrity/instrumentation-runtime.test.ts` | TEST | 5.9 Ko | 2026-11-18 23:04 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V08 | instrumentation-node.ts, instrumentation.ts | Élevé : démarrage et paquet | Intégrer |
| `tests/unit/integrity/invoice-read-no-side-effects.test.ts` | TEST | 5.2 Ko | 2026-11-18 01:01 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V08 | tests/helpers/fake-supabase.ts | Faible : test | Intégrer |
| `tests/unit/integrity/sync-non-destructive.test.ts` | TEST | 6.0 Ko | 2026-11-18 00:59 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V10 | tests/helpers/fake-supabase.ts | Faible : test | Intégrer |
| `tests/unit/integrity/sync-quarantine-timeouts.test.ts` | TEST | 5.4 Ko | 2026-11-18 01:00 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V10 | tests/helpers/fake-supabase.ts | Faible : test | Intégrer |
| `tests/unit/integrity/sync-two-installations.test.ts` | TEST | 8.2 Ko | 2026-11-18 00:58 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V10 | tests/helpers/fake-supabase.ts | Faible : test | Intégrer |
| `tests/unit/m08-007-008-016.test.ts` | TEST | 7.4 Ko | 2026-11-24 01:14 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (23/11, ADR-0092) | C:V12 |  | Faible : test | Intégrer |
| `tests/unit/m08-018-settings-tenant.test.ts` | TEST | 3.1 Ko | 2026-11-20 05:18 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V12 | lib/db/migrations/0013_settings_tenant_id.ts | Élevé : sécurité | Intégrer |
| `tests/unit/m08-024-creation-visible.test.ts` | TEST | 4.1 Ko | 2026-11-23 19:49 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (23/11, ADR-0092) | C:V12 | hooks/use-reveal-created.ts, lib/store/insertByName.ts | Faible : test | Intégrer |
| `tests/unit/m08-correctifs-stock-annulation.test.ts` | TEST | 18.5 Ko | 2026-11-24 14:15 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V12 |  | Faible : test | Intégrer |
| `tests/unit/m09-lot1-securite-tresorerie.test.ts` | TEST | 11.6 Ko | 2026-11-24 02:13 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L1 | C:V12 | lib/api/session-activity.ts | Faible : test | Intégrer |
| `tests/unit/m09-lot2-cycle-commercial.test.ts` | TEST | 10.7 Ko | 2026-11-24 14:07 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L2 | C:V12 | lib/db/migrations/0014_normalize_document_statuses.ts, lib/utils/quote-validity.ts | Faible : test | Intégrer |
| `tests/unit/m09-lot3-numerotation.test.ts` | TEST | 7.1 Ko | 2026-11-24 03:42 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L3 | C:V12 |  | Faible : test | Intégrer |
| `tests/unit/m09-lot4-corrections-droits.test.ts` | TEST | 8.9 Ko | 2026-11-24 03:07 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L4 | C:V12 | lib/permissions.ts | Faible : test | Intégrer |
| `tests/unit/m09-lot5-visibilite-equipe.test.ts` | TEST | 9.0 Ko | 2026-11-24 15:16 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L5 | C:V12 |  | Faible : test | Intégrer |
| `tests/unit/main-server-own-health.test.ts` | TEST | 2.7 Ko | 2026-11-20 07:03 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V09 |  | Faible : test | Intégrer |
| `tests/unit/main-single-instance-splash.test.ts` | TEST | 2.7 Ko | 2026-11-23 20:33 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (23/11, ADR-0092) | C:V09 |  | Faible : test | Intégrer |
| `tests/unit/onboarding-settings-parity.test.tsx` | TEST | 9.1 Ko | 2026-11-16 21:45 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V04 | lib/constants/company.ts | Faible : test | Intégrer |
| `tests/unit/packaging-main-process-files.test.ts` | TEST | 2.3 Ko | 2026-11-20 05:58 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V09 |  | Faible : test | Intégrer |
| `tests/unit/packaging-standalone-tracing.test.ts` | TEST | 2.4 Ko | 2026-11-20 06:57 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V09 |  | Faible : test | Intégrer |
| `tests/unit/pages-no-db-at-prerender.test.ts` | TEST | 2.2 Ko | 2026-11-20 07:35 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V09 |  | Faible : test | Intégrer |
| `tests/unit/security/tenant-isolation-hardening.test.ts` | TEST | 36.9 Ko | 2026-11-23 20:32 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M03, M08 (23/11, ADR-0092) | C:V15 | app/actions/ai-copilot.actions.ts, lib/cloud/cloudSyncPreference.ts | Élevé : sécurité | Décision D-08 (suite rouge) |
| `tests/unit/supabase-session-logout.test.ts` | TEST | 3.6 Ko | 2026-11-23 20:32 | TRAVAIL DE MISSION (Claude Code) | Confirmée | ADR-0088 | C:V10 |  | Élevé : sécurité | Intégrer |
| `docs/audit-360/00-EXECUTIVE-SUMMARY.md` | DOCUMENTATION | 11.7 Ko | 2026-11-30 23:08 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/01-PROJECT-OVERVIEW.md` | DOCUMENTATION | 8.7 Ko | 2026-11-30 22:47 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/02-FUNCTIONAL-ANALYSIS.md` | DOCUMENTATION | 16.0 Ko | 2026-11-30 23:03 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/03-TECHNICAL-ARCHITECTURE.md` | DOCUMENTATION | 15.0 Ko | 2026-11-30 22:50 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/04-CODEBASE-STRUCTURE.md` | DOCUMENTATION | 11.0 Ko | 2026-11-30 23:06 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/05-TECHNOLOGY-INVENTORY.md` | DOCUMENTATION | 9.2 Ko | 2026-11-30 22:49 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/06-FRONTEND-AUDIT.md` | DOCUMENTATION | 9.4 Ko | 2026-11-30 22:54 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/07-BACKEND-API-AUDIT.md` | DOCUMENTATION | 11.7 Ko | 2026-11-30 22:53 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/08-DATABASE-AUDIT.md` | DOCUMENTATION | 15.5 Ko | 2026-11-30 22:52 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/09-AUTHENTICATION-ACCESS-AUDIT.md` | DOCUMENTATION | 10.4 Ko | 2026-11-30 22:55 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/10-SECURITY-AUDIT.md` | DOCUMENTATION | 14.1 Ko | 2026-11-30 22:57 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/11-TESTING-QUALITY-AUDIT.md` | DOCUMENTATION | 10.0 Ko | 2026-11-30 22:59 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/12-DEVOPS-INFRASTRUCTURE-AUDIT.md` | DOCUMENTATION | 7.4 Ko | 2026-11-30 23:10 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/13-INTEGRATIONS-SYNC-AUDIT.md` | DOCUMENTATION | 13.1 Ko | 2026-11-30 22:58 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/14-PERFORMANCE-SCALABILITY.md` | DOCUMENTATION | 5.9 Ko | 2026-11-30 23:00 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/15-OPERATIONS-MAINTENANCE.md` | DOCUMENTATION | 6.9 Ko | 2026-11-30 23:10 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/16-GIT-PROJECT-HISTORY.md` | DOCUMENTATION | 7.4 Ko | 2026-11-30 23:01 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/17-TECHNICAL-DEBT-RISKS.md` | DOCUMENTATION | 9.5 Ko | 2026-11-30 23:06 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/18-IMPLEMENTATION-STATUS.md` | DOCUMENTATION | 18.5 Ko | 2026-11-30 23:04 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/19-RECOMMENDED-ROADMAP.md` | DOCUMENTATION | 7.3 Ko | 2026-11-30 23:07 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/20-DEVELOPER-HANDBOOK.md` | DOCUMENTATION | 9.6 Ko | 2026-11-30 23:07 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/21-EVIDENCE-REGISTER.md` | DOCUMENTATION | 12.9 Ko | 2026-11-30 23:06 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/22-AUDIT-COVERAGE.md` | DOCUMENTATION | 9.1 Ko | 2026-11-30 23:13 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audit-360/AUDIT-SESSION-HANDOFF.md` | DOCUMENTATION | 4.7 Ko | 2026-11-30 22:46 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Audit 360 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audits/integrity/06-corrections.md` | DOCUMENTATION | 11.5 Ko | 2026-11-18 20:49 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V08 |  | Faible : documentation | Intégrer |
| `docs/audits/integrity/06-preflight.md` | DOCUMENTATION | 47.1 Ko | 2026-11-18 00:42 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V08 |  | Faible : documentation | Intégrer |
| `docs/audits/integrity/experiments/harness.ts` | DOCUMENTATION | 10.2 Ko | 2026-11-18 00:28 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V08 |  | Faible | Décision D-11 (outillage) |
| `docs/audits/integrity/experiments/p0-1-sync.exp.ts` | DOCUMENTATION | 12.1 Ko | 2026-11-18 00:33 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V08 | docs/audits/integrity/experiments/harness.ts | Faible | Décision D-11 (outillage) |
| `docs/audits/integrity/experiments/p0-2-read.exp.ts` | DOCUMENTATION | 5.2 Ko | 2026-11-18 00:29 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V08 | docs/audits/integrity/experiments/harness.ts | Faible | Décision D-11 (outillage) |
| `docs/audits/integrity/experiments/p0-3-backup.mjs` | DOCUMENTATION | 6.7 Ko | 2026-11-18 00:30 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V08 |  | Faible | Décision D-11 (outillage) |
| `docs/audits/integrity/experiments/vitest.preflight-06.config.ts` | TEST | 2.1 Ko | 2026-11-18 00:27 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06 | C:V08 |  | Faible | Décision D-11 (outillage) |
| `docs/audits/mission-08/00-inventory.md` | DOCUMENTATION | 59.8 Ko | 2026-11-18 21:38 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (audit) | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audits/mission-08/02-workflow-audit.md` | DOCUMENTATION | 73.6 Ko | 2026-11-24 01:17 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (23/11, ADR-0092), M08 (audit), M08 (corrections 20/11) | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audits/mission-09-analyse-360/01-analyse-360-desktop.md` | DOCUMENTATION | 41.2 Ko | 2026-11-24 15:29 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 (analyse), M09 L2 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audits/mission-09-analyse-360/02-catalogue-modules-et-user-stories.md` | DOCUMENTATION | 32.9 Ko | 2026-11-30 20:31 | TRAVAIL DE MISSION (Claude Code) | Confirmée | Catalogue 30/11 | C:V16 |  | Faible : documentation | Décision D-10 (documents) |
| `docs/audits/performance/05-benchmarks.md` | DOCUMENTATION | 22.4 Ko | 2026-11-18 00:06 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M05 | C:V14 |  | Faible : documentation | Décision D-11 (outillage) |
| `docs/audits/performance/05-optimization-roadmap.md` | DOCUMENTATION | 20.5 Ko | 2026-11-18 00:06 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M05 | C:V14 |  | Faible : documentation | Décision D-11 (outillage) |
| `docs/audits/performance/05-performance-audit.md` | DOCUMENTATION | 55.6 Ko | 2026-11-18 00:06 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M05 | C:V14 |  | Faible : documentation | Décision D-11 (outillage) |
| `docs/audits/performance/scripts/analyze-electron-log.mjs` | DOCUMENTATION | 6.1 Ko | 2026-11-17 23:06 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M05 | C:V14 |  | Moyen : données | Décision D-11 (outillage) |
| `docs/audits/performance/scripts/import-cycles.mjs` | DOCUMENTATION | 4.1 Ko | 2026-11-17 23:49 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M05 | C:V14 |  | Moyen : données | Décision D-11 (outillage) |
| `docs/audits/performance/scripts/rls_explain.sql` | DOCUMENTATION | 3.5 Ko | 2026-11-18 00:04 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M05 | C:V14 |  | Moyen : données | Décision D-11 (outillage) |
| `docs/decisions/0070-unification-architecture-tableaux-desktop.md` | ADR | 6.7 Ko | 2026-11-12 23:51 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V05 |  | Faible : documentation | Intégrer |
| `docs/decisions/0071-deduplication-donnees-sqlite-et-pagination-tableaux.md` | ADR | 5.6 Ko | 2026-11-13 00:51 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V05 |  | Faible : documentation | Intégrer |
| `docs/decisions/0072-a4-single-page-logo-base64-smtp-separation.md` | ADR | 6.4 Ko | 2026-11-13 01:28 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V05 |  | Faible : documentation | Décision D-04 (donnée personnelle) |
| `docs/decisions/0073-viewport-locked-table-architecture-and-whitespace-elimination.md` | ADR | 4.4 Ko | 2026-11-13 02:18 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V05 |  | Faible : documentation | Intégrer |
| `docs/decisions/0074-stabilisation-typographique-fintech.md` | ADR | 5.2 Ko | 2026-11-13 03:14 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V05 |  | Faible : documentation | Intégrer |
| `docs/decisions/0075-architecture-unified-table-card-et-dedoublonnage-donnees.md` | ADR | 5.6 Ko | 2026-11-13 11:51 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V05 |  | Faible : documentation | Intégrer |
| `docs/decisions/0076-parite-onboarding-et-parametres-fintech-gabon.md` | ADR | 4.9 Ko | 2026-11-13 13:57 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V05 |  | Faible : documentation | Intégrer |
| `docs/decisions/0077-unicite-services-anti-nan-et-toast-design-system.md` | ADR | 6.4 Ko | 2026-11-13 16:09 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V05 |  | Faible : documentation | Intégrer |
| `docs/decisions/0078-recentrage-modale-succes-design-toast-sonner-courbe-trimestre.md` | ADR | 6.2 Ko | 2026-11-13 17:22 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V05 |  | Faible : documentation | Intégrer |
| `docs/decisions/0079-dynamique-temporelle-modes-de-paiement-dashboard.md` | ADR | 5.1 Ko | 2026-11-13 23:11 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V05 |  | Faible : documentation | Intégrer |
| `docs/decisions/0080-fluidification-transitions-graphiques-dashboard.md` | ADR | 6.0 Ko | 2026-11-14 00:17 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V05 |  | Faible : documentation | Intégrer |
| `docs/decisions/0081-unification-gestion-dates-jj-mm-aaaa-et-tri-sqlite.md` | ADR | 6.4 Ko | 2026-11-14 00:40 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V05 |  | Faible : documentation | Intégrer |
| `docs/decisions/0082-devsecops-12factor-env-et-retrait-secrets-ui.md` | ADR | 5.3 Ko | 2026-11-16 15:30 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V05 |  | Faible : documentation | Intégrer |
| `docs/decisions/0083-eradication-jargon-technique-et-suggestions-dynamiques-copilot.md` | ADR | 5.5 Ko | 2026-11-16 17:58 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V02 |  | Faible : documentation | Décision D-03 (F6) |
| `docs/decisions/0084-epuration-lexicale-administrative-et-sobriete-metier.md` | ADR | 4.7 Ko | 2026-11-16 21:20 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V05 |  | Faible : documentation | Intégrer |
| `docs/decisions/0085-gemini-2-5-flash-endpoint-and-404-resilience.md` | ADR | 3.7 Ko | 2026-11-16 22:13 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V02 |  | Faible : documentation | Décision D-03 (F6) |
| `docs/decisions/0086-resilience-and-error-handling-ai.md` | ADR | 4.1 Ko | 2026-11-17 00:26 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V02 |  | Faible : documentation | Décision D-03 (F6) |
| `docs/decisions/0088-navigation-login-logout-latency.md` | ADR | 4.8 Ko | 2026-11-17 22:54 | TRAVAIL DE MISSION (Claude Code) | Confirmée | ADR-0088 | C:V11 |  | Élevé : sécurité | Intégrer |
| `docs/decisions/0089-integrite-synchronisation-et-sauvegardes.md` | ADR | 8.5 Ko | 2026-11-18 23:10 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M06, M08 (audit) | C:V08 |  | Faible : documentation | Intégrer |
| `docs/decisions/0090-stock-trace-et-annulation-de-facture-par-statut.md` | ADR | 10.6 Ko | 2026-11-20 01:41 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V12 |  | Faible : documentation | Intégrer |
| `docs/decisions/0091-migration-settings-tenant-id-et-base-de-demonstration.md` | ADR | 16.3 Ko | 2026-11-20 07:43 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (corrections 20/11) | C:V12 |  | Élevé : sécurité | Intégrer |
| `docs/decisions/0092-synchronisation-cloud-activable-par-poste-instance-unique-et-splash.md` | ADR | 7.2 Ko | 2026-11-23 22:34 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M08 (23/11, ADR-0092) | C:V10 |  | Faible : documentation | Intégrer |
| `docs/decisions/0093-delai-inactivite-session-et-remboursement-avoir-plafonne.md` | ADR | 7.1 Ko | 2026-11-24 02:20 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L1 | C:V12 |  | Élevé : sécurité | Intégrer |
| `docs/decisions/0094-table-unique-des-droits-annulation-de-paiement-et-encaissement.md` | ADR | 6.2 Ko | 2026-11-24 03:14 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L4 | C:V12 |  | Faible : documentation | Intégrer |
| `docs/decisions/0095-numerotation-des-factures-a-l-emission-et-garde-chronologique.md` | ADR | 5.7 Ko | 2026-11-24 09:17 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L3 | C:V12 |  | Faible : documentation | Intégrer |
| `docs/decisions/0096-cycle-commercial-validite-des-devis-conversion-et-statuts.md` | ADR | 8.0 Ko | 2026-11-24 14:19 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L2 | C:V12 |  | Faible : documentation | Intégrer |
| `docs/decisions/0097-visibilite-equipe-brouillons-serveur-et-donnees-du-poste.md` | ADR | 5.5 Ko | 2026-11-24 15:27 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M09 L5 | C:V12 |  | Faible : documentation | Intégrer |
| `scripts/generate-logo-constant.js` | SOURCE | 0.9 Ko | 2026-11-13 01:28 | PRÉEXISTANT, auteur non déterminé | Préexistence confirmée ; auteur inconnu |  | S:V06 |  | Moyen : données | Décision D-05 |
| `supabase/tests/database/tenant_isolation_rls.test.sql` | TEST | 13.2 Ko | 2026-11-17 02:01 | TRAVAIL DE MISSION (Claude Code) | Confirmée | M03 | C:V15 |  | Élevé : sécurité | Décision D-07 (conflit F3) |

