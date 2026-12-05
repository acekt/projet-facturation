# ADR-0100: Lots L3 et L4 — une seule table de droits, lue par le serveur et l'écran

## Status

Accepted

## Scope

- Area: autorisations du Desktop (lots L3 et L4 du plan RBAC, `docs/audit-360-rbac/12-CONSOLIDATED-RBAC-SPEC.md`)
- Library or platform: Next.js 16.4.3 (actions serveur), Zustand 5, better-sqlite3
- Installed version: Next.js 16.4.3, Electron 42.11.2
- Related files:
  - `apps/desktop/lib/permissions.ts` (table unique, étendue)
  - actions serveur : `audit`, `client`, `cloud-preference`, `credit-note`, `custom-options`, `dashboard`, `ledger`, `quote`, `service`, `settings`, `share`, `stock`, `user` (`apps/desktop/app/actions/*.actions.ts`)
  - écran : `components/features/common/EditableSelect.tsx`, `components/pages/credit-notes.tsx`
  - code mort supprimé : `lib/store/types.ts` (`RolePermissions`, `ADMIN_PERMISSIONS`, `USER_PERMISSIONS`, `getPermissionsForRole`), `lib/store/slices/authSlice.ts` (`permissions`), `lib/services/QuoteService.ts` (`duplicateQuote`), `lib/types/api.ts` (`QuoteDuplicateRequest`, `QuoteDuplicateResponse`)
  - tests : `tests/unit/l3-table-unique-droits.test.ts` (nouveau), `tests/unit/rbac-and-password.test.ts` (adapté)

## Documentation Source

- Context7 source: non utilisé. Le lot ne touche aucune API de bibliothèque : il réorganise des règles métier internes.
- Official fallback source : `node_modules/next/dist/docs/01-app/02-guides/authentication.md` (§ Data Access Layer). L'autorisation se décide côté serveur, au plus près des données. L'interface ne fait que refléter ces décisions.
- Date checked: 2026-12-04

## Context

Audit RBAC du 03/12/2026 (`docs/audit-360-rbac/`) :

- Les droits étaient écrits à trois endroits, qui se contredisaient :
  - les actions serveur, avec des tests `session.role === 'admin'` dispersés ;
  - `lib/permissions.ts`, qui ne couvrait qu'une partie des droits ;
  - une matrice `RolePermissions` de 17 drapeaux dans le store. Elle n'était jamais lue, et disait le contraire du serveur (par exemple `canManageCustomers: false` pour l'opérateur, alors que le serveur l'autorise).
- **API-01** : toute personne connectée pouvait ajouter ou masquer des options dans les listes partagées (modes de paiement, motifs d'avoir, catégories, unités), et sous n'importe quelle clé de liste.
- **RB-07** : `getDashboardMetrics` se rabattait sur l'utilisateur de même e-mail, puis sur le **premier administrateur**.
- L'écran des avoirs proposait à l'opérateur toutes les factures. Le serveur refusait ensuite celles dont il n'est pas l'auteur.
- `QuoteService.duplicateQuote` n'avait aucun appelant (ni action, ni écran).

Décisions de l'utilisateur du 03/12/2026 :
- deux rôles, `admin` et `user` (« Opérateur ») ;
- `lib/permissions.ts` devient le référentiel central ;
- l'autorisation est décidée côté serveur ;
- les règles de propriété sont conservées ;
- aucun secret lisible.

Options recommandées appliquées le 04/12/2026 :
- **BD-01** : listes personnalisables réservées à l'administrateur ;
- **BD-07** : suppression de `duplicateQuote` ;
- **T4** : suppression du repli du tableau de bord.

## Decision

1. **Table unique.**
   - `lib/permissions.ts` porte 26 droits nommés, sous trois formes de règle :
     - administrateur seulement ;
     - toute l'équipe ;
     - administrateur ou auteur (`isOwner` calculé côté serveur).
   - **Périmètre réel** (corrigé le 2026-12-05, R6 : la version initiale affirmait à tort que toute action serveur consultait la table) :
     - **Actions qui consultent la table** :
       - `audit` : `getAuditLogs`, `getPaginatedAuditLogs` ;
       - `client` : `createClient`, `updateClient`, `deleteClient` ;
       - `cloud-preference` : `setCloudSyncPreference` ;
       - `credit-note` : `getCreditNotes`, `getCreditNoteById`, `createCreditNote`, `deleteCreditNote`, `refundCreditNoteAction` ;
       - `custom-options` : `addCustomSelectOptionAction`, `removeCustomSelectOptionAction` ;
       - `dashboard` : `getInitialAppBootstrap`, pour les seules données d'administration ;
       - `invoice` : `deleteInvoice` ;
       - `ledger` : `createLedgerEntryAction`, `deleteLedgerEntryAction` ;
       - `payment` : `createPayment`, `deletePayment` ;
       - `quote` : `createQuote`, `updateQuoteStatus`, `convertQuoteToInvoice`, `deleteQuote` ;
       - `service` : `createService`, `updateService`, `deleteService` ;
       - `settings` : `getSettings`, `updateSettings`, ainsi que `clearSmtpPasswordAction` (ADR-0101) ;
       - `share` : `testSmtpConnectionAction` ;
       - `stock` : `recordStockMovement` ;
       - `user` : `getUsers`, `createUser`, `updateUser`, `deleteUser` ;
       - `ai-copilot` : `getCopilotStatusAction`, pour l'extrait masqué de la clé (R5, complément de l'ADR-0098).
     - **Actions qui exigent une session sans consulter la table** :
       - `invoice` : `getInvoices`, `getInvoiceById`, `createInvoice`, `updateInvoice` ;
       - `quote` : `getQuotes`, `getQuoteById`, `updateQuote` ;
       - les lectures de `client`, `service`, `payment`, `ledger`, `stock` et `custom-options` ;
       - `dashboard` : `getDashboardMetrics` ;
       - `share` : `logDocumentShareAction`, `sendDocumentEmailInAppAction`. Le droit `shareDocument` est déclaré mais n'est appelé nulle part ;
       - `sync` : `runCloudSync` ;
       - `ai-copilot` : les trois autres actions, qui relisent l'utilisateur et ramènent tout rôle autre que `admin` à `user`.
     - **Actions sans session, par conception** : connexion (`auth`), installation (`setup`), annonces et options du Hub (`hub`), lecture du réglage Cloud du poste (`getCloudSyncPreference`).
   - Des tests de rôle directs restent hors de la table :
     - la normalisation des rôles (authentification, Copilot) ;
     - les gardes sur le **rôle cible** dans `user.actions` (affectation, dernier administrateur) ;
     - la règle « agir sur les siens », encore écrite `role !== ROLES.ADMIN` dans `InvoiceRepository`, `QuoteRepository`, `InvoiceService`, `QuoteService` et `MetricsRepository`. `manageOwnQuote` n'est donc appelé que par l'écran.
   - Un rôle inconnu ou hérité (`operator`, `operateur`, `super_admin`, vide…) n'a **aucun** droit **dans la table**. En revanche :
     - il passe les actions qui n'exigent qu'une session ;
     - les dépôts le traitent comme un opérateur ;
     - un rôle vide ne déclenche aucun filtre de propriété dans les dépôts (`if (role && …)`).

     Ces écarts (E1, E2) sont à traiter après la vérification des rôles en base (BD-10).
   - Aucune valeur de rôle n'est convertie ni supprimée en base : ce sujet relève du lot L5 (BD-10).
