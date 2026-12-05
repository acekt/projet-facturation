# ADR-0100: Lots L3 et L4 — une seule table de droits, lue par le serveur et l'écran

## Status

Accepted

## Scope

- Area: autorisations du Desktop (lots L3 et L4 du plan RBAC, `docs/audit-360-rbac/12-CONSOLIDATED-RBAC-SPEC.md`)
- Library or platform: Next.js 16.4.3 (actions serveur), Zustand 5, better-sqlite3
- Installed version: Next.js 16.4.3, Electron 42.11.2
- Related files:
  - `apps/desktop/lib/permissions.ts` (table unique, étendue)
  - `apps/desktop/lib/api/ownership.ts` (E2, filtre de propriété dans les requêtes) ; dépôts `InvoiceRepository`, `QuoteRepository`, `MetricsRepository` ; services `InvoiceService`, `QuoteService` ; `lib/api/permissions.ts`
  - actions serveur : `audit`, `client`, `cloud-preference`, `credit-note`, `custom-options`, `dashboard`, `ledger`, `quote`, `service`, `settings`, `share`, `stock`, `user` (`apps/desktop/app/actions/*.actions.ts`)
  - écran : `components/features/common/EditableSelect.tsx`, `components/pages/credit-notes.tsx`
  - M3 : `lib/env.ts`, `app/actions/share.actions.ts`, `app/actions/ai-copilot.actions.ts`, `components/pages/protected-app-shell.tsx`, `components/pages/invoices/InvoiceViews.tsx`
  - M4 : `app/actions/share.actions.ts` (`sendDocumentEmailInAppAction`) ; M5 : `lib/repositories/MetricsRepository.ts` (`getUserPerformance`), `app/actions/ai-copilot.actions.ts` (équipe et auteurs des dépenses)
  - code mort supprimé : `lib/store/types.ts` (`RolePermissions`, `ADMIN_PERMISSIONS`, `USER_PERMISSIONS`, `getPermissionsForRole`), `lib/store/slices/authSlice.ts` (`permissions`), `lib/services/QuoteService.ts` (`duplicateQuote`), `lib/types/api.ts` (`QuoteDuplicateRequest`, `QuoteDuplicateResponse`)
  - tests : `tests/unit/l3-table-unique-droits.test.ts` (nouveau, complété par E1), `tests/unit/rbac-and-password.test.ts` (adapté), `tests/unit/e1-e2-autorisations-proprietaire.test.ts` (E1/E2)

## Documentation Source

