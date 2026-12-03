# ADR-0081: Unification Stricte du Formatage des Dates (JJ/MM/AAAA) et du Tri Chronologique SQLite

## Status

Accepted

## Scope

- Area: Shared UI / Desktop / Date Utilities / A4 Documents / Cash Ledger / Stock Movements / Dashboard / Exports
- Library or platform: React 19, Next.js 16, Tailwind CSS, date-fns, better-sqlite3
- Installed version: React 19.2.0, Next.js 16.4.3, SQLite (better-sqlite3)
- Related files:
  - `packages/ui/src/lib/utils.ts`
  - `packages/ui/src/components/date-picker.tsx`
  - `apps/desktop/lib/utils.ts`
  - `apps/desktop/components/features/document-a4/A4Header.tsx`
  - `apps/desktop/components/features/document-a4/A4FiscalSummary.tsx`
  - `apps/desktop/components/pages/ledger.tsx`
  - `apps/desktop/components/pages/ledger/LedgerEntryDetailsDialog.tsx`
  - `apps/desktop/components/pages/ledger/LedgerEntryDialog.tsx`
  - `apps/desktop/components/pages/clients/ClientDetailsDialog.tsx`
  - `apps/desktop/components/pages/invoices/PaymentDialog.tsx`
  - `apps/desktop/app/actions/payment.actions.ts`
  - `apps/desktop/components/dashboard/admin.tsx`
  - `apps/desktop/components/features/export/DataExportModal.tsx`
  - `apps/desktop/lib/repositories/LedgerRepository.ts`
  - `apps/desktop/lib/repositories/StockRepository.ts`
  - `apps/desktop/tests/unit/date-unification.test.ts`

## Documentation Source

- Context7 source: `/date-fns/date-fns`
- Official fallback source: https://www.sqlite.org/lang_datefunc.html, https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat
- Date checked: 2026-11-14

## Context

Plusieurs disparités de gestion des dates existaient entre les couches UI, les éditeurs/modales et la persistance SQLite :
1. **Formats hétérogènes et doublons locaux** : `A4Header.tsx`, `ledger.tsx` et `admin.tsx` embarquaient des fonctions locales (`fmtDate`, `formatDateFr`, `formatDateFrShort`) tandis que `ClientDetailsDialog.tsx`, `LedgerEntryDetailsDialog.tsx` et `PaymentDialog.tsx` affichaient directement des dates ISO brutes (`YYYY-MM-DD`).
2. **Décalage de fuseau horaire autour de minuit (`Africa/Libreville`, UTC+1)** : L'usage direct de `new Date().toISOString().slice(0, 10)` calculait la date du jour en UTC (retournant la veille entre `00:00` et `00:59` heure locale de Libreville).
3. **Champs natifs `<input type="date">` dépendants de l'OS** : `admin.tsx` (période personnalisée) et `DataExportModal.tsx` rendaient `<input type="date">`, susceptible d'afficher `MM/DD/YYYY` sur un système Windows en anglais au lieu de `JJ/MM/AAAA`.
4. **Tri chronologique SQLite vulnérable aux séparateurs `'T'` vs `' '`** : `StockRepository.ts` et `LedgerRepository.ts` utilisaient un tri lexicographique brut `ORDER BY createdAt DESC`, plaçant à tort un timestamp ISO `'2026-11-05T03:43:19Z'` au-dessus de `'2026-11-05 08:21:04'` (car ASCII `'T' > ' '`).
5. **Références auto-générées et recherche Livre de Caisse** : Les préfixes `REG-`/`REC-`/`DEP-` utilisaient `YYYYMMDD` ou UTC, et la recherche plein texte du Livre de Caisse ne convertissait pas systématiquement une saisie `JJ/MM/AAAA` vers `YYYY-MM-DD`.

## Decision

