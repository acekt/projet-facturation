# ADR-0074: Stabilisation Typographique Fintech et Éradication des Dépendances Externes

## Status

Accepted

## Scope

- Area: Desktop UI & PDF Printing / Typography & Formatting
- Library or platform: React 19 / Next.js 16 / Tailwind CSS v4 / Electron
- Installed version: React 19.x, Tailwind CSS 4.x
- Related files:
  - `packages/ui/src/styles/theme.css`
  - `packages/ui/src/components/data-table.tsx`
  - `packages/ui/src/components/table.tsx`
  - `packages/ui/src/components/kpi-card.tsx`
  - `packages/ui/src/lib/utils.ts`
  - `apps/desktop/app/globals.css`
  - `apps/desktop/components/document-a4.tsx`
  - `apps/desktop/components/features/document-a4/A4Header.tsx`
  - `apps/desktop/components/features/document-a4/A4FiscalSummary.tsx`
  - `apps/desktop/components/features/common/PageHeader.tsx`
  - `apps/desktop/components/dashboard/admin.tsx`
  - `apps/desktop/components/pages/stock.tsx`
  - `apps/desktop/components/pages/ledger/LedgerKPIs.tsx`
  - `apps/desktop/components/pages/users/UserTableRow.tsx`
  - `apps/desktop/lib/utils.ts`

## Documentation Source

- Context7 source: Context7 MCP Tailwind CSS font scaling, typography & font rendering best practices
- Official fallback source: https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric, https://developer.mozilla.org/en-US/docs/Web/CSS/text-rendering
- Date checked: 2026-11-13

## Context

L'application présentait plusieurs facteurs d'instabilité typographique et visuelle :
1. Dépendance réseau distante à Google Fonts (`fonts.googleapis.com`) dans `document-a4.tsx` provoquant des divergences typographiques et de pagination entre mode en ligne, hors-ligne et export PDF.
2. Tailles de texte arbitraires en demi-pixels (`text-[9.5px]`, `text-[10.5px]`, `text-[11.5px]`) créant un flou de rendu DirectWrite sur les affichages Windows 1080p.
3. Prolifération des graisses typographiques avec faux-gras synthétique (`font-extrabold` 800 et `font-black` 900) entraînant l'empâtement des glyphes sur Windows (`Segoe UI`, `Consolas`).
4. Dissonance visuelle entre les colonnes textes et chiffres (`font-mono` + `tracking-tight`), et variations de séparateurs de milliers.
5. Utilisation abusive de `uppercase` sur les entités métier (utilisateurs, clients, services) dégradant la fluidité de lecture.

## Decision

1. Suppression de tout `@import` Google Fonts et unification 100% locale :
   - Pile sans-serif : `'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif`
   - Pile mono : `'Cascadia Mono', 'Cascadia Code', 'Consolas', ui-monospace, monospace`
   - Activation globale sur `html, body` de `antialiased`, `text-rendering: optimizeLegibility`.
2. Échelle typographique stricte à 8 paliers entiers :
   - `9px` (`text-[9px]`) : Pied de page légal A4.
   - `10px` (`text-[10px]`) : Coordonnées bancaires A4, notes, sous-labels.
   - `11px` (`text-[11px]`) : En-têtes de tableaux et articles A4.
   - `12px` (`text-xs`) : Badges, `DateCell`, `ReferenceCell`.
   - `14px` (`text-sm`) : Corps de texte, inputs, boutons, `DataTableCell`, `AmountCell`.
   - `16px` (`text-base`) : `CardTitle`, sous-sections.
   - `18px` (`text-lg`) : `DialogTitle`, modales.
   - `24px` (`text-2xl`) : Valeurs KPIs et `PageHeader` (sans saut responsive `sm:text-3xl`).
3. Rationalisation des graisses à 4 poids stricts :
   - `400` (`font-normal`) : Textes descriptifs, dates (`DateCell`).
   - `500` (`font-medium`) : Navigation, boutons, cellules (`DataTableCell`).
   - `600` (`font-semibold`) : `ReferenceCell`, `CardTitle`, `DialogTitle`, `DataTableHead`.
   - `700` (`font-bold`) : `PageHeader`, `AmountCell`, KPIs, totaux TTC A4.
4. Harmonisation monétaire et chiffres :
   - Séparateur de milliers unifié en espace insécable fine `\u202F` dans `formatCurrency` et `formatNumberOnly`.
   - `AmountCell` et montants KPIs unifiés en `font-sans tabular-nums font-bold tracking-normal`.
   - `font-mono` réservé exclusivement aux références techniques (`ReferenceCell`, `IBAN`, `NIF`, `RCCM`).
5. Normalisation de la casse :
   - `uppercase tracking-wider` restreint aux `<th>`, labels de KPIs et titres officiels de documents.
   - Noms d'utilisateurs, services et clients restitués en casse naturelle fluide.

## Alternatives Considered

- Approche A : Conserver le téléchargement dynamique Google Fonts pour `Inter` — écarté car le modèle architectural est Offline-First et l'export PDF sous Electron doit être 100% autonome et déterministe.
- Approche B : Utiliser une police monospace pour tous les montants monétaires — écarté car cumuler `font-mono` et `tracking-tight` détériore l'alignement et brise l'harmonie avec les cellules textuelles adjacentes. L'usage de `font-sans tabular-nums` garantit un alignement au pixel près tout en préservant l'élégance de la police principale.

## Risks

- Risk: Régression visuelle sur les exports PDF A4 existants.
- Mitigation: Utilisation de hauteurs contraintes en pixels entiers et conservation stricte de la disposition en tableau pour l'impression A4.

## Verification

- Command: `npx tsc --noEmit --project apps/desktop/tsconfig.json` (0 erreur).
- Test: Suites de tests Vitest desktop exécutées avec succès (`tests/unit/share-document.test.ts`, `tests/unit/audit-remediation-lots-1-4.test.ts`, `tests/unit/desktop-phase1-correctif.test.ts`).

