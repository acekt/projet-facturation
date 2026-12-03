# ADR-0078: Recentrage Dialog Radix, Design Toast Sonner, Optimisation Courbe Trimestre & Formatage KPI Dashboard

## Status

Accepted

## Scope

- Area: Desktop / UI / UX / Dashboard / Notifications / Design System
- Library or platform: React 19, Next.js 16, Tailwind CSS, Radix UI Dialog, Sonner, Recharts, SQLite
- Installed version: React 19.2.4, Next.js 16.0.7
- Related files:
  - `apps/desktop/components/features/common/DocumentSuccessModal.tsx`
  - `apps/desktop/components/features/common/CreationSuccessModal.tsx`
  - `apps/desktop/components/providers.tsx`
  - `apps/desktop/app/globals.css`
  - `apps/desktop/components/pages/quotes.tsx`
  - `apps/desktop/app/actions/dashboard.actions.ts`
  - `apps/desktop/components/dashboard/admin.tsx`
  - `apps/desktop/lib/utils.ts`
  - `packages/database/src/types/index.ts`
  - `apps/desktop/components/pages/invoice-editor.tsx`
  - `apps/desktop/components/pages/quote-editor.tsx`
  - `apps/desktop/data/database.sqlite`

## Documentation Source

- Context7 source: `/shadcn/ui/components/dialog`, `/sonner`
- Official fallback source: https://sonner.emilkowal.ski, https://www.radix-ui.com/primitives/docs/components/dialog
- Date checked: 2026-11-13

## Context

Quatre anomalies visuelles et ergonomiques ont été constatées après la phase de tests :
1. **Modale `DocumentSuccessModal` coupée en bas d'écran** : En appliquant la classe `relative` sur `DialogContent`, Tailwind merge remplaçait la classe `fixed` intrinsèque du composant Radix (`@workspace/ui/components/dialog.tsx`), envoyant la modale en bas du flux DOM sous la fenêtre.
2. **Toast Sonner non conforme visuellement** : La croix de fermeture `×` apparaissait à gauche de l'en-tête toast (car injectée en premier enfant dans le flex-row), et l'icône verte par défaut affichait un cercle évidé au lieu d'une pastille ronde pleine verte avec une coche blanche `✓`. De plus, la conversion d'un devis en facture déclenchait un double feedback (toast redondant + ouverture de `DocumentSuccessModal`).
3. **Courbe de chiffre d'affaires sur le filtre « Trimestre » dégradée** : La vue `quarter` ne générait que 2 points mensuels civils (`Oct` et `Nov`), traçant une ligne droite simpliste sans granularité.
4. **Montant du KPI « Devis en attente » illisible** : Le libellé `2396900 FCFA TTC` sous la carte KPI était condensé sans espaces visibles en raison de la classe `tracking-tighter` et de l'espace insécable fin `\u202F`.
5. **Données résiduelles de test en base SQLite** : La facture de test `FAC-067/GM/2026`, un mouvement de stock orphelin, le statut du devis `DEV-048/GM/2026` et le stock de BAES devaient être remis dans leur état initial propre.

## Decision

1. **Recentrage absolu de la modale de succès** :
   - Suppression du `relative` sur `DialogContent`. `DialogContent` conserve ses classes de centrage strictes `fixed left-[50%] top-[50%] z-50 -translate-x-1/2 -translate-y-1/2`.
   - Création d'une `div` interne `relative p-6 pt-7` encapsulant la barre de défilement temporelle 5s en `absolute top-0 left-0 right-0 h-1.5 bg-slate-100` et les détails du document.
2. **Alignement du Toast Sonner & Suppression de la double notification** :
   - Positionnement absolu forcé du bouton de fermeture : `[data-close-button] { position: absolute !important; right: 0.75rem !important; left: auto !important; top: 50% !important; transform: translateY(-50%) !important; }`.
   - Pastille circulaire verte `#16a34a` de 24px avec `Check` Lucide stroke-[3] injectée via les props `icons` du composant `Toaster` dans `providers.tsx`.
   - Suppression de l'appel `toast.success` redondant lors de la conversion de devis dans `quotes.tsx`.
3. **Granularité hebdomadaire pour le graphique trimestriel & Formatage KPI** :
   - Découpage de la période `quarter` en 12 points hebdomadaires (84 jours) réguliers pour restituer une dynamique fluide.
   - Suppression de `tracking-tighter` sur le sous-titre de la carte KPI `DEVIS EN ATTENTE` dans `admin.tsx` et utilisation d'espaces standards dans `formatNumberOnly`.
   - Ajout de `pendingQuotesAmount` dans `IDashboardMetrics` (`packages/database/src/types/index.ts`).
4. **Nettoyage transactionnel de la base SQLite** :
   - Suppression de la facture `FAC-067/GM/2026` et de ses lignes.
   - Suppression du mouvement de stock erroné de 33 unités.
   - Restauration du devis `DEV-048/GM/2026` à `'EN_ATTENTE'`.
   - Restauration du stock de `Bloc Autonome d'Éclairage de Sécurité (BAES) LED` à `35`.
   - Réalignement du compteur de séquence `invoice` (2026) à `65`.

## Consequences

- La modale de succès s'affiche toujours parfaitement centrée au pixel près sur n'importe quelle résolution d'écran.
- Les toasts Sonner sont conformes au design system, avec leur croix fermoir à l'extrême droite et une pastille verte contrastée.
- Le graphique du Dashboard offre une vue trimestrielle détaillée et le KPI des devis en attente est parfaitement lisible.
- La base SQLite est intègre et conforme pour la suite des opérations.

## Alternatives Considered

- Alternative 1 : Utiliser une structure de modale custom sans Radix UI Dialog. Rejeté pour conserver l'accessibilité ARIA, le piégeage du focus clavier et la cohérence avec le reste de l'application.
- Alternative 2 : Conserver l'agrégation mensuelle sur 3 mois civils pour la courbe trimestrielle. Rejeté car 2 ou 3 points ne suffisent pas à former une courbe de tendance expressive.

## Risks

- Risk : Décalage de la barre de progression temporelle en cas de redimensionnement de la fenêtre pendant les 5 secondes d'affichage de la modale.
- Mitigation : La barre de progression est ancrée en `absolute top-0 left-0 right-0` sur le conteneur `relative` de la modale, suivant automatiquement toute variation de géométrie sans déborder.

## Verification

- Command : `npm run quality:decisions` et `npx tsc --noEmit --project apps/desktop/tsconfig.json`
- Test : `npm --prefix apps/desktop test -- tests/unit/dashboard-executive-360.test.ts tests/unit/quote-editor-ghost.test.ts tests/unit/foreign-key-and-editor-remediation.test.ts tests/unit/ui-wiring-sprint-a.test.ts`
- Manual check : Centrage viewport de la modale de succès, positionnement du bouton `×` et icône `✓` du toast, fluidité de la courbe trimestrielle.