1. **Source Unique de Vérité (`@workspace/ui/lib/utils` réexporté par `@/lib/utils`)** :
   - Centralisation de `getLocalTodayIso(d?: Date)`, `formatDate(input?: string | Date | null)` et `parseDateInputToIso(input?: string | Date | null)`.
   - `getLocalTodayIso` s'appuie sur `Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Libreville' })` pour extraire `YYYY-MM-DD` sans dérive UTC.
   - `formatDate` découpe directement `YYYY-MM-DD*` en `JJ/MM/AAAA` sans instanciation `Date` sensible au fuseau et garantit l'affichage `JJ/MM/AAAA` partout.
   - `parseDateInputToIso` normalise `JJ/MM/AAAA`, `YYYY-MM-DD*` et `Date` vers le format pivot interne `YYYY-MM-DD`.
   - `DatePicker` normalise désormais sa prop `value` via `parseDateInputToIso`.

2. **Éradication complète de `<input type="date">` et des formateurs ad hoc** :
   - Remplacement des 4 champs `<input type="date">` (`admin.tsx` et `DataExportModal.tsx`) par le composant unifié `<DatePicker>` affichant strictement `dd/MM/yyyy`.
   - Suppression de `fmtDate`, `formatDateFr` et `formatDateFrShort` au profit de `formatDate` et `getLocalTodayIso`.
   - Harmonisation des générateurs de références `REG-JJMMAAAA-XXXX`, `REC-JJMMAAAA-XXXX` et `DEP-JJMMAAAA-XXXX` dans `PaymentDialog.tsx`, `payment.actions.ts` et `LedgerEntryDialog.tsx`.
   - Ajustement du nettoyage de suffixe `cleanRef` dans `ledger.tsx` sur `/(\/\d{4})-[0-9A-Fa-f]{4}$/i` pour ne jamais tronquer `-XXXX` d'une référence `REG-JJMMAAAA-XXXX`.

3. **Normalisation des requêtes SQLite (`LedgerRepository.ts`, `StockRepository.ts`)** :
   - Application systématique du tri `datetime(replace(createdAt, 'T', ' ')) DESC, rowid DESC`.
   - Écriture explicite de `createdAt` et `updatedAt` ISO dans `StockRepository.recordStockMovement`.
   - Support trimmé + conversion explicite `JJ/MM/AAAA` ↔ `YYYY-MM-DD` dans les requêtes de recherche de `LedgerRepository`.

## Consequences

- Parité à 100 % sur l'affichage et la saisie utilisateur au format `JJ/MM/AAAA` (documents A4, tableaux, modales de détails, calendrier, exports, dashboard).
- Conservation stricte de `YYYY-MM-DD` en base SQLite pour préserver le tri et les requêtes d'intervalles (`BETWEEN`), sans migration destructive.
- Suppression de toute dérive de date autour de minuit (`UTC+1` Libreville) et du bug de tri ASCII `'T'` vs `' '`.

## Alternatives Considered

- Stocker `JJ/MM/AAAA` directement en base SQLite : Rejeté car cela casserait le tri lexicographique/temporel `BETWEEN` et `ORDER BY date`, ainsi que les index SQL existants et la réplication PowerSync.
- Conserver les fonctions locales dans chaque page : Rejeté pour éviter les divergences futures entre A4, Livre de Caisse, Dashboard et Export.

## Risks

- Risk : Données historiques ou mocks injectant `'JJ/MM/AAAA'` dans `DatePicker` ou dans les générateurs de référence.
- Mitigation : Normalisation défensive systématique par `parseDateInputToIso` à l'entrée de `DatePicker`, `formatDate` et des générateurs de référence.

## Verification

- Command: `npx tsc --noEmit --project apps/desktop/tsconfig.json`
- Governance: `npm run quality:decisions`
- Tests: `npm --prefix apps/desktop test -- tests/unit/date-unification.test.ts tests/unit/document-a4-single-page-and-logo.test.tsx tests/unit/account-ledger.test.ts tests/unit/dashboard-executive-360.test.ts tests/unit/audit-sorting-formatting.test.ts`

