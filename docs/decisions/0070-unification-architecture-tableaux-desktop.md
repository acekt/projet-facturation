# ADR-0070: Unification de l'Architecture des Tableaux et Ergonomie Cognitive Fintech

## Status

Accepted

## Scope

- Area: Primitives UI partagées (`DataTable`, `Table`), Pages principales Desktop (`CreditNoteViews`, `stock`, `users`, `ledger`, `audit-logs`), Modales de détails (`InvoiceDetailsDialog`, `QuoteDetailsDialog`, `CreditNoteDetailsDialog`, `StockHistoryDialog`)
- Library or platform: React 19.2.0, Next.js 16.0.0, Tailwind CSS v4, WAI-ARIA
- Related files:
  - `packages/ui/src/components/data-table.tsx`
  - `packages/ui/src/components/table.tsx`
  - `apps/desktop/components/features/credit-notes/CreditNoteViews.tsx`
  - `apps/desktop/components/pages/stock.tsx`
  - `apps/desktop/components/pages/users.tsx`
  - `apps/desktop/components/pages/users/UserTableRow.tsx`
  - `apps/desktop/components/pages/ledger.tsx`
  - `apps/desktop/components/pages/audit-logs.tsx`
  - `apps/desktop/components/pages/invoices/InvoiceDetailsDialog.tsx`
  - `apps/desktop/components/pages/quotes/QuoteDetailsDialog.tsx`
  - `apps/desktop/components/features/credit-notes/CreditNoteDetailsDialog.tsx`
  - `apps/desktop/components/pages/stock/StockHistoryDialog.tsx`

## Documentation Source

- Context7 source: `/shadcn-ui/ui`, `/tailwindlabs/tailwindcss.com`
- Official fallback source: W3C WAI-ARIA Authoring Practices Guide (APG) - Table Design Pattern, Tailwind CSS v4 Reference (tabular-nums, backdrop-filter, overscroll-contain)
- Date checked: 2026-11-12

## Context

Une dispersion architecturale importante a été constatée au niveau de l'affichage tabulaire dans `apps/desktop` :
1. Plusieurs vues et modales utilisaient des balises HTML natives (`<table>`, `<thead>`, `<tbody>`, `<tr>`, `<th>`, `<td>`) avec des styles disparates, des bordures inconsistantes et des en-têtes non fixés au scroll.
2. Alignements financiers et charge cognitive : les montants monétaires (en FCFA), les quantités de stock et les références de pièces présentaient des largeurs variables de chiffres à cause de polices sans chasse numérique fixe (`tabular-nums`), induisant un scintillement visuel et des difficultés d'alignement vertical des unités et séparateurs de milliers.
3. Colonnes coupées : dans le Livre des Comptes (`ledger.tsx`), les 8 colonnes d'information saturaient la largeur disponible et risquaient de tronquer la colonne monétaire et les actions sur les écrans intermédiaires.
4. Nécessité absolue de préserver l'intégrité des tableaux d'impression A4 (`document-a4.tsx`, `printable-document.tsx`, `A4ItemsTable.tsx`) et la grille d'édition (`EditorItemsTable.tsx`), tout en maintenant la rétrocompatibilité stricte avec les mocks de tests unitaires (`invoices.test.tsx`, `users.test.tsx`).

## Decision

