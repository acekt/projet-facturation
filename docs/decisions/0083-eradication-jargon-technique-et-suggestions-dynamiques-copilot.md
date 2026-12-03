# ADR-0083: Éradication du Jargon Technique et Dynamisation 100% Métier du Facturier Copilot

## Status

Accepted

## Scope

- Area: UI/UX Writing, Generative AI Copilot, Financial Executive Dashboard, Security & Settings
- Library or platform: Next.js 16, React 19, TypeScript, Node.js, SQLite (better-sqlite3)
- Installed version: React 19.2.0, Next.js 16.4.3
- Related files:
  - `apps/desktop/app/actions/ai-copilot.actions.ts`
  - `apps/desktop/components/ai/FacturierCopilotDrawer.tsx`
  - `apps/desktop/components/features/settings/SecuritySettingsTab.tsx`
  - `apps/desktop/components/features/settings/CompanySettingsTab.tsx`
  - `apps/desktop/components/features/settings/UpdateManager.tsx`
  - `apps/desktop/tests/unit/ai-copilot.test.tsx`
  - `apps/desktop/tests/unit/settings-layout-and-company-tab.test.tsx`

## Documentation Source

- Context7 source: `/ux/writing`, `/fintech/terminology`
- Official fallback source: https://www.nngroup.com/articles/tone-voice-words/, Code Général des Impôts DGI Gabon, Acte Uniforme SYSCOHADA révisé
- Date checked: 2026-11-16

## Context

1. **Jargon d'ingénierie logicielle exposé à l'utilisateur** :
   - L'en-tête du Copilot affichait `Agent Cloud IA • Connecté (RAG SQLite)`.
   - Le message d'accueil mentionnait `alimenté en temps réel par vos données SQLite (RAG)`.
   - Les réponses affichaient un badge techno-centré : `⚡ Outil exécuté : SQLite • ... (14 ms)`.
   - Les onglets de paramètres contenaient des termes d'ingénierie tels que `tenant_id`, `Base de données SQLite locale`, ou encore `Stockage local (SQLite)`.
2. **Textes en dur arbitraires et suggestions statiques** :
   - La liste de suggestions rapides incluait en dur le client tiers `"✨ Préparer un devis pour Airtel Gabon"`.
   - L'input textuel affichait une chaîne tronquée avec coquille : `"Posez une question financière ou demandez une actior"`.

## Decision

1. **Épuration Métier et Executive Copywriting (Facturier Copilot)** :
   - Titre du tiroir : `Facturier Copilot` accompagné d'un badge discret `IA`.
   - Sous-titre de statut connecté : `🟢 Assistant Financier Connecté • Données en direct` (et `🔴 Hors-ligne • Connexion Internet requise`).
   - Bouton d'effacement enrichi d'un intitulé accessible : `title="Nouvelle conversation (Effacer l'historique)"`.
   - Message d'accueil contextualisé au nom réel de l'entreprise : `Bonjour ! Je suis **Facturier Copilot**, votre assistant de pilotage financier et commercial connecté en temps réel aux comptes de **[Nom de l'entreprise]**...`.
   - Badge d'outil exécuté simplifié : `✓ {res.executedTool}` (sans préfixe `⚡ Outil exécuté :` ni latence brute en millisecondes).
   - Placeholder de saisie clarifié : `"Interrogez vos comptes, un client ou préparez un document..."`.

2. **Génération Dynamique des Suggestions Contextuelles (`getCopilotContextSuggestionsAction`)** :
   - Remplacement de la constante statique par une action serveur qui interroge les données réelles de l'entreprise :
     * Détection du volume de factures impayées/en retard pour formuler l'action de relance.
     * Détection du nombre d'articles sous le seuil d'alerte pour formuler l'audit des stocks.
     * Extraction dynamique du premier client commercialement actif dans la base (ex: Olam Palm Gabon, Airtel Gabon ou fallback `un client`).
     * Zéro client arbitraire codé en dur dans le frontend.

3. **Harmonisation Lexicale dans les Paramètres & Sécurité** :
   - `SecuritySettingsTab.tsx` : Remplacement de `(tenant_id)` par `identifiant d'entreprise unique et sécurisé`, et de `Base de données SQLite locale` par `Coffre-fort de données local sécurisé`.
   - `UpdateManager.tsx` : Remplacement de `Stockage local (SQLite)` par `Stockage local sécurisé`.
   - `CompanySettingsTab.tsx` : Badge d'expédition transactionnelle épuré en `🟢 Service d'envoi de courriels transactionnels actif` (sans mention de `.env` ou de sigle technique).

## Consequences

- **Positives** :
  - Immersion totale dans un vocabulaire digne d'une Direction Financière (CFO) et conforme aux standards OHADA.
  - Expérience utilisateur valorisée lors de la soutenance : aucune fuite de concepts techniques d'implémentation (RAG, SQLite, ms, tenant_id).
  - Robustesse et fraîcheur des données : suggestions personnalisées selon la réalité financière de l'entreprise.
  - 100 % des tests unitaires et de non-régression au vert.
- **Négatives** :
  - Légère requête supplémentaire asynchrone non bloquante lors de l'ouverture du Copilot pour récupérer les suggestions fraîches.

## Alternatives Considered

- Laisser les suggestions figées dans le code source : Rejeté car afficher "Airtel Gabon" pour toutes les entreprises décrédibilise l'assistant intelligent auprès du jury et des utilisateurs.
- Afficher les détails techniques de latence et le nom des tables SQL : Rejeté car cela relève du mode debug développeur et nuit au positionnement exécutif de l'application.

## Risks

- Risk : Une base de données vide (au premier lancement) où aucun client ou facture n'est encore enregistré.
- Mitigation : `getCopilotContextSuggestionsAction` gère des fallbacks gracieux élégants (`votre entreprise`, `✨ Préparer un nouveau devis client`, `⚠️ Factures en retard à relancer`).

## Verification

- Command: `npx tsc --noEmit --project apps/desktop/tsconfig.json`
- Governance: `npm run quality:decisions`
- Tests: `npx vitest run tests/unit/ai-copilot.test.tsx tests/unit/settings-layout-and-company-tab.test.tsx --root apps/desktop`
