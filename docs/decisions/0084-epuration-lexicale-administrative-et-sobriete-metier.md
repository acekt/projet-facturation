# ADR-0084: Épuration Lexicale Administrative et Sobriété Métier Universelle

## Status

Accepted

## Scope

- Area: UI/UX Writing, Terminology, AI Copilot, Onboarding Wizard, Settings Tabs
- Library or platform: Next.js 16, React 19, TypeScript
- Installed version: React 19.2.0, Next.js 16.4.3
- Related files:
  - `apps/desktop/app/actions/ai-copilot.actions.ts`
  - `apps/desktop/components/ai/FacturierCopilotDrawer.tsx`
  - `apps/desktop/components/features/settings/BillingSettingsTab.tsx`
  - `apps/desktop/components/features/settings/CompanySettingsTab.tsx`
  - `apps/desktop/components/features/settings/BankSettingsTab.tsx`
  - `apps/desktop/components/features/settings/SecuritySettingsTab.tsx`
  - `apps/desktop/app/setup/components/SetupLeftPanel.tsx`
  - `apps/desktop/app/setup/components/StepBilling.tsx`
  - `apps/desktop/app/setup/components/StepBank.tsx`
  - `apps/desktop/app/setup/components/StepIdentity.tsx`
  - `apps/desktop/app/setup/setup-client.tsx`
  - `apps/desktop/lib/constants/company.ts`
  - `apps/desktop/tests/unit/ai-copilot.test.tsx`
  - `apps/desktop/tests/unit/onboarding-settings-parity.test.tsx`

## Documentation Source

- Context7 source: `/ux/writing`, `/fintech/terminology`
- Official fallback source: https://www.nngroup.com/articles/tone-voice-words/
- Date checked: 2026-11-16

## Context

1. **Surcharge administrative et réglementaire dans l'interface** :
   Les sigles et mentions administratives (`DGI`, `DGI Gabon`, `OHADA`, `SYSCOHADA`, `CEMAC`) apparaissaient de façon redondante et pesante dans l'assistant IA, les onglets de paramètres et le tunnel d'onboarding.
2. **Besoin d'un ton sobre, universel et orienté utilisateur** :
   Pour la soutenance et l'adoption par les directions financières, le vocabulaire doit être limpide, valorisant les concepts métier (taxes, avoirs, facturation, trésorerie) sans répétition bureaucratique.

## Decision

1. **Sobriété Complète dans Facturier Copilot** :
   - Message d'accueil épuré : *"Bonjour ! Je suis **Facturier Copilot**, votre assistant de pilotage financier et commercial connecté en temps réel aux comptes de **[Nom de l'entreprise]**... ou obtenez une synthèse sur vos taxes et vos avoirs."*
   - 6e Suggestion rapide simplifiée : `"⚖️ Calcul des taxes & gestion des avoirs"`.
   - Tool exécuté : `'Source : Paramètres de facturation & Taxes'`.
   - Cartes KPIs : `"Taux de TVA"` au lieu de `"TVA DGI Gabon"`.
   - Boutons d'action : `"Journal d'audit"` au lieu de `"Journal d'audit OHADA"`.
   - System Prompt LLM : consigne formelle d'adopter un ton naturel sans marteler les sigles réglementaires à chaque phrase.

2. **Épuration des Libellés dans les Paramètres** :
   - `CompanySettingsTab.tsx` : `Forme juridique` (au lieu de `Forme Juridique (OHADA)`).
   - `BillingSettingsTab.tsx` : `Format de numérotation des pièces`, `Standard (TVA 18 % + CSS 1 %)`, `Taux standard (18 %)`, `À 30 jours`.
   - `BankSettingsTab.tsx` : `Coordonnées bancaires`, `Établissement bancaire`.
   - `SecuritySettingsTab.tsx` : `Cloisonnement et protection des données`.

3. **Épuration de l'Onboarding (`apps/desktop/app/setup/`)** :
   - Titre de marque : `GESTION & FACTURATION` (au lieu de `Gestion & Facturation CEMAC`).
   - Jalon fiscal : `Taxes & Facturation`.
   - Badge aperçu : `Aperçu en direct` (au lieu de `Conforme DGI Gabon`).
   - Bannière : `"Ces taux sont préréglés par défaut (TVA 18 %, CSS 1 %, TPS 9,5 %). Vous pouvez les adapter selon votre activité."`
   - Footer : `"Facturier v1.0 • Solution de gestion commerciale et de facturation"`.

## Consequences

- **Positives** :
  - Expérience utilisateur élégante, fluide et délestée de tout jargon administratif inutile.
  - Parfaite cohérence entre le Copilot, les Paramètres et l'Onboarding.
  - Maintien rigoureux des règles de calcul sous-jacentes (TVA 18 %, CSS 1 %, TPS 9.5 %).
  - 100 % des tests unitaires et de parité validés.
- **Négatives** :
  - Nécessite d'adapter les assertions de tests vérifiant les anciens libellés verbeux.

## Alternatives Considered

- Conserver les mentions DGI/OHADA dans chaque titre : Rejeté car cela alourdit l'interface et donne un aspect formulaire administratif plutôt qu'application fintech moderne.

## Risks

- Risk : Confusion pour un utilisateur cherchant la mention explicite de sa juridiction.
- Mitigation : Les mentions légales détaillées et les taux exacts restent consultables dans les paramètres et les mentions de bas de page des documents A4.

## Verification

- Command: `npx tsc --noEmit --project apps/desktop/tsconfig.json`
- Governance: `npm run quality:decisions`
- Tests: `npx vitest run tests/unit/ai-copilot.test.tsx tests/unit/settings-layout-and-company-tab.test.tsx tests/unit/onboarding-settings-parity.test.tsx --root apps/desktop`
