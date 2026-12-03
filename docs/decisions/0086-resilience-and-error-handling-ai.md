# ADR-0086: Résilience du Copilot IA — séparation Hors-ligne / Service indisponible et réessai exponentiel

## Status

Accepted

## Scope

- Area: AI Integration, Résilience réseau, UX d'erreur
- Library or platform: Next.js 16 (Server Actions), React 19, TypeScript, API REST Google Generative Language v1beta
- Installed version: Next.js 16.4.3, React 19.2.0
- Related files:
  - `apps/desktop/app/actions/ai-copilot.actions.ts`
  - `apps/desktop/components/ai/FacturierCopilotDrawer.tsx`
  - `apps/desktop/tests/unit/ai-copilot.test.tsx`

## Documentation Source

- Context7 source: `/googleapis/js-genai`
- Official fallback source: https://ai.google.dev/gemini-api/docs/troubleshooting (codes 429/500/503/504), RFC 9110 §10.2.3 (`Retry-After`)
- Date checked: 2026-11-17

## Context

Le Copilot affichait « Hors-ligne • Connexion Internet requise » (bannière rouge, saisie verrouillée) alors que l'utilisateur était connecté : l'API Gemini répondait HTTP 503 ou dépassait le timeout de 12 s. `isNetworkFailureError()` classait tout `AbortError`/`TypeError` comme coupure réseau, aucun réessai n'existait pour les 5xx, et le verrou client `serverOfflineError` était persistant.

## Decision

1. **Codes d'erreur distincts** :
   - `OFFLINE_REQUIRED` : coupure réseau réelle uniquement (`ENOTFOUND`, `ECONNREFUSED`, `ENETUNREACH`, `EHOSTUNREACH`, `EAI_AGAIN`, ou `fetch failed` sans code de cause). Un `fetch failed` dont la cause est transitoire (`ECONNRESET`, `ETIMEDOUT`, `UND_ERR_*`) n'est pas hors-ligne.
   - `SERVICE_UNAVAILABLE` : 429/500/502/503/504 persistants, timeouts, erreurs de transport transitoires.
   - `API_KEY_REQUIRED` (401/403) et `LLM_ERROR` (autres cas) inchangés.
2. **`fetchWithRetry`** : 4 tentatives maximum (1 + 3 réessais) par modèle sur 429/5xx et erreurs de transport ; backoff exponentiel avec « equal jitter » (base 800 ms, plafond 8 s) ; `Retry-After` (secondes ou date HTTP) respecté (plafonné à 8 s) ; timeout de 15 s par tentative et échéance globale de 30 s ; pas de réessai sur quota épuisé.
3. **Cascade de modèles** : 404 ou 5xx/429 persistant → modèle suivant (`GEMINI_MODEL`, `gemini-flash-latest`, `gemini-2.0-flash`, `gemini-1.5-flash`).
4. **Contrat de la Server Action** : l'erreur est toujours retournée dans `ActionResponse` (`success`, `data.errorCode`, `data.answerMarkdown`) ; aucune exception ne remonte hors de `callCloudLlm` / `askFacturierCopilotAction`.
5. **Client** : l'état `serviceUnavailable` est indépendant de `isOnline` et de `serverOfflineError`. Sur `SERVICE_UNAVAILABLE` : bannière orange non bloquante, saisie et suggestions actives, bouton « Réessayer la dernière question ». Le verrou rouge est réservé à la vraie absence de connexion.

## Alternatives Considered

- Bibliothèque de retry tierce : écartée, aucune dépendance nécessaire pour ~40 lignes.
- Ping réseau périodique côté client : écarté, il ne détecte pas la panne du service tiers et ajoute du trafic.

## Risks

- Risk: attente avant le message d'erreur en cas de panne prolongée.
  Mitigation: timeout de 15 s par tentative et échéance globale ramenée à 30 s ; indicateur de chargement existant.
- Risk: un quota 429 épuisé (journalier) est réessayé inutilement.
  Mitigation: un 429 « quota épuisé » (`RESOURCE_EXHAUSTED` avec `PerDay`, ou `retryDelay`/`Retry-After` > 8 s) n'est pas réessayé ; on tente directement le modèle suivant (quota propre à chaque modèle), puis message dédié « quota épuisé ».
- Risk: `Retry-After` au format date HTTP.
  Mitigation: pris en charge (secondes ou date HTTP), plafonné à 8 s.
- Risk: le nom de modèle configuré (`GEMINI_MODEL`) peut ne pas exister pour la clé.
  Mitigation: cascade vers `gemini-flash-latest`, `gemini-2.0-flash`, `gemini-1.5-flash` ; à valider manuellement avec la clé réelle.

## Verification

- Command: `npx tsc --noEmit --project apps/desktop/tsconfig.json`
- Test: `npx vitest run tests/unit/ai-copilot.test.tsx --root apps/desktop` (503 transitoire, 503 persistant, timeout, classification DNS/ECONNRESET, bannière UI non bloquante)
- Manual check: couper le Wi-Fi → bannière rouge ; simuler un 503 → bannière orange, saisie active.
