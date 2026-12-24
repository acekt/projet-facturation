# ADR-0102: Chasse aux bugs du 24/12 — numérotation recalée, atterrissage stable, écrans corrigés

## Status

Accepted

## Scope

- Area: Desktop. Concerne la numérotation des documents, les prévisions de trésorerie du tableau de bord, les badges de statut, les journaux de `next dev`, l'en-tête du Copilot, la barre de recherche, les contrastes en mode sombre et la modale utilisateur.
- Library or platform: Next.js 16.4.3 (`next.config.mjs`, actions serveur), React 19, better-sqlite3, Tailwind CSS 4
- Installed version: Next.js 16.4.3
- Related files:
  - `apps/desktop/lib/api/numbering.ts` : `getNextNumber` recalé, `peekNextNumber` nouveau
  - `apps/desktop/app/actions/invoice.actions.ts` : `getProvisionalInvoiceNumber`, nouveau
  - `apps/desktop/components/pages/invoice-editor.tsx` : le « N° prévisionnel » vient du serveur
  - `apps/desktop/lib/utils/action-error.ts` : traduction du conflit d'unicité SQLite
  - `packages/ui/src/components/status-badge.tsx` : variante `invoice-cancelled`, prise en compte des avoirs, classes `dark:`
  - `apps/desktop/app/actions/dashboard.actions.ts` et `apps/desktop/lib/repositories/MetricsRepository.ts` : atterrissage et `monthsSpanned`
  - `apps/desktop/next.config.mjs` : `logging.serverFunctions: false`
  - `apps/desktop/components/ai/FacturierCopilotDrawer.tsx`, `apps/desktop/components/pages/user-editor.tsx`, `packages/ui/src/components/search-bar.tsx`, `packages/ui/src/styles/theme.css`
  - Test : `apps/desktop/tests/unit/chasse-bugs-2026-12-24.test.ts` (nouveau)

## Documentation Source

- Context7 source : non utilisé.
- Official fallback source : `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/logging.md` (option `serverFunctions`).
- Date checked: 2026-12-24

## Context

Des bugs ont été trouvés en utilisant l'application réelle, sur une copie de la base de développement :

- **B3 (bloquant)** : l'émission d'une facture échouait sur `UNIQUE constraint failed: invoices.number`. Le compteur `sequences.invoice` valait 66, alors que `FAC-067` existait déjà (facture supprimée logiquement, mais son numéro reste unique). L'erreur annulait la transaction, donc le compteur restait bloqué. La conversion devis → facture échouait aussi. De son côté, l'éditeur annonçait un « N° prévisionnel » calculé dans le navigateur, sans compter les factures supprimées.
- **B1** : dans la liste des avoirs, une facture annulée par avoir s'affichait « Non payé — Reste : 0 FCFA ».
- **B2** : l'« Atterrissage » à 30 jours partait de la trésorerie de la *période filtrée*. Il changeait donc avec le filtre (−1,1 M, +7,9 M ou +48 M). Par ailleurs, faute de dépense sur 90 jours, la moyenne mensuelle prenait le total de toutes les dépenses.
- **B4** : `next dev` journalisait les arguments des actions serveur, dont le mot de passe de `loginUser` en clair.
- **B5** : sans clé IA, le Copilot affichait « Assistant Financier Connecté ».
- **B6** : les icônes liste/grille de la barre de recherche débordaient sur le filtre de statut.
- **B7** : en mode sombre, la couleur primaire `#003399` n'avait qu'un contraste de 1,8:1 sur le fond. Des badges n'avaient pas de variante sombre.
- **B8** : la modale de création d'un opérateur affichait « Utilisateur Standard ».

## Decision

