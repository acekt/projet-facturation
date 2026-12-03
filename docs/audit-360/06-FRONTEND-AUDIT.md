# 06 — Frontend et UX/UI

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).
>
> **Méthode et limites.** Lecture du code et comptages par `grep`. **Aucun écran n'a été ouvert pendant cet audit.**
>
> Les vérifications visuelles citées sont **historiques** : missions 08 et 09, du 20 au 24/11/2026, réalisées sur des copies de la base avec Playwright et Edge, réseau limité à 127.0.0.1. Elles sont rapportées dans `docs/audits/mission-08/02-workflow-audit.md` et les ADR 0091 à 0097. Ce sont des sources internes à la même série de travaux, pas des preuves indépendantes.

## 1. Organisation de l'interface desktop

### Une application monopage sur `/`

- `app/page.tsx` [HEAD] vérifie la session, puis rend `ProtectedAppShell`.
- `components/pages/protected-app-shell.tsx` [LOCAL-MODIFIÉ] charge **14 écrans** par `next/dynamic`, avec `ssr: false` et une relance en cas d'échec du chargement (l.44-57) : factures, devis, éditeur de devis, éditeur de facture, clients, services, paramètres, avoirs, journal d'audit, stock, utilisateurs, livre, éditeur d'utilisateur, notifications. Le tableau de bord est chargé directement.
- **La navigation est un état du store, pas une URL** : il n'y a pas de route par module. Conséquences :
  - ni lien profond ni historique de navigateur ;
  - les contrôles de `proxy.ts` sur `/users` ou `/settings` sont inopérants ([ARC-03](21-EVIDENCE-REGISTER.md)).

### Deux pages publiques

- `/login` : `app/login/{page,login-client}.tsx`.
- `/setup` : assistant en 6 étapes, `app/setup/*`.

Toutes deux sont lues à chaque requête (`connection()`), et ne sont jamais figées à la construction (M08-023).

### Coquille

- **Navigation latérale** (`components/layout/navigation.tsx`) : 9 entrées pour tous, 2 de plus pour l'administrateur (Utilisateurs, Journal d'audit). Badges : factures à encaisser, devis en cours, avoirs à rembourser, alertes de stock.
- **Barre du haut** (`topbar.tsx`) : nouvelle facture ou nouveau devis, recherche (Ctrl+K, `command-menu.tsx`), Copilot (Ctrl+J), thème, cloche de notifications, profil et déconnexion.
- **Bannière d'annonces** (`announcement-banner.tsx`) : alimentée par `hub_cache`, donc seulement avec le Cloud.

## 2. Inventaire des écrans