- Context7 source: non utilisé. Le lot ne touche aucune API de bibliothèque : il réorganise des règles métier internes.
- Official fallback source : `node_modules/next/dist/docs/01-app/02-guides/authentication.md` (§ Data Access Layer). L'autorisation se décide côté serveur, au plus près des données. L'interface ne fait que refléter ces décisions.
- Official fallback source (M3) : `node_modules/next/dist/docs/01-app/02-guides/environment-variables.md` (§ Bundling Environment Variables for the Browser). La valeur d'une variable `NEXT_PUBLIC_*` est figée au `next build` et intégrée à tout JavaScript envoyé au navigateur qui la référence.
- Date checked: 2026-12-04 ; 2026-12-05 pour M3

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
   - `lib/permissions.ts` porte 29 droits nommés (26 au lot L3, 3 ajoutés par E1 le 2026-12-05), sous trois formes de règle :
     - administrateur seulement ;
     - toute l'équipe ;
     - administrateur ou auteur (`isOwner` calculé côté serveur).
   - **Périmètre réel** (corrigé le 2026-12-05 par R6, puis complété le même jour par E1/E2) :
     - **Actions qui consultent la table** :
       - `audit` : `getAuditLogs`, `getPaginatedAuditLogs` ;
       - `client` : `getClients`, `getClientById` (`viewTeamDocuments`) ; `createClient`, `updateClient`, `deleteClient` ;
       - `cloud-preference` : `setCloudSyncPreference` ;
       - `credit-note` : `getCreditNotes`, `getCreditNoteById`, `createCreditNote`, `deleteCreditNote`, `refundCreditNoteAction` ;
       - `custom-options` : `getCustomSelectOptionsAction` (`viewTeamDocuments`) ; `addCustomSelectOptionAction`, `removeCustomSelectOptionAction` ;
       - `dashboard` : `getDashboardMetrics`, `getInitialAppBootstrap` (`viewTeamDocuments`, puis `manageUsers` et `viewAuditLog` pour les données d'administration) ;
       - `invoice` : `getInvoices`, `getInvoiceById` (`viewTeamDocuments`) ; `createInvoice` (`createInvoice`, aussi vérifié par `InvoiceService`) ; `updateInvoice` (`editDraftInvoice`, vérifié par `InvoiceService`) ; `deleteInvoice` (`deleteDraftInvoice`, `cancelIssuedInvoice`, et `deleteQuote` si le client demande la suppression du devis d'origine) ;
       - `ledger` : les quatre lectures (`viewTeamDocuments`) ; `createLedgerEntryAction`, `deleteLedgerEntryAction` ;
       - `payment` : `getPayments`, `getClientPaymentHistory`, `getInvoicePaymentHistory` (`viewTeamDocuments`) ; `createPayment`, `deletePayment` ;
       - `quote` : `getQuotes`, `getQuoteById` (`viewTeamDocuments`) ; `createQuote` ; `updateQuote` et `updateQuoteStatus` (`manageOwnQuote`) ; `convertQuoteToInvoice` (`createInvoice`, puis `manageOwnQuote` dans `QuoteService`) ; `deleteQuote` ;
       - `service` : `getServices`, `getServiceById` (`viewTeamDocuments`) ; `createService`, `updateService`, `deleteService` ;
       - `settings` : `getSettings`, `updateSettings`, ainsi que `clearSmtpPasswordAction` (ADR-0101) ;
       - `share` : `logDocumentShareAction`, `sendDocumentEmailInAppAction` (`shareDocument`) ; `testSmtpConnectionAction` (`configureSmtp` ; depuis M3, le mot de passe enregistré n'est réutilisé que pour l'hôte et l'identifiant enregistrés) ;
       - `stock` : les trois lectures (`viewTeamDocuments`) ; `recordStockMovement` ;
       - `sync` : `runCloudSync` (`runCloudSync`) ;
       - `user` : `getUsers`, `createUser`, `updateUser`, `deleteUser` ;
       - `ai-copilot` : les trois actions (`useCopilot`, lu à la relecture de l'utilisateur) ; l'alias `executeCopilotQueryAction`, sans aucun appelant, est supprimé (2026-12-05) ; `getCopilotStatusAction` vérifie en plus `manageCompanySettings` pour l'extrait masqué de la clé (R5, complément de l'ADR-0098).
     - **Actions qui exigent une session sans consulter la table**, car elles ne portent que sur le compte connecté : `auth` (`touchSessionActivity`, `logoutUser`, `getMe`, `changeOwnPassword`).
     - **Actions sans session, par conception** : connexion (`auth`), installation (`setup`), annonces et options du Hub (`hub`), lecture du réglage Cloud du poste (`getCloudSyncPreference`).
   - **Droits ajoutés par E1** : ils nomment un comportement existant pour les deux rôles reconnus, sans l'étendre :
     - `editDraftInvoice` (administrateur ou auteur) : règle que le dépôt appliquait déjà ;
     - `runCloudSync` (équipe) : la synchronisation était déjà ouverte à toute session ; l'activer ou la couper reste `manageCloudPreference` ;
     - `useCopilot` : d'abord ouvert à l'équipe (comportement existant), puis **réservé à l'administrateur** par M3 (voir ci-dessous). Ses règles métier ne changent pas.
   - **Règle de propriété dans les requêtes (E2).** `ownershipScope` (`lib/permissions.ts`) et `buildOwnershipFilter` (`lib/api/ownership.ts`) remplacent les tests `role !== ROLES.ADMIN` de `InvoiceRepository`, `QuoteRepository`, `InvoiceService`, `QuoteService`, `MetricsRepository` et `verifyDocumentOwnership` :
     - administrateur : toutes les lignes de l'organisation ;
     - opérateur : les lignes dont il est l'auteur (`created_by` strictement égal à son identifiant) ;
     - rôle non reconnu, ou identifiant absent : aucune ligne (`AND 0`).

     Un dépôt de documents appelé sans utilisateur ni rôle fait une lecture d'équipe (consultation, ADR-0097). Un auteur absent de la table des utilisateurs n'est jamais rattaché à un autre compte : seul l'administrateur agit sur ces documents, sans les réattribuer (BD-10).
   - Des tests de rôle directs restent hors de la table :
     - la normalisation des rôles à la connexion Cloud et à l'enrôlement ;
     - les gardes sur le **rôle cible** dans `user.actions` (affectation, dernier administrateur) ;
     - la liste des comptes de `MetricsRepository.getUserPerformance`, qui rattache encore des documents par nom de connexion ou nom affiché (affichage administrateur seulement).
   - Un rôle inconnu ou hérité (`operator`, `operateur`, `super_admin`, vide, NULL, variante de casse…) n'a **aucun** droit, ni dans la table, ni dans les actions, ni dans les requêtes des dépôts (E1, E2, 2026-12-05). La contrainte `CHECK(role IN ('admin', 'user'))` de la table locale empêche déjà ces valeurs dans une base créée par l'application ; la règle protège les bases plus anciennes et les rôles reçus d'ailleurs.
   - Aucune valeur de rôle n'est convertie ni supprimée en base : ce sujet relève du lot L5 (BD-10).
   - **Corrections M3 (2026-12-05, sans migration ni décision produit nouvelle).**
     - `useCopilot` devient administrateur seulement, à titre provisoire jusqu'à la validation de BD-02 (orientation de l'utilisateur). Le Copilot transmet au fournisseur d'IA un instantané de toute l'organisation : performances par collaborateur, dépenses et leurs auteurs, coordonnées des clients. Le serveur refuse l'opérateur (`resolveCopilotContext`) ; l'interface ne lui montre ni le bouton, ni le raccourci Ctrl+J, ni le panneau (`protected-app-shell.tsx`).
     - E3 : la liste des factures lit `editDraftInvoice` pour « Modifier le brouillon » et `issueCreditNote` pour « Émettre un avoir », au lieu d'un seul droit pour les deux. L'auteur est comparé par `isDocumentOwner`, comme côté serveur.
     - `lib/env.ts` ne lit plus `NEXT_PUBLIC_GEMINI_API_KEY` : la valeur d'une variable `NEXT_PUBLIC_*` est figée au build et intégrée au JavaScript client qui la référence ; un secret ne doit jamais porter ce préfixe. Seule `GEMINI_API_KEY` est lue. Un poste qui n'aurait défini que la variante publique n'a plus de Copilot configuré.
     - `testSmtpConnectionAction` refuse, sans tenter de connexion, de réutiliser le mot de passe enregistré pour un autre hôte ou un autre identifiant : il faut alors saisir le mot de passe.
   - **M4 — envoi d'un document par e-mail (2026-12-05, orientation de l'utilisateur : destinataire fixé côté serveur, aucun envoi libre).** `sendDocumentEmailInAppAction` ne relaie plus n'importe quel message :
     - le type et le numéro du document sont vérifiés en base, dans l'organisation de la session (document non supprimé) ;
     - le seul destinataire accepté est l'adresse enregistrée sur la fiche du client du document (comparaison sans casse) ; c'est elle qui est utilisée ;
     - aucune copie (CC) : l'écran n'en envoyait pas ;
     - la pièce jointe doit commencer par la signature PDF ; son nom est débarrassé de tout chemin et finit par `.pdf`.

     Choix prudents, à confirmer : l'envoi reste ouvert à toute l'équipe pour tout document de l'organisation, comme avant (« l'équipe voit tout », ADR-0097) ; l'objet, le message et le PDF restent préparés par l'écran (génération du PDF côté serveur non faite). L'écran enregistre déjà l'adresse saisie sur la fiche du client avant l'envoi (`updateClient`, droit `manageClients`) : changer le destinataire passe donc par une modification de fiche, journalisée. Depuis la revue M4, ce journal indique l'ancienne et la nouvelle adresse (`client.actions.ts`), sans changer qui peut la modifier. Risques résiduels, décisions ouvertes : modification libre de l'adresse par toute l'équipe, PDF, objet et HTML encore fournis par l'écran.
   - **M5 — performance par collaborateur (2026-12-05, orientation : identifiants stables seulement).** `getUserPerformance` et l'instantané du Copilot (équipe, auteurs des dépenses) rattachent un document à un compte par `created_by = users.id` seulement. Les rattachements par nom de connexion, nom affiché ou motif `usr-<nom>` sont supprimés : un auteur absent de `users` reste inconnu, n'est compté au profit de personne, et aucune donnée n'est modifiée (BD-10). Sur une base de démonstration, les 1 460 documents d'auteurs `usr-…` n'apparaissent donc plus dans la performance par collaborateur. Pas de ligne « Non attribué » ni de changement des rôles affichés (décisions ouvertes).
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
   - activation explicite du Copilot et son éventuelle réouverture aux opérateurs, avec le périmètre des données envoyées (BD-02) ;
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
- `tests/unit/e1-e2-autorisations-proprietaire.test.ts` (E1/E2, 2026-12-05) : actions appelées directement, sans interface. Chaque cas est vérifié pour l'administrateur, l'opérateur auteur, l'opérateur non auteur, le rôle vide, NULL, inconnu, `operator`, `operateur` et l'absence de session. Le test couvre aussi :
  - le filtrage dans les dépôts et le tableau de bord ;
  - les paramètres fournis par le client (`created_by`, `deleteQuote`) ;
  - les documents dont l'auteur est absent.
