# ADR-0101: Lot L8 — traçabilité, effacement du secret SMTP, écrans alignés sur la table des droits

## Status

Accepted

## Scope

- Area: autorisations et traçabilité du Desktop (fin du lot L4 côté écrans ; lot L8 du plan RBAC, partie sans migration)
- Library or platform: Next.js 16.4.3 (actions serveur), React 19, better-sqlite3
- Installed version: Next.js 16.4.3, Electron 42.11.2
- Related files:
  - `apps/desktop/app/actions/settings.actions.ts` (`clearSmtpPasswordAction`, nouveau)
  - `apps/desktop/app/actions/user.actions.ts` (`updateUser` : détail du journal)
  - `apps/desktop/lib/services/InvoiceService.ts` (`resolveValidLocalUserId`)
  - écrans : `components/features/share/ShareDocumentModal.tsx`, `components/pages/quotes/QuoteViews.tsx`, `components/pages/invoices/InvoiceViews.tsx`, `components/pages/ledger.tsx`, `components/pages/credit-notes.tsx`, `components/pages/clients/ClientViews.tsx`, `components/pages/clients/ClientDetailsDialog.tsx`, `components/pages/services.tsx`, `components/pages/services/ServiceViews.tsx`, `components/pages/services/ServiceDetailsDialog.tsx`, `components/pages/stock.tsx`, `components/pages/invoices.tsx`, `components/pages/quotes.tsx`, `components/pages/settings.tsx`, `components/pages/users.tsx`, `components/pages/users/UserTableRow.tsx`, `components/pages/protected-app-shell.tsx`
  - tests : `tests/unit/l8-tracabilite-et-secret-smtp.test.ts` (nouveau), `tests/unit/foreign-key-and-editor-remediation.test.ts` et `tests/unit/continuous-audit-backend-resilience.test.ts` (adaptés : l'auteur réel est conservé)

## Documentation Source

- Context7 source: non utilisé. Le lot ne touche aucune API de bibliothèque.
- Official fallback source : `node_modules/next/dist/docs/01-app/02-guides/authentication.md` (§ Data Access Layer). L'interface reflète les décisions du serveur, sans en être la frontière.
- Date checked: 2026-12-05

## Context

Spécification RBAC consolidée (`docs/audit-360-rbac/12-CONSOLIDATED-RBAC-SPEC.md`). Points restants qui ne demandent ni migration ni nouvelle décision :

- **Critère d'acceptation 1 et 2** : l'interface appelle la même fonction que le serveur, sans comparaison directe au rôle. Après le lot L3 (ADR-0100), une quinzaine d'écrans comparaient encore `user.role`.
- **Écart constaté** : l'écran des devis proposait à l'opérateur de supprimer ses propres devis. Le serveur (`deleteQuote`) le réservait déjà à l'administrateur, avant même le lot L3.
- **Écart constaté** : la fenêtre de partage proposait à l'opérateur « Configurer le SMTP en 1 clic ». Le serveur refusait ensuite le test et l'enregistrement.
- **S4** : aucun moyen d'effacer le mot de passe SMTP. Depuis le lot L1, un champ vide conserve le secret.
- **T6** : le journal d'une modification d'utilisateur ne disait ni l'ancien ni le nouveau rôle.
- **T4 / BD-08** : `resolveValidLocalUserId` remplaçait un auteur inconnu localement par le **premier administrateur**. Le document était alors attribué à une autre personne.
  - Vérifié : `created_by` n'a aucune clé étrangère vers `users`, donc ce repli n'empêchait aucune erreur.
  - Option recommandée BD-08 : « refuser l'attribution au premier administrateur ».

## Decision

1. **Écrans.**
   - Les droits affichés se lisent dans `lib/permissions.ts` : devis, factures, avoirs, livre, clients, catalogue, stock, paramètres, utilisateurs, pages d'administration.
   - La suppression d'un devis n'est plus proposée qu'à l'administrateur, comme le serveur.
   - Restent des comparaisons au rôle qui ne sont pas des droits :
     - libellés « Administrateur » ou « Opérateur » ;
     - comptage des administrateurs ;
     - formulaire d'édition d'un utilisateur ;
     - choix entre le tableau de bord administrateur et le tableau de bord opérateur, qui dépend de **BD-06** et n'est pas tranché.
2. **SMTP.**
   - La configuration rapide n'est proposée qu'à l'administrateur (`configureSmtp`). L'opérateur est invité à s'adresser à un administrateur, ou à utiliser l'enregistrement du PDF.
   - Nouvelle action `clearSmtpPasswordAction`, réservée à l'administrateur et journalisée (« Mot de passe SMTP supprimé »). Elle ne renvoie que `smtpPassConfigured: false`.
3. **Journal (T6).**
   - Une modification d'utilisateur ajoute au journal le changement de rôle (« rôle : Administrateur → Opérateur »), la réactivation ou la désactivation, et la réinitialisation du mot de passe.
   - Le mot de passe lui-même n'est jamais journalisé.
4. **Auteur (T4, BD-08).**
   - `resolveValidLocalUserId` renvoie `null` pour un identifiant inconnu localement.
   - Les appelants conservent alors l'identifiant réel de l'auteur (`|| userId`).
   - Plus aucun document n'est attribué au premier administrateur.

## Risks

- **Opérateurs qui configuraient le SMTP depuis la fenêtre de partage.** Ils ne le peuvent plus. En pratique, le serveur le refusait déjà.
- **Auteur venu du Cloud et absent localement.** Le document porte son identifiant Cloud. Tant que l'utilisateur n'est pas rattaché au poste, il n'apparaît pas dans les listes d'auteurs. Les règles « agir sur les siens » restent justes pour lui.
- **Devis.** L'opérateur ne voit plus le bouton de suppression de ses devis. C'est la règle du serveur ; changer la règle relève d'une décision métier.

## Verification

- `tests/unit/l8-tracabilite-et-secret-smtp.test.ts` (7 tests, nouveau) :
  - effacement SMTP : administrateur autorisé, journalisé, sans secret dans la réponse ; opérateur et absence de session refusés ;
  - journal : rétrogradation, promotion et désactivation tracées ; aucune mention de rôle sans changement ;
  - auteur inconnu : `null`.
- `tests/unit/foreign-key-and-editor-remediation.test.ts` attend désormais `null` au lieu d'un repli. Le test 1 de `continuous-audit-backend-resilience`, qui figeait le repli sur l'administrateur, attend désormais l'identifiant réel de l'auteur.
- Suite unitaire complète au 05/12/2026 : 714 tests, 710 réussis. Les 4 échecs sont antérieurs aux lots : alias `executeCopilotQueryAction`, `generic-placeholders`, `sessionTimeout`, « En retard (0) ».
- `npm run typecheck` (desktop) : 0 erreur. Suite unitaire complète : voir le rapport du lot.
