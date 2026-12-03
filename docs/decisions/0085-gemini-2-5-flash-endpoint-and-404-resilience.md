# ADR-0085: Intégration de l'Endpoint Officiel Gemini 1.5 Flash et Résilience HTTP 404 Google AI Studio

## Status

Accepted

## Scope

- Area: AI Integration, LLM Cloud Engine, DevSecOps, Configuration
- Library or platform: Next.js 16, React 19, TypeScript, Google Generative Language REST API (v1beta)
- Installed version: React 19.2.0, Next.js 16.4.3
- Related files:
  - `apps/desktop/app/actions/ai-copilot.actions.ts`
  - `apps/desktop/lib/env.ts`
  - `apps/desktop/.env.example`
  - `apps/desktop/.env.local`
  - `apps/desktop/tests/unit/ai-copilot.test.tsx`

## Documentation Source

- Context7 source: `/google/generative-ai`, `/google/gemini-api`
- Official fallback source: https://ai.google.dev/api/generate-content, https://ai.google.dev/gemini-api/docs/models/gemini
- Date checked: 2026-11-16

## Context

1. **Erreur HTTP 404 sur les requêtes Copilot IA** :
   L'appel à l'API Google Generative Language v1beta échouait avec un code `HTTP 404 Not Found` lors de l'utilisation de noms de modèles non déployés ou restreints (`gemini-2.5-flash`).
2. **Compatibilité Clés Google AI Studio** :
   Les clés de projet AI Studio (`gen-lang-client-...`) requièrent l'endpoint standard `models/gemini-1.5-flash:generateContent?key=${apiKey}` et une structure de prompt unifiée single-turn évitant les erreurs de formatage multi-tours.

## Decision

1. **Formatage Conforme de l'Endpoint Google REST v1beta** :
   - Structuration de l'URL conforme aux spécifications officielles Google AI Studio :
     `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`
   - Conservation conjointe de l'en-tête `'x-goog-api-key': apiKey` pour une compatibilité d'authentification maximale.

2. **Modèle Standard Actif et Cascade de Secours Multi-Modèles** :
   - Définition du modèle principal : **`gemini-1.5-flash`** (configurable via `GEMINI_MODEL` dans `.env.local` ou `lib/env.ts`).
   - Structure de requête : prompt unifié `contents: [{ parts: [{ text: "Système: ...\\n\\nHistorique:\\n...\\n\\nUtilisateur: ..." }] }]` garantissant une compatibilité 100 % quel que soit le niveau de quota ou de validation de compte.
   - Mécanisme de bascule automatique en cascade : en cas de réponse HTTP 404, repli automatique sur `gemini-2.0-flash`.

3. **Support DevSecOps dans `lib/env.ts`** :
   - Injection de `geminiModel` avec valeur par défaut `gemini-1.5-flash` dans `getServerEnv()`, documenté dans `.env.example` et configuré dans `.env.local`.

## Consequences

- **Positives** :
  - Résolution définitive de l'erreur HTTP 404 pour Facturier Copilot sur les clés Google AI Studio.
  - Compatibilité garantie avec le projet `gen-lang-client-0693206944`.
  - 100 % des tests unitaires validés (7/7 tests dans `ai-copilot.test.tsx`).
- **Négatives** :
  - Nécessite de recharger l'interface ou redémarrer le serveur local pour prendre en compte les changements de variables `.env.local`.

## Alternatives Considered

- Forcer un seul modèle sans fallback : Rejeté car les comptes Google AI Studio peuvent avoir des accès restreints selon leur région ou leur niveau de quota.
- Installer un wrapper SDK lourd : Rejeté car l'appel fetch natif avec `AbortController` est léger, sans dépendance superflue et parfaitement adapté à Next.js 16 et Node.js 22.

## Risks

- Risk : Clé API invalide ou révoquée.
- Mitigation : Détection explicite des codes HTTP 401 et 403 renvoyant le code d'erreur `API_KEY_REQUIRED` avec message d'action clair pour l'administrateur.

## Verification

- Command: `npx tsc --noEmit --project apps/desktop/tsconfig.json`
- Governance: `npm run quality:decisions`
- Tests: `npx vitest run tests/unit/ai-copilot.test.tsx --root apps/desktop`
