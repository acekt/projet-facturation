# ADR-0073: Viewport-Locked Table Architecture and Whitespace Elimination

## Status

Accepted

## Scope

- Area: Desktop UI / Table Layout & Spacing
- Library or platform: React 19 / Next.js 16 / Tailwind CSS v4 / Electron
- Installed version: React 19.x, Tailwind CSS 4.x
- Related files:
  - `packages/ui/src/components/data-table.tsx`
  - `packages/ui/src/components/table.tsx`
  - `packages/ui/src/components/pagination-custom.tsx`
  - `apps/desktop/components/pages/clients.tsx`
  - `apps/desktop/components/pages/services.tsx`
  - `apps/desktop/components/pages/stock.tsx`
  - `apps/desktop/components/pages/users.tsx`
  - `apps/desktop/components/pages/audit-logs.tsx`
  - `apps/desktop/components/pages/ledger.tsx`
  - `apps/desktop/components/pages/ledger/LedgerKPIs.tsx`
  - `apps/desktop/components/pages/invoices.tsx`
  - `apps/desktop/components/pages/quotes.tsx`
  - `apps/desktop/components/pages/credit-notes.tsx`

## Documentation Source

- Context7 source: Context7 MCP Tailwind CSS layout & table positioning guides
- Official fallback source: https://tailwindcss.com/docs/overflow, https://developer.mozilla.org/en-US/docs/Web/CSS/position#sticky
- Date checked: 2026-11-13

## Context

Sur les 9 vues tabulaires de l'application desktop, plusieurs problèmes ergonomiques majeurs avaient été identifiés :
1. Un bandeau blanc parasite de 24px à 32px en haut des tableaux causé par le conteneur Card (`py-6 gap-6`).
2. Des en-têtes de tableaux qui scrolaient hors du champ de vision au lieu de rester figés.
3. Des conteneurs intermédiaires avec `overflow-y-auto` et des paddings cumulatifs créant un scroll de page globale au lieu de contraindre le défilement au seul `<tbody>`.
4. Sur `clients.tsx` et `services.tsx`, une fragmentation sur 2 lignes horizontales des champs de recherche et des menus de filtrage avec un grand vide au centre.
5. Sur `audit-logs.tsx`, un en-tête redondant (`ShieldCheck` + titre) augmentant la charge cognitive.
6. Sur `stock.tsx` et `ledger.tsx`, des cartes KPI trop hautes réduisant la visibilité directe des lignes tabulaires.

## Decision

1. Réarchitecture de `DataTable` (`data-table.tsx`) et `Table` (`table.tsx`) :
   - Suppression du wrapper `Card` à padding fixe pour un conteneur carte contraint en hauteur : `flex flex-col flex-1 min-h-0 overflow-hidden rounded-xl border border-slate-200/80 bg-white dark:bg-slate-900 shadow-xs`.
   - Scrollable interne : `flex-1 min-h-0 overflow-y-auto overflow-x-auto overscroll-contain relative`.
   - En-tête `DataTableHead` / `TableHeader` : `sticky top-0 z-20 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 shadow-[0_1px_0_0_rgba(226,232,240,1)] text-[11px] font-bold uppercase tracking-wider text-slate-500`.
2. Architecture « Viewport-Locked » sur les 9 pages :
   - Conteneur haut : `shrink-0` fixe.
   - Conteneur tableau : `flex-1 min-h-0 flex flex-col overflow-hidden`.
   - Conteneur pagination : `shrink-0 pt-2 pb-1 border-t border-slate-200/60 bg-background`.
3. Fusion compacte en 1 seule ligne horizontale des filtres sur `clients.tsx` et `services.tsx`.
4. Élimination du bandeau interne redondant sur `audit-logs.tsx`.
5. Compactage vertical des KPIs sur `stock.tsx` (visibilité directe des 6 articles en stock) et `ledger.tsx` (7 à 8 lignes visibles).
6. Compactage des bannières RBAC sur `users.tsx`.

## Alternatives Considered

- Approche A : Conserver `Card` avec `p-0 py-0` — écarté car le composant `Card` de shadcn injecte `gap-6` et `py-6` difficilement neutralisables de façon pérenne.
- Approche B : Laisser le conteneur principal de page gérer le scroll vertical — écarté car cela fait disparaître les en-têtes de colonnes et la barre de pagination lors du défilement.

## Risks

- Risk: Régression sur les formats de vue bloc (cartes) et liste horizontale.
- Mitigation: Vérification que les conteneurs des vues grille/bloc disposent de leur propre `overflow-y-auto`.

## Verification

- Command: `npx tsc --noEmit --project apps/desktop/tsconfig.json` (0 erreur)
- Test: `npm --workspace=facturier-desktop run test tests/unit/components/pages/clients.test.tsx tests/unit/components/pages/services.test.tsx tests/unit/components/pages/invoices.test.tsx tests/unit/components/pages/users.test.tsx tests/unit/stock-management.test.ts tests/unit/account-ledger.test.ts tests/unit/ledger-ui-wiring.test.ts` (23/23 tests passés)
- Manual check: Inspection visuelle du comportement sticky du thead et de l'ancrage de la pagination.
