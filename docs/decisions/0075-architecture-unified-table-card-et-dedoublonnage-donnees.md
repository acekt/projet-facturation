# ADR-0075: Architecture Unified Table Card et Dédoublonnage des Données

## Status

Accepted

## Scope

- Area: Desktop UI / Table Architecture & Database Integrity
- Library or platform: React 19 / Next.js 16 / Tailwind CSS v4 / Better-SQLite3
- Installed version: React 19.x, Tailwind CSS 4.x
- Related files:
  - `packages/ui/src/components/data-table.tsx`
  - `packages/ui/src/components/table.tsx`
  - `packages/ui/src/components/search-bar.tsx`
  - `packages/ui/src/components/pagination-custom.tsx`
  - `apps/desktop/components/features/common/SortSelect.tsx`
  - `apps/desktop/components/pages/invoices.tsx`
  - `apps/desktop/components/pages/invoices/InvoiceFilterBar.tsx`
  - `apps/desktop/components/pages/quotes.tsx`
  - `apps/desktop/components/pages/credit-notes.tsx`
  - `apps/desktop/components/pages/clients.tsx`
  - `apps/desktop/components/pages/services.tsx`
  - `apps/desktop/components/pages/stock.tsx`
  - `apps/desktop/components/pages/users.tsx`
  - `apps/desktop/components/pages/users/UserTableRow.tsx`
  - `apps/desktop/components/pages/audit-logs.tsx`
  - `apps/desktop/components/pages/ledger.tsx`
  - `apps/desktop/data/database.sqlite`

## Documentation Source

- Context7 source: Context7 MCP Tailwind CSS layout composition, viewport locking & enterprise data-table ergonomics
- Official fallback source: https://developer.mozilla.org/en-US/docs/Web/CSS/overflow, https://www.sqlite.org/lang_select.html
- Date checked: 2026-11-13

## Context

L'application souffrait de disparités visuelles et d'anomalies de données :
1. **Fragmentation des barres d'outils et des tableaux** : la recherche et les sélecteurs de filtres/tri étaient séparés du tableau dans des conteneurs isolés, créant un grand espace blanc vide horizontal au milieu de l'écran et des ruptures visuelles avec des doubles bordures.
2. **Triplication et doublons résiduels dans SQLite** : 36 services au catalogue (au lieu de 12 uniques : 6 suivis en stock et 6 prestations), doublons de clients et suffixes résiduels `(Inactif)` dans la raison sociale.
3. **Pied de pagination et cellules étriquées** : barres de pagination flottantes avec bordures parasites et hauteurs de lignes de tableaux inégales.
4. **Hétérogénéité des KPIs de stock** : les 4 cartes KPIs de la Gestion de Stock différaient en typographie, alignement et sous-labels par rapport au gabarit unifié du Livre des Comptes (`ledger.tsx`).

## Decision

1. **Architecture « Unified Table Card »** :
   - Unification de l'ensemble des 8 pages tabulaires (`Factures`, `Devis`, `Avoirs`, `Clients`, `Services`, `Gestion de Stock`, `Utilisateurs`, `Journal d'Audit`) sur le modèle de carte unique du Livre des Comptes :
     `bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col flex-1 min-h-0 overflow-hidden`
   - Intégration de la barre d'outils (recherche fluide `flex-1 min-w-[240px]` + sélecteurs `h-10 rounded-xl`) dans le header de carte unifié :
     `p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0`
   - Corps du tableau défilant exclusivement en vertical (`flex-1 min-h-0 overflow-y-auto`) avec en-têtes de colonnes fixés en sticky (`top-0 z-10`) et padding vertical aéré standardisé à `px-4 py-3.5`.
   - Pied de carte intégrant la barre de pagination harmonisée sans double fond :
     `px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 shrink-0 flex items-center justify-between`
2. **Dédoublonnage SQLite et Verrouillage Canonique** :
   - Dédoublonnage strict de `services` pour conserver exactement **12 services** (6 en stock avec `trackStock = 1`, 6 prestations avec `trackStock = 0`) avec réassignation automatique des clés étrangères (`invoice_items`, `quote_items`, `credit_note_items`, `stock_movements`).
   - Nettoyage des raisons sociales de clients (`Chantier Naval du Gabon`, `Gabon Mining Services`) pour supprimer tout suffixe `(Inactif)`.
3. **Harmonisation des KPIs de Stock** :
   - Alignement des 4 cartes KPIs de `stock.tsx` sur le gabarit standard : label `text-[11px] font-bold uppercase tracking-wider text-muted-foreground`, montant en `text-2xl font-bold font-sans tabular-nums`, et sous-titre explicatif en `text-xs text-muted-foreground mt-0.5`.

## Consequences

- 100% des interfaces tabulaires présentent une ergonomie visuelle cohérente, respirante et déterministe.
- Élimination définitive des espaces blancs vides entre les filtres et les boutons d'action.
- Données SQLite parfaitement intègres : 12 services uniques et 18 clients uniques.

## Alternatives Considered

- Approche A : Conserver la barre de recherche dans un conteneur indépendant au-dessus de la carte du tableau — écarté car cela fragmentait l'espace vertical et laissait un bandeau blanc vide entre les filtres et le tableau.
- Approche B : Masquer les doublons par un simple `GROUP BY` dans les requêtes de repository — écarté car cela laissait la base SQLite encombrée d'enregistrements orphelins et faussait les compteurs d'onglets (`serviceCounts`, `clientCounts`).

## Risks

- Risk: Régression sur les tests unitaires attendant des sélecteurs de filtre spécifiques.
- Mitigation: Conservation de l'ensemble des `aria-label`, libellés d'options et triggers existants tout en les intégrant dans la carte unifiée.

## Verification

- Command: `node apps/desktop/scripts/clean-db-anomalies.js` (validation de 12 services et 18 clients).
- Quality check: `npm run quality:decisions` validé avec succès.
- Typecheck: `npx tsc --noEmit --project apps/desktop/tsconfig.json` (0 erreur).
