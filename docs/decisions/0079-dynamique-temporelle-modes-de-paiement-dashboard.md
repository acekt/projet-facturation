# ADR-0079: Dynamique Temporelle et Réactivité du Widget Modes de Paiement

## Status

Accepted

## Scope

- Area: Desktop / Analytics / Dashboard / SQL / Recharts / Finance
- Library or platform: React 19, Next.js 16, Recharts, SQLite, TypeScript
- Installed version: React 19.2.4, Next.js 16.0.7
- Related files:
  - `apps/desktop/lib/repositories/MetricsRepository.ts`
  - `apps/desktop/app/actions/dashboard.actions.ts`
  - `apps/desktop/components/dashboard/admin.tsx`
  - `apps/desktop/components/dashboard/DashboardRevenueChart.tsx`
  - `apps/desktop/components/dashboard/user.tsx`
  - `packages/database/src/types/index.ts`
  - `apps/desktop/lib/types/api.ts`
  - `apps/desktop/tests/unit/dashboard-executive-360.test.ts`

## Documentation Source

- Context7 source: `/recharts/recharts`, `/shadcn/ui`
- Official fallback source: https://recharts.org/en-US/api/PieChart, SQLite Date and Time Functions
- Date checked: 2026-11-13

## Context

Sur le Tableau de Bord, lors de la sélection d'une période temporelle (`30 jours`, `Trimestre`, `Année`, `2023–2026`, `Personnalisé`), les indicateurs globaux et le graphique de trésorerie se mettaient à jour, mais le widget Donut « Modes de Paiement » restait bloqué sur une distribution statique (`Virement (64%)`, `Chèque (17%)`, `Airtel Money (10%)`, `Moov Money (5%)`, `Espèces (4%)`).
Cette anomalie était causée par trois facteurs :
1. `MetricsRepository.getPaymentMethodDistribution` ignorait les filtres de date lorsque `customBounds` était indéfini (requêtant ainsi l'ensemble historique des encaissements sans clause temporelle).
2. La requête comptabilisait le nombre d'occurrences (`COUNT(*)`) plutôt que le montant réel encaissé en FCFA (`SUM(amount)`).
3. Le composant Donut Recharts ne possédait pas de `key` dynamique liée à la période active (`period`, `customStartDate`, `customEndDate`), empêchant le rafraîchissement animé des arcs lors des transitions de filtres.

## Decision

1. **Filtrage temporel strict dans `MetricsRepository.getPaymentMethodDistribution`** :
   - Application systématique de la clause de date correspondant au filtre actif :
     * `30 jours` : `p.date >= date('now', '-30 days')`
     * `Trimestre` : `p.date >= date('now', '-3 months')`
     * `Année` : `strftime('%Y', p.date) = strftime('%Y', 'now')`
     * `2023–2026` (`all`) : `1=1`
     * `Personnalisé` : `p.date >= ? AND p.date <= ?` avec bornes `[customBounds.start, customBounds.end]`.
   - Agrégation par somme des montants encaissés (`SUM(p.amount)`) sur les paiements validés, avec repli vers `ledger_entries` (`type = 'IN'`) si nécessaire.
   - Normalisation canonique des modes : `Virement`, `Chèque`, `Airtel Money`, `Moov Money`, `Espèces`.
   - Calcul des pourcentages par la méthode des plus forts restes (Hamilton) garantissant une somme strictement égale à 100 %.
2. **Réactivité et enrichissement visuel du Donut Recharts** :
   - Ajout d'une clé dynamique sur `<Pie key={`${period}-${customStartDate}-${customEndDate}`} ... />` forçant la ré-animation fluide des arcs à chaque changement de filtre.
   - Infobulle Tooltip enrichie affichant à la fois le montant réel en FCFA et le pourcentage : `{formatCurrency(amount)} ({pct}%)`.
   - Légende sous le Donut indiquant explicitement le pourcentage calculé pour chaque mode de paiement actif.
3. **Pré-chargement des métriques du trimestre dans `getInitialAppDataAction`** :
   - Ajout de `dashQuarterRes` dans le bootstrap unifié pour garantir une transition à 0ms vers l'onglet Trimestre.

## Consequences

- Le graphique Donut et sa légende reflètent fidèlement les montants et pourcentages de chaque période (`30 jours`, `Trimestre`, `Année`, `2023–2026`, `Personnalisé`).
- Les transitions entre filtres déclenchent une animation Recharts fluide sans rémanence des arcs précédents.
- Le modèle de typage `PaymentMethodDistribution` unifie les métriques côté client et serveur.

## Alternatives Considered

- Alternative 1 : Calculer la répartition côté client dans Zustand à partir de `state.payments`. Rejeté pour préserver la cohérence des calculs SQL serveur et alléger la mémoire du client Electron sur de larges historiques.
- Alternative 2 : Conserver une répartition basée sur le nombre de transactions (`COUNT`). Rejeté car les directions financières analysent les flux par volume monétaire encaissé (`SUM(amount)`).

## Risks

- Risk : Absence totale d'encaissements sur une période personnalisée très étroite (ex: 2 jours fériés).
- Mitigation : `MetricsRepository.getPaymentMethodDistribution` gère gracieusement le total à zéro en retournant une liste vide, et le composant affiche un message élégant « Aucun paiement enregistré ».

## Verification

- Command : `npm run quality:decisions` et `npx tsc --noEmit --project apps/desktop/tsconfig.json`
- Test : `npm --prefix apps/desktop test -- tests/unit/dashboard-executive-360.test.ts` (4/4 tests passés avec assertion sur la variation temporelle des modes de paiement).
- Manual check : Vérification du changement effectif des parts de Donut entre 30 jours, Trimestre, Année et 2023–2026.

