# ADR-0077: Unicité des Services en Document, Résolution Anti-NaN Aperçu A4 et Toasts Fintech

## Status

Accepted

## Scope

- Area: Desktop / FullStack / Database / UI / UX / PDF / Billing
- Library or platform: React 19, Next.js 16, Tailwind CSS, SQLite, Sonner, Radix UI
- Installed version: React 19.2.4, Next.js 16.0.7
- Related files:
  - `apps/desktop/lib/services/InvoiceService.ts`
  - `apps/desktop/app/actions/quote.actions.ts`
  - `apps/desktop/lib/services/CreditNoteService.ts`
  - `apps/desktop/components/editor/EditorItemsTable.tsx`
  - `apps/desktop/components/pages/invoice-editor.tsx`
  - `apps/desktop/components/pages/quote-editor.tsx`
  - `apps/desktop/components/features/credit-notes/CreateCreditNoteModal.tsx`
  - `apps/desktop/components/features/common/DocumentSuccessModal.tsx`
  - `apps/desktop/components/features/common/CreationSuccessModal.tsx`
  - `apps/desktop/components/document-a4.tsx`
  - `apps/desktop/components/features/document-a4/A4FiscalSummary.tsx`
  - `apps/desktop/components/pages/services/ServiceDetailsDialog.tsx`
  - `apps/desktop/components/features/settings/BillingSettingsTab.tsx`
  - `apps/desktop/components/pages/settings.tsx`
  - `apps/desktop/lib/validations.ts`
  - `apps/desktop/app/globals.css`
  - `apps/desktop/components/providers.tsx`
  - `apps/desktop/data/database.sqlite`

## Documentation Source

- Context7 source: `/shadcn/ui/components/dialog`, `/sonner`
- Official fallback source: https://sonner.emilkowal.ski, DGI Gabon & OHADA Commercial Invoicing Standards
- Date checked: 2026-11-13

## Context

À la suite de tests intensifs sur l'application desktop, six anomalies critiques ont été constatées :
1. **Contournement du stock par duplication de lignes** : Un utilisateur pouvait ajouter un même article sur plusieurs lignes d'un document afin de contourner le contrôle de stock unitaire (par exemple 10 + 10 = 20 unités demandées pour un stock disponible de 15).
2. **Bug `NaN FCFA` et `DESTINATAIRE` vide sur l'aperçu A4** : À la fin de la création d'un document, le clic sur « Aperçu Document → » ouvrait une facture ou un devis avec des montants `NaN FCFA` et un bloc client vide, causé par un retour d'action incomplet (`{ id, number }`) passé directement au visualiseur plein écran.
3. **Absence de modale de succès unifiée avec auto-fermeture** : Les documents nécessitaient une modale récapitulative élégante (coche émeraude animée, résumé des métadonnées, auto-fermeture sous 5 secondes et annulation automatique en cas d'ouverture de l'aperçu A4).
4. **Design des notifications toasts non aligné** : Le design demandait une barre de progression supérieure de 3px, un badge rond plein avec coche blanche, et un bouton de fermeture ×.
5. **Débordement du titre dans la modale « Détails du Service »** : Les titres longs dépassaient à droite du conteneur et chevauchaient la croix de fermeture.
6. **Bordure rouge erronée sur la TVA (18%) et coupure en bas de page dans les Paramètres** : `errors.tvaRate = []` était évalué comme vrai en JavaScript, provoquant une fausse alerte visuelle permanente, et le pied de page était rogné par un padding inférieur insuffisant.

## Decision

1. **Unicité stricte des services et verrou de stock cumulé** :
   - `EditorItemsTable.tsx` détecte les services déjà choisis dans le document, affiche un badge `Déjà sélectionné (Ligne X)` dans le sélecteur, et fusionne automatiquement les quantités vers la ligne existante en cas de sélection doublon.
   - `InvoiceService.ts`, `quote.actions.ts` et `CreditNoteService.ts` vérifient formellement qu'aucun service n'est dupliqué et que `SUM(quantity) <= stockQuantity` pour les articles suivis en stock.
   - Nettoyage et réinitialisation de `database.sqlite` (restauration du stock de la Centrale d'Alarme à 15, suppression des mouvements orphelins et réalignement de la séquence facture à 65).
2. **Snapshot immuable et défense absolue contre `NaN`** :
   - Dans `invoice-editor.tsx` et `quote-editor.tsx`, un snapshot complet `createdDocumentSnapshot` est instancié avec l'objet client complet, les dates, les lignes converties en nombres finis et tous les totaux certifiés `Number.isFinite(...)`.
   - Dans `document-a4.tsx` et `A4FiscalSummary.tsx`, tous les accès aux nombres et aux textes clients adoptent des valeurs de repli déterministes.
3. **Modale unifiée `DocumentSuccessModal`** :
   - Composant réutilisable pour Factures, Devis et Avoirs avec compte à rebours 5s, barre de défilement supérieure, coche SVG animée et ouverture directe de l'aperçu A4.
4. **Toasts Fintech (Style Image 6)** :
   - Règles CSS dans `globals.css` et configuration Sonner dans `providers.tsx` : barre de progression fine de 3px (`animation: toast-timer-progress`), conteneur aux coins arrondis, pastille ronde pleine colorée et bouton ×.
5. **Modale Détails Service** :
   - Redimensionnement à `sm:max-w-[520px] p-6`, retrait à droite `pr-6` et titre avec `break-words leading-snug`.
6. **Paramètres de Facturation & Validation Zod** :
   - Remplacement de `z.number()` par `z.coerce.number()` pour `tvaRate`, `cssRate`, `tpsRate` et `sessionTimeout`.
   - Élimination des états d'erreur `[]` résiduels par suppression de clé (`delete next[field]`) et contrôle strict `.length > 0`.
   - Ajustement de l'espacement `space-y-4` et `pb-10` sur la zone de défilement des paramètres.

## Alternatives Considered

- Alternative 1 : Bloquer la sélection des articles doublons en désactivant purement le bouton dans le menu déroulant sans fusion automatique. Rejeté pour privilégier l'ergonomie par incrémentation directe et notification guidée.
- Alternative 2 : Recharger le document créé par une requête réseau asynchrone avant d'ouvrir le modal d'aperçu. Rejeté pour éviter toute latence ou désynchronisation locale en environnement offline-first.

## Risks

- Risk : Tentative de soumission d'un payload avec `tvaRate` sous forme de chaîne de caractères lors de la mise à jour des paramètres.
- Mitigation : Emploi systématique de `z.coerce.number()` garantissant la conversion immédiate sans rejet de type.

## Verification

- Command : `npm run quality:decisions` et `npx tsc --noEmit --project apps/desktop/tsconfig.json`
- Test : Validation des tests unitaires Vitest de facturation, stock et paramètres
- Manual check : Vérification de la disparition du bug `NaN`, de l'auto-fermeture de 5s et du style exact des toasts