- **Numérotation** : le numéro candidat est vérifié dans la table du type (`invoices`, `quotes`, `credit_notes`), lignes supprimées comprises. S'il est déjà pris, il est sauté et le compteur se recale sur le numéro attribué. On ne réutilise jamais un numéro existant, et on n'en saute que si nécessaire : la série reste continue tant que le compteur est juste. Le garde-fou contre la réouverture d'une année close est conservé.
- **Aperçu du numéro** : `peekNextNumber` fait le même calcul sans écrire dans le compteur. L'action `getProvisionalInvoiceNumber` (session et droit `createInvoice` requis) le fournit à l'éditeur. Si l'appel échoue, l'éditeur revient au calcul local.
- **Message d'erreur** : un conflit d'unicité sur un numéro est traduit en message clair, qui invite à réessayer.
- **Badge** : une facture `CANCELLED`, ou entièrement couverte par avoir sans aucun encaissement, est « Annulée (Avoir) ». Les avoirs comptent dans le montant couvert, comme dans `getPaymentBadge` de la liste des factures.
- **Atterrissage** : il part de la trésorerie cumulée, quelle que soit la période (`getLedgerSummary` sans filtre de date), comme le fait déjà le Copilot. Faute de dépense sur 90 jours, la moyenne divise le total par le nombre de mois réellement couverts (`monthsSpanned`). Les échéances à 30 jours sont comparées en date locale.
- **Journaux de dev** : `logging.serverFunctions: false`. Plus aucun argument d'action serveur dans le terminal.
- **Écrans** :
  - le Copilot affiche « Service IA non configuré » quand la clé est absente ;
  - le champ de recherche peut rétrécir, mais le sélecteur d'affichage non ;
  - en mode sombre, la couleur primaire passe à `#3b6ef0` (environ 4,5:1 sur le fond comme avec du texte blanc), et les badges reçoivent leurs classes `dark:` ;
  - la modale indique « Opérateur ».
- Les documents A4/PDF utilisent `brand-primary`, une valeur fixe : ils ne changent pas.

## Alternatives Considered

- Corriger seulement la base de dev (remettre la séquence à 67) : écarté. Tout compteur en retard, après une restauration, un script de seed ou une synchronisation, bloquerait de nouveau l'émission.
- Recalculer le compteur au démarrage à partir du `MAX` des numéros : écarté. Il faudrait analyser des formats de numéros variables (préfixe de poste, code société), et cela ne protège pas d'une désynchronisation en cours d'exécution.
- Garder l'aperçu calculé dans le navigateur, en ajoutant les factures supprimées : écarté. Le navigateur ne voit pas les numéros des autres utilisateurs ni ceux qui sont hors de son périmètre.

## Risks

- Risk : un numéro sauté crée un trou dans la série fiscale.
  - Mitigation : un trou n'apparaît que si le compteur était déjà en retard sur la table. Le numéro sauté existe donc déjà, et la série effectivement émise reste sans doublon.
- Risk : l'aperçu peut ne plus être juste si un autre document est émis entre-temps.
  - Mitigation : le numéro définitif est attribué dans la transaction d'émission. L'aperçu se recalcule dès que la liste des factures change.
- Risk : la nouvelle couleur primaire sombre modifie l'apparence des boutons.
  - Mitigation : le mode clair est inchangé, et le texte blanc garde environ 4,5:1 sur les boutons.

## Verification

- Command : `npx vitest run tests/unit/chasse-bugs-2026-12-24.test.ts` (15 tests), puis les 23 suites voisines (numérotation, badges, tableau de bord, Copilot, droits) : 295 tests au vert. `tsc --noEmit` passe sans erreur.
- Test : `apps/desktop/tests/unit/chasse-bugs-2026-12-24.test.ts`
- Manual check : la skill `run-desktop` sur une copie de la base de développement. Vérifier :
  - l'émission en `FAC-068` ;
  - le badge « Annulée (Avoir) » ;
  - un atterrissage identique quelle que soit la période ;
  - aucune ligne `loginUser(` dans `next-dev.log` ;
  - l'en-tête du Copilot quand la clé IA est absente ;
  - les captures en mode sombre.