| Écran | Composant principal | Relié au backend | Données | Statut de liaison |
|---|---|---|---|---|
| Connexion | `app/login/login-client.tsx` | `loginUser` ; `syncSupabaseSession` si le Cloud est activé | Réelles | CONFIRMÉ |
| Installation | `app/setup/setup-client.tsx`, `Step*.tsx` | `setupApp` | Réelles | CONFIRMÉ |
| Tableau de bord | `components/pages/dashboard.tsx`, `dashboard/admin.tsx`, `user.tsx` | `getDashboardMetrics`, données du store | Réelles | CONFIRMÉ |
| Livre des comptes | `pages/ledger.tsx` et `ledger/*` | `ledger.actions` | Réelles | CONFIRMÉ |
| Factures | `pages/invoices.tsx` et `invoices/*` | `invoice`, `payment`, `credit-note.actions` | Réelles | CONFIRMÉ |
| Éditeur de facture | `pages/invoice-editor.tsx` et `components/editor/*` | `createInvoice`, `updateInvoice` | Réelles | CONFIRMÉ |
| Devis et éditeur | `pages/quotes.tsx`, `quotes/*`, `quote-editor.tsx` | `quote.actions` | Réelles | CONFIRMÉ |
| Avoirs | `pages/credit-notes.tsx`, `features/credit-notes/*` | `credit-note.actions` | Réelles | CONFIRMÉ |
| Clients | `pages/clients.tsx`, `clients/*` | `client.actions`, `payment.actions` (historique) | Réelles | CONFIRMÉ |
| Services | `pages/services.tsx`, `services/*` | `service.actions` | Réelles | CONFIRMÉ |
| Stock | `pages/stock.tsx`, `stock/*` | `stock.actions` | Réelles | CONFIRMÉ |
| Notifications | `pages/notifications.tsx` [NON-SUIVI] | Données du store et `lib/utils/counters.ts` | Dérivées | CONFIRMÉ |
| Utilisateurs | `pages/users.tsx`, `user-editor.tsx` | `user.actions` | Réelles | CONFIRMÉ |
| Journal d'audit | `pages/audit-logs.tsx` | `getPaginatedAuditLogs` | Réelles | CONFIRMÉ |
| Paramètres | `pages/settings.tsx`, `features/settings/*` (5 onglets) | `settings`, `cloud-preference`, `share.actions` (test SMTP), IPC de mise à jour | Réelles | CONFIRMÉ |
| Copilot IA | `components/ai/FacturierCopilotDrawer.tsx` [NON-SUIVI] | `ai-copilot.actions` | Réelles, plus un appel IA externe | **Affiché même sans clé IA** : le module ne peut alors rien produire. Historique : mission 09, `01-analyse-360-desktop.md` |
| Exports | `features/export/DataExportModal.tsx` (1 150 l.) | `lib/utils/excel-export.ts` (côté client) | Données du store | CONFIRMÉ |
| Partage | `features/share/ShareDocumentModal.tsx` | `share.actions`, IPC WhatsApp et PDF | Réelles | CONFIRMÉ |

**Données fictives.** Aucune donnée simulée n'a été trouvée dans `components/` et `app/` : la recherche de `mock`, `lorem`, `fake`, `dummy` et « données fictives » ne renvoie rien d'autre que des tests et des attributs `placeholder`.
- `useSetupWizard.ts:22-44` **refuse** au contraire les valeurs factices (« TODO », « 123456 »…) dans l'assistant.
- Le logo par défaut est une constante base64 (`lib/constants/company-logo.ts` [NON-SUIVI]).

## 3. Composants, état et appels réseau

| Sujet | Observation | Statut |
|---|---|---|
| Design system | `packages/ui` (35 composants Radix/Shadcn) ; `features/common/*` pour les éléments propres au desktop (EditableSelect, PageHeader, SortSelect) | CONFIRMÉ |
| État | Zustand (`lib/store.ts` et 6 slices). Rempli à la connexion par `getInitialAppBootstrap` (`components/data-sync.tsx`). Ne persiste localement que le format d'affichage et les notifications lues par utilisateur (ADR-0097) | CONFIRMÉ [LOCAL-MODIFIÉ] |
| Appels serveur | Uniquement des Server Actions. Pas de `fetch` vers une API interne. `AbortController`, exigé par `.antigravity` §6, n'est **pas utilisé pour les actions** (un appel d'action ne s'annule pas) | PARTIELLEMENT CONFIRMÉ |
| Formulaires | État local et validation à la main dans la plupart des écrans. `react-hook-form` n'est importé que dans 1 fichier | CONFIRMÉ |
| Garde de sortie sans enregistrer | `hooks/use-unsaved-changes-guard.ts` | CONFIRMÉ (présence) |
| Mise en évidence de l'élément créé | `hooks/use-reveal-created.ts`, `data-entity-id` (M08-024) | CONFIRMÉ [NON-SUIVI] |
| Session | `components/auth/session-idle-guard.tsx` (inactivité), `force-password-change-dialog.tsx` | CONFIRMÉ |
| Erreurs | 193 appels `toast.*` ; `error-boundary.tsx` ; messages serveur via `toUserMessage` | CONFIRMÉ |
| Chargement et états vides | 120 occurrences liées au chargement (`Skeleton`, `isLoading`) ; 16 états vides | CONFIRMÉ (présence) |

