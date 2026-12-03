# ADR-0076: Parité Structurelle et Fonctionnelle Onboarding et Paramètres Fintech Gabon

## Status

Accepted

## Scope

- Area: Desktop / UI / Settings / Onboarding / Setup Wizard
- Library or platform: React 19, Next.js 16, Tailwind CSS, Radix UI Select
- Installed version: React 19.2.4, Next.js 16.0.7
- Related files:
  - `apps/desktop/app/setup/setup-client.tsx`
  - `apps/desktop/app/setup/hooks/useSetupWizard.ts`
  - `apps/desktop/app/setup/components/SetupLeftPanel.tsx`
  - `apps/desktop/app/setup/components/StepCompany.tsx`
  - `apps/desktop/app/setup/components/StepIdentity.tsx`
  - `apps/desktop/app/setup/components/StepBilling.tsx`
  - `apps/desktop/app/setup/components/StepBank.tsx`
  - `apps/desktop/app/setup/components/StepSecurity.tsx`
  - `apps/desktop/app/setup/components/StepAdmin.tsx`
  - `apps/desktop/components/features/settings/CompanySettingsTab.tsx`
  - `apps/desktop/components/features/settings/BillingSettingsTab.tsx`
  - `apps/desktop/components/features/settings/BankSettingsTab.tsx`
  - `apps/desktop/components/features/settings/SecuritySettingsTab.tsx`
  - `apps/desktop/lib/constants/company.ts`

## Documentation Source

- Context7 source: `/shadcn/ui/components/select`, `/radix-ui/primitives`
- Official fallback source: https://ui.shadcn.com/docs/components/select, CEMAC / OHADA legal forms
- Date checked: 2026-11-13

## Context

L'assistant d'initialisation (`Setup Wizard` / Onboarding) et la page des `Paramètres` présentaient des divergences fonctionnelles et visuelles notables :
1. Dans l'étape `Identité`, la forme juridique utilisait des boutons pilules disparates dans l'onboarding et un champ texte libre non typé dans les paramètres.
2. Dans `Facturation`, les prévisualisations affichaient des faux préfixes (`FAC-FAC-2026-0001`) au lieu de la norme légale DGI Gabon (`FAC-001/GM/2026`), et la carte d'aperçu cumulait la TVA, la CSS et la TPS avec la dénomination `XAF` au lieu de `FCFA`.
3. Dans `Banque`, aucun pré-remplissage des établissements bancaires gabonais majeurs (BGFIBank, AFG Bank/BICIG, UBA, Orabank, Ecobank, Citibank) ni des codes SWIFT n'était proposé.
4. Dans `Sécurité`, les options de déconnexion automatique de session n'étaient pas synchronisées (`15 min`, `30 min`, `60 min`, `4 heures`, `Jamais`).
5. Dans `setup-client.tsx`, l'en-tête et les onglets étaient coupés en deux au défilement par le bord supérieur de la fenêtre.

## Decision

1. **Constantes Partagées (`apps/desktop/lib/constants/company.ts`)** :
   - Formes juridiques OHADA standardisées : `SARL`, `SUARL`, `SA`, `SAS`, `SASU`, `EI`, `GIE`, `Autre`.
   - Établissements bancaires gabonais avec code SWIFT et préfixe RIB officiel.
   - Villes gabonaises majeures (`Libreville`, `Port-Gentil`, `Franceville`, `Oyem`, `Moanda`, `Lambaréné`, `Owendo`, `Akanda`).
   - Régimes fiscaux DGI Gabon (`Assujetti TVA + CSS`, `Prestations TPS`, `Exonéré`, `Personnalisé`).
   - Délais de règlement OHADA (`Comptant`, `15 jours`, `30 jours`, `45 jours fin de mois`, `60 jours`).
   - Options de temporisation de session (`15 min`, `30 min`, `60 min`, `4 heures`, `Jamais`).
2. **Parité 100% Onboarding <-> Paramètres** :
   - Remplacement des champs libres par des sélecteurs `Select` synchronisés et extensibles (`Autre...`).
   - Intégration du champ `Identifiant de connexion (Username)` dans l'étape administrateur de l'onboarding.
   - Prévisualisation fidèle des pièces (`FAC-001/GM/2026`, `DEV-001/GM/2026`, `AVR-001/GM/2026`) et calcul exact `500 000 + 90 000 (TVA 18%) + 5 000 (CSS 1%) = 595 000 FCFA`.
3. **Verrouillage du Layout d'Onboarding** :
   - En-tête supérieur fixé en haut (`shrink-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs pt-5 pb-3 border-b border-slate-100 dark:border-slate-800`).
   - Corps du formulaire défilant de manière isolée (`flex-1 min-h-0 overflow-y-auto px-6 sm:px-8 lg:px-10 py-5`).
   - Pied de page fixe avec disclaimer fiscal DGI Gabon.

## Alternatives Considered

- **Alternative 1** : Conserver des formulaires séparés sans constantes partagées. Rejeté pour risque élevé de désynchronisation de schéma et régression UX.
- **Alternative 2** : Permettre uniquement la saisie libre pour les banques et formes juridiques. Rejeté car source d'erreurs de frappe et non-conformité avec les normes OHADA et CEMAC.

## Risks

- **Risk** : Échec de validation sur les valeurs personnalisées non prévues dans les listes.
- **Mitigation** : Préservation systématique de l'option `Autre...` avec saisie textuelle libre stockée en base de données SQLite sans contrainte restrictive bloquante.

## Verification

- Command: `npx tsc --noEmit --project apps/desktop/tsconfig.json` (0 erreur).
- Test: `npm --prefix apps/desktop run test tests/unit/onboarding-settings-parity.test.tsx` (7/7 tests validés).
- Manual check: Vérification du défilement sans coupure et de l'alignement des menus déroulants dans `Setup Wizard` et `Paramètres`.