1. **Renforcement des Primitives Partagées (`packages/ui`)** :
   - `packages/ui/src/components/data-table.tsx` :
     - Ajout des sous-composants spécialisés : `AmountCell` (avec `text-right font-mono tabular-nums font-semibold tracking-tight whitespace-nowrap`), `ReferenceCell` (`whitespace-nowrap font-mono text-xs tabular-nums text-foreground`), `DateCell` (`whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground`) et `TruncatedTextCell` (`min-w-[140px] max-w-[260px] line-clamp-2 leading-snug break-words` avec attribut natif `title` au survol).
     - Standardisation des en-têtes (`DataTableHead`) avec fond semi-transparent et flou léger (`bg-slate-50/90 dark:bg-slate-900/90 backdrop-blur-xs border-b border-slate-200/80 sticky top-0 z-10`), typographie `text-[11px] font-bold uppercase tracking-wider text-slate-500` et accessibilité (`scope="col"` par défaut).
     - Confort visuel sur les lignes (`DataTableRow`) avec transition douce au survol (`hover:bg-blue-50/40 dark:hover:bg-slate-800/50 transition-colors duration-150`) et padding optimisé (`px-3.5 py-3`).
     - Conteneur défilant externe avec gestion propre du défilement (`overflow-x-auto overscroll-x-contain`).
   - `packages/ui/src/components/table.tsx` :
     - Harmonisation des styles de `TableHead`, `TableRow` et `TableCell` pour refléter la même rigueur cognitive fintech tout en préservant l'API Shadcn UI standard.

2. **Migration des Pages Principales Desktop** :
   - `CreditNoteViews.tsx` : Migration intégrale de la vue tableau native vers `DataTable` avec utilisation de `ReferenceCell`, `TruncatedTextCell`, `AmountCell`, `DateCell` et `ActionsCell`.
   - `stock.tsx` : Remplacement du tableau HTML par `DataTable` avec intégration d'une colonne Prix unitaire et Valorisation en `AmountCell`, et alignement tabulaire des quantités physiques et seuils d'alerte.
   - `users.tsx` & `UserTableRow.tsx` : Unification autour de la primitive `@workspace/ui/components/table` (`Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell`), avec sécurisation défensive de `useStore.getState()` pour les mocks de test.
   - `ledger.tsx` & `audit-logs.tsx` : Intégration harmonieuse des cellules typées (`DateCell`, `ReferenceCell`, `TruncatedTextCell`, `AmountCell`, `ActionsCell`), recalibrage des largeurs minimales/maximales pour que l'ensemble des 8 colonnes financières tiennent sans débordement ni troncature du montant (`+535 500 FCFA`).

3. **Harmonisation des Modales de Détails** :
   - `InvoiceDetailsDialog.tsx` (règlements, avoirs imputés, prestations), `QuoteDetailsDialog.tsx` (lignes de devis), `CreditNoteDetailsDialog.tsx` (lignes d'avoir) et `StockHistoryDialog.tsx` (historique des mouvements de stock) migrés vers `@workspace/ui/components/table` avec en-têtes `sticky top-0 bg-slate-50` et alignements monétaires stricts `font-mono tabular-nums text-right`.

## Risks

- **Risque de régression sur les impressions PDF/A4** : Écarté car les fichiers d'impression (`document-a4.tsx`, `printable-document.tsx`, `A4ItemsTable.tsx`) et la grille d'édition (`EditorItemsTable.tsx`) sont demeurés strictement intacts.
- **Risque de régression sur les mocks de tests unitaires** : Écarté grâce à la conformité exacte des signatures d'import `@workspace/ui/components/data-table` et `@workspace/ui/components/table` et au blindage de `useStore.getState()`.

## Verification

- `npx tsc --noEmit --project apps/desktop/tsconfig.json` validé avec 0 erreur TypeScript.
- `node scripts/check-decision-records.js` (`npm run quality:decisions`) validé avec succès.
- Suite complète de tests unitaires Vitest exécutée et validée à 100 % :
  - `tests/unit/components/pages/invoices.test.tsx`
  - `tests/unit/components/pages/users.test.tsx`
  - `tests/unit/components/pages/clients.test.tsx`
  - `tests/unit/components/pages/services.test.tsx`
  - `tests/unit/account-ledger.test.ts`
  - `tests/unit/stock-management.test.ts`
  - `tests/unit/ledger-ui-wiring.test.ts`
  - `tests/unit/components/pages/document-filters-and-sort.test.tsx`
  - `tests/unit/generic-placeholders.test.ts`

