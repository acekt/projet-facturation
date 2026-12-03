# ADR-0080: Fluidification des Transitions et Animations 60 FPS du Tableau de Bord

## Status

Accepted

## Scope

- Area: Desktop / Analytics / Dashboard / UX Motion / Recharts / Framer Motion
- Library or platform: React 19, Next.js 16, Recharts 2.15, Framer Motion, Tailwind CSS
- Installed version: React 19.2.0, Next.js 16.4.3, Framer Motion 12.43.0, Recharts 2.15.0
- Related files:
  - `apps/desktop/components/dashboard/admin.tsx`
  - `apps/desktop/components/dashboard/DashboardRevenueChart.tsx`
  - `apps/desktop/lib/hooks/useAnimatedNumber.ts`
  - `apps/desktop/hooks/useAnimatedNumber.ts`
  - `apps/desktop/tests/unit/dashboard-executive-360.test.ts`

## Documentation Source

- Context7 source: `/recharts/recharts`, `/framer/motion`
- Official fallback source: https://recharts.org/en-US/api/Pie, https://motion.dev/docs/layout-animations
- Date checked: 2026-11-14

## Context

L'expérience visuelle du Tableau de Bord souffrait de transitions saccadées lors de la navigation entre périodes temporelles (`30 jours`, `Trimestre`, `Année`, `2023–2026`, `Personnalisé`) et modes d'affichage (`Flux Encaissés vs Dépenses` ↔ `Revenus Facturés`) :
1. **Sauts d'écran et latence perçue** : Lors d'un clic de filtre, le rechargement asynchrone créait un temps mort avant la mise à jour des éléments visuels.
2. **Destruction du Donut Modes de Paiement** : La présence d'une `key` dynamique composite sur `<Pie>` détruisait systématiquement le SVG dans le DOM, empêchant Recharts d'interpoler les angles des secteurs et provoquant un clignotement brutal.
3. **Absence d'interpolation numérique** : Les 6 cartes KPIs exécutives (`CA Encaissé`, `Trésorerie Nette`, `Créances`, `Devis`, `Stock`, `Prévision`), le taux de recouvrement et la légende passaient instantanément d'une valeur à l'autre sans continuité visuelle.
4. **Instabilité géométrique du graphique principal** : Le changement de mode et de période risquait de modifier brutalement les échelles de l'axe Y sans transition lissée.

## Decision

1. **Cache mémoire instantané par période (`admin.tsx`)** :
   - Mise en place d'un cache mémoire dédié `useRef<Record<string, DashboardMetricsResponse>>({})` indexé par `${period}-${customStartDate}-${customEndDate}`.
   - Restitution instantanée à 0 ms dès le clic sur une période déjà visitée, avec rafraîchissement silencieux en arrière-plan.
   - Préservation stricte des données existantes pendant le chargement initial pour éliminer tout flash blanc ou squelette intempestif.

2. **Contrôles segmentés glissants (Sliding Segmented Controls)** :
   - Ajout d'une pilule de sélection active propulsée par Framer Motion (`layoutId="activePeriodIndicator"` et `layoutId="activeChartModeIndicator"`).
   - Transition fluide par ressort amorti (`type: "spring", stiffness: 450, damping: 35`) glissant harmonieusement d'un onglet à l'autre.

3. **Hook universel d'interpolation numérique douce (`useAnimatedNumber`)** :
   - Création du hook `useAnimatedNumber(targetValue: number, duration = 420)`.
   - Utilisation de `requestAnimationFrame` avec courbe d'amorti `easeOutQuart` (`1 - (1 - t)^4`) cadencée à 60 FPS.
   - Application sur les 6 cartes KPIs financières, leurs sous-indicateurs (Entrées, Sorties, Atterrissage), le taux de recouvrement, le taux de conversion et les pourcentages de la légende des modes de paiement.
   - Préservation de la classe CSS `tabular-nums` pour éviter toute oscillation horizontale des caractères.

4. **Graphique principal organique sans écrasement d'axe Y (`DashboardRevenueChart.tsx`)** :
   - Enveloppe du graphique dans un `<motion.div key={`${period}-${chartMode}`} initial={{ opacity: 0.35, y: 4, scale: 0.995 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>`.
   - L'axe Y s'ajuste fidèlement aux seules séries visibles, sans fausser le domaine.
   - Dégradés verticaux SVG apaisants (`stopOpacity={0.22}` à `0.0`), points actifs au survol (`activeDot={{ r: 5, strokeWidth: 2 }}`), et curseur pointillé discret avec animation de tooltip à 150 ms.

5. **Morphing angulaire continu du Donut Modes de Paiement** :
   - Suppression définitive de la `key` destructive sur `<Pie>` et `<PieChart>`.
   - Stabilisation de la structure des données avec tri canonique (`CANONICAL_METHODS`) et identification stable par `<Cell key={entry.name} fill={entry.color} />`.
   - Configuration de `<Pie innerRadius="62%" outerRadius="85%" paddingAngle={3} cornerRadius={5} isAnimationActive={true} animationBegin={0} animationDuration={450} animationEasing="ease-out" />` assurant un morphing angulaire fluide et des extrémités arrondies ultra-modernes.

## Consequences

- L'interface du tableau de bord atteint un niveau de finition et de fluidité comparable aux standards Linear / Stripe.
- Les transitions d'onglets et de filtres s'exécutent en 0 ms sans latence perçue pour l'utilisateur.
- L'œil suit naturellement l'évolution des métriques grâce au défilement progressif amorti.
- Zéro régression TypeScript (`0 erreur`) et conformité totale avec l'écosystème React 19 / Recharts 2.15.

## Alternatives Considered

- Alternative 1 : Utiliser une librairie externe comme `react-countup`. Rejeté pour éviter d'alourdir le bundle et garantir une compatibilité parfaite avec React 19 et `requestAnimationFrame` natif.
- Alternative 2 : Conserver 3 balises `<Area>` permanentes avec `opacity: 0`. Rejeté formellement car cela fausse le calcul du domaine de l'axe Y et pollue l'infobulle Tooltip avec des valeurs nulles.

## Risks

- Risk : Comportement de `requestAnimationFrame` dans les environnements headless ou lors des tests unitaires SSR/Vitest.
- Mitigation : Détection préventive (`typeof window === "undefined" || typeof requestAnimationFrame === "undefined"`) avec retour synchrone immédiat de la valeur finale.

## Verification

- Command: `npx tsc --noEmit --project apps/desktop/tsconfig.json`
- Test: `npm --prefix apps/desktop test -- tests/unit/dashboard-executive-360.test.ts`
- Decision Check: `npm run quality:decisions`