- M3 (2026-12-05) :
  - `l3-table-unique-droits.test.ts` : `useCopilot` attendu administrateur seulement ;
  - `e1-e2-autorisations-proprietaire.test.ts` : l'opérateur reconnu est refusé par le Copilot, l'administrateur accepté ;
  - `r5-cle-ia-non-exposee.test.ts` : opérateur refusé sans information sur la clé ; `NEXT_PUBLIC_GEMINI_API_KEY` seule ne configure aucun service ;
  - `l8-tracabilite-et-secret-smtp.test.ts` : autre hôte ou autre identifiant sans mot de passe refusé sans connexion ; hôte et identifiant enregistrés acceptés ; mot de passe saisi seul transmis à un autre hôte ; opérateur refusé.
- `m4-envoi-email-document.test.ts` (nouveau ; complété par la revue M4 : ancienne et nouvelle adresse au journal, rien pour un changement de casse) : destinataire de la fiche accepté, autre adresse, CC, client sans adresse, document inconnu, supprimé, d'une autre organisation, type inconnu ou incohérent refusés sans envoi ; devis accepté ; opérateur accepté ; pièce jointe non PDF refusée ; nom de fichier nettoyé.
- `m5-auteur-par-identifiant.test.ts` (nouveau) : seule la facture dont l'auteur est l'identifiant du compte est comptée ; auteurs absents comptés au profit de personne ; aucune donnée modifiée ; opérateur sans performance d'équipe.
- `npm run typecheck` (desktop) : 0 erreur. Suite unitaire complète : voir le rapport du lot.