2. **Listes personnalisables (API-01, BD-01).**
   - Ajouter ou retirer une option est réservé à l'administrateur (`manageCustomOptions`). La lecture reste ouverte à l'équipe.
   - Seules les six listes utilisées par l'interface sont acceptées en écriture : `payment_method`, `credit_note_reason`, `service_category`, `stock_unit`, `ledger_income_category`, `ledger_expense_category`.
   - `EditableSelect` masque les boutons d'ajout et de retrait aux non-administrateurs.
3. **Tableau de bord (RB-07).**
   - Seul l'utilisateur de la session est utilisé : plus aucun repli par e-mail ni sur le premier administrateur.
   - Les données d'administration du démarrage (utilisateurs, journal) suivent `manageUsers` et `viewAuditLog`.
4. **Avoirs.** L'écran ne propose à l'opérateur que les factures dont il est l'auteur (`issueCreditNote`), comme le serveur.
5. **Code mort supprimé.**
   - La matrice `RolePermissions` du store et ses constantes.
   - `QuoteService.duplicateQuote` et ses types (BD-07).
6. **Conservé volontairement.**
   - Les listes de routes réservées à l'administrateur dans `proxy.ts` protègent des chemins qui n'existent plus : `app/api` ne contient que `health`, et l'application est une page unique.
   - Elles sont sans effet, mais trois anciens tests hors suite par défaut s'y appuient (`tests/security/auth*.test.ts`, `tests/integration/phase4-security.test.ts`).
   - Leur retrait est reporté au nettoyage de ces tests.
7. **Reporté** (changement de schéma ou décision de l'utilisateur nécessaire) :
   - activation explicite du Copilot (BD-02) ;
   - contre-passation des écritures du livre, en remplacement de `deleteManualLedgerEntry`, règle transitoire (BD-03) ;
   - valeurs de rôle en base (L5, BD-10) ;
   - administrateurs de plateforme (L6, F3) ;
   - RLS Cloud (L7, BD-04).

## Risks

- **Opérateurs qui alimentaient eux-mêmes les listes.** Ils ne peuvent plus ajouter de mode de paiement, de motif ou de catégorie : il faut le demander à l'administrateur. Les options existantes restent visibles, et aucune donnée n'est modifiée.
- **Groupe de liste ajouté plus tard.** Il doit être déclaré dans `CUSTOM_OPTION_GROUPS`, sinon l'écriture est refusée (« Liste inconnue. »).
- **Session dont l'utilisateur n'a pas le même identifiant qu'en base.** Le tableau de bord échoue au lieu d'emprunter un autre compte. Le lot L2 refuse déjà une telle session.

## Verification

- `tests/unit/l3-table-unique-droits.test.ts` (nouveau) :
  - table exhaustive : chaque droit × administrateur, opérateur auteur, opérateur non auteur ; la table attendue couvre exactement les droits déclarés ;
  - rôles inconnus ou hérités sans aucun droit ;
  - listes personnalisables : administrateur autorisé, opérateur refusé sans aucune écriture, liste inconnue refusée, six listes acceptées ;
  - tableau de bord : un administrateur inexistant n'emprunte pas l'identité du premier administrateur.
- `tests/unit/rbac-and-password.test.ts` vérifie désormais la table unique au lieu de la matrice supprimée.
- `npm run typecheck` (desktop) : 0 erreur. Suite unitaire complète : voir le rapport du lot.
