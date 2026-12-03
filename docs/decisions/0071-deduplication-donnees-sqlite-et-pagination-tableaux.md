# ADR-0071: Dédoublonnage SQLite, Intégrité Référentielle et Élimination des Lignes Coupées

## Status

Accepted

## Scope

- Area: Base de données SQLite locale (`database.sqlite`), Actions Serveur (`client.actions.ts`, `service.actions.ts`), Synchronisation Cloud (`CloudSyncService.ts`), Pagination et Hauteur des Lignes (`DataTable`, `Table`, `invoices.tsx`, `quotes.tsx`, `credit-notes.tsx`, `clients.tsx`, `services.tsx`, `users.tsx`, `stock.tsx`, `ledger.tsx`, `audit-logs.tsx`)
- Library or platform: SQLite / Better-SQLite3, React 19, Next.js 16, Tailwind CSS v4
- Related files:
  - `apps/desktop/data/database.sqlite`
  - `data/database.sqlite`
  - `apps/desktop/lib/sync/CloudSyncService.ts`
  - `apps/desktop/app/actions/client.actions.ts`
  - `apps/desktop/app/actions/service.actions.ts`
  - `packages/ui/src/components/data-table.tsx`
  - `packages/ui/src/components/table.tsx`
  - `apps/desktop/components/pages/stock.tsx`
  - `apps/desktop/components/pages/invoices.tsx`
  - `apps/desktop/components/pages/quotes.tsx`
  - `apps/desktop/components/pages/credit-notes.tsx`
  - `apps/desktop/components/pages/clients.tsx`
  - `apps/desktop/components/pages/services.tsx`
  - `apps/desktop/components/pages/users.tsx`
  - `apps/desktop/components/pages/audit-logs.tsx`
  - `apps/desktop/components/pages/ledger.tsx`

## Documentation Source

- Context7 source: `/sqlite/sqlite`, `/shadcn-ui/ui`
- Official fallback source: SQLite 3 Foreign Key Support & Upsert Documentation, Tailwind CSS v4 Layout Guidelines
- Date checked: 2026-11-13

## Context

À la suite de la refonte des tableaux et de multiples exécutions de seeding/synchronisation :
1. **Triplication des données** : Les tables `clients` (54 enregistrements au lieu de 18), `services` (36 enregistrements au lieu de 12) et `audit_logs` (1186 au lieu de ~400) ont accumulé des doublons stricts. De plus, les lignes de factures, devis et mouvements de stock faisaient référence à des identifiants slug canoniques (`srv-extincteur-co2-2kg`), brisant temporairement les clés étrangères lorsque les services portaient des UUID aléatoires.
2. **Lignes de tableau coupées en deux** : En affichage Tableau sur écran standard (1080p), la 6e ou 7e ligne était tronquée horizontalement par la limite de débordement du conteneur parent juste au-dessus de la barre de pagination `PAGE 1 SUR X`, en raison d'une pagination uniforme fixée à 9 ou 10 lignes par page (calibrée à l'origine pour la vue Grille de cartes 3x3) et d'une hauteur de cellule trop élevée (`py-3.5`).
3. **Visibilité de la gestion de stock** : Les 6 articles suivis en stock n'étaient pas tous visibles sur la première page sans défilement vertical à cause de la hauteur excessive des cartes KPI supérieures.

## Decision

1. **Dédoublonnage SQLite et Restauration Canonique des Clés Étrangères** :
   - Exécution d'une migration chirurgicale atomique réassignant les clés étrangères dépendantes (`invoices.clientId`, `quotes.clientId`, `credit_notes.clientId`, `invoice_items.serviceId`, `quote_items.serviceId`, `credit_note_items.serviceId`, `stock_movements.serviceId`) vers les identifiants canoniques normalisés (`LOWER(TRIM(name))`).
   - Élimination des doublons dans `clients` pour atteindre exactement 18 clients uniques (16 actifs, 2 inactifs).
   - Élimination des doublons dans `services` pour atteindre exactement 12 services uniques (6 équipements suivis en stock, 6 prestations de services).
   - Dédoublonnage d'`audit_logs` sur le triplet `(action, details, createdAt)` pour ramener le total à 401 entrées.
   - Validation stricte de `PRAGMA foreign_key_check` retournant 0 erreur.

2. **Verrous d'Unicité Applicatifs** :
   - Dans `CloudSyncService.ts`, ajout d'un contrôle pré-upsert : si un client ou un service entrant correspond par `LOWER(TRIM(name))` et `tenant_id` à une entrée existante, l'ID entrant est mappé vers l'ID local pour exécuter un `UPDATE` sans insertion dupliquée.
   - Dans `client.actions.ts` et `service.actions.ts`, vérification stricte d'unicité insensible à la casse et aux espaces (`LOWER(TRIM(name))`) avant toute création.

3. **Calibrage Ergonomique de la Pagination et des Hauteurs de Cellules** :
   - Ajustement du padding des cellules dans `DataTable` et `Table` de `py-3.5` à `py-2.5 px-3.5` (et `py-2` pour la gestion de stock).
   - Mise en place d'une pagination dynamique par vue (`viewFormat === "table" ? 7 : 9`) dans les 5 vues commerciales (`invoices.tsx`, `quotes.tsx`, `credit-notes.tsx`, `clients.tsx`, `services.tsx`).
   - Fixation à 7 lignes par page pour `users.tsx` et `audit-logs.tsx`, et 8 lignes pour `ledger.tsx`.
   - Optimisation des KPI de `stock.tsx` (padding `py-2.5 px-3.5`, `gap-3`) et seuil de pagination `ITEMS_PER_PAGE = 8`, garantissant l'affichage simultané des 6 articles suivis sur la page 1/1 sans aucune troncature ni scrollbar verticale.

## Risks

- **Risque de duplication lors d'une synchronisation Cloud ultérieure** : Éliminé par la réconciliation d'ID sur `lower(trim(name))` dans `CloudSyncService.ts`.
- **Risque de débordement sur les écrans à basse résolution** : Éliminé grâce à l'association d'un conteneur `overflow-y-auto pb-2` souple et d'un calibrage à 7 lignes par page.

## Verification

- `SELECT COUNT(*) FROM clients WHERE deletedAt IS NULL` === 18 (18 noms distincts).
- `SELECT COUNT(*) FROM services WHERE deletedAt IS NULL` === 12 (6 suivis en stock, 6 prestations, 12 noms distincts).
- `PRAGMA foreign_key_check` === 0 erreur.
- `npx tsc --noEmit --project apps/desktop/tsconfig.json` validé avec 0 erreur TypeScript.
- `npm run quality:decisions` validé avec 71 fiches conformes.
- Tests unitaires Vitest exécutés et validés à 100 % (27/27).