## 4. Accessibilité (signaux statiques)

- **Attributs relevés** : 32 `aria-label`, 6 `role=`, 7 `sr-only`, 37 usages de `VisuallyHidden` (titres de dialogues Radix).
- **Composants Radix** : ils apportent nativement le focus, les rôles et la navigation au clavier.
- **Raccourcis clavier** : `hooks/use-keyboard-shortcuts.ts`.

**Non vérifiable statiquement** : contraste, ordre de tabulation, lecteurs d'écran. La conformité WCAG 2.1, déclarée dans `.antigravity` §6, est NON VÉRIFIÉE.

## 5. Problèmes de liaison relevés

| ID | Problème | Preuve | Statut |
|---|---|---|---|
| UI-01 | Copilot visible et utilisable sans clé IA configurée | `FacturierCopilotDrawer.tsx`, `getCopilotStatusAction` | CONFIRMÉ (message d'erreur de configuration renvoyé, `ai-copilot.actions.ts:1320`) |
| UI-02 | Duplication de devis implémentée côté serveur, sans bouton | `QuoteService` (mission 09) | PARTIELLEMENT CONFIRMÉ |
| UI-03 | Rattachement d'un poste à une entreprise existante : action sans écran | `enrollExistingTenant` sans appelant | CONFIRMÉ |
| UI-04 | Suppression d'un avoir : action administrateur sans écran | `deleteCreditNote` (mission 09, catalogue §13) | PARTIELLEMENT CONFIRMÉ |
| UI-05 | Composants orphelins : `features/invoices/InvoiceFilters.tsx`, `features/quotes/QuoteFilters.tsx`, `printable-document.tsx`, `features/invoices/InvoiceDeleteDialog.tsx`, `features/quotes/QuoteDeleteDialog.tsx` (les pages importent les versions de `pages/*`) | Aucun import trouvé | CONFIRMÉ |
| UI-06 | Fonctions d'export importées sans être appelées (`exportInvoicesToExcel`, `exportQuotesToExcel`) | `invoices.tsx:10`, `quotes.tsx:19` | CONFIRMÉ |
| UI-07 | Restauration d'une sauvegarde : aucun écran | Recherche de « restore » | ABSENT |
| UI-08 | Taxes cochées par défaut dans les éditeurs (TVA et CSS oui, TPS non) codées en dur, non réglables | Mission 09, catalogue §22 | PARTIELLEMENT CONFIRMÉ |
| UI-09 | Libellé « CA Encaissé » calculé TTC | Mission 09, catalogue §6 | PARTIELLEMENT CONFIRMÉ |

## 6. Parcours visibles par l'utilisateur

Ils sont détaillés avec leurs diagrammes dans [02](02-FUNCTIONAL-ANALYSIS.md). Le catalogue des user stories de la mission 09 (`docs/audits/mission-09-analyse-360/02-catalogue-modules-et-user-stories.md` [NON-SUIVI]) sert de référence. Il est repris ici avec les niveaux de preuve de cet audit.

## 7. Hub web

- **Écrans** : 9 écrans sous `/admin`, plus `/login`, `/mfa`, `/mfa/enroll`, `/mfa/verify`, `forbidden` et `unauthorized`.
- **Composants** : 19 composants dans `src/components/admin`, dont plusieurs vues de plus de 600 lignes (`sync-fleet-view.tsx` 818, `announcements-alerts-view.tsx` 758, `tenant-360-view.tsx` 717).
- **Données** : réelles, via `lib/kpi/*`, sans données simulées repérées.
- **Limite** : les écrans du Hub n'ont pas été relus un par un ; leur comportement détaillé est NON VÉRIFIÉ.
