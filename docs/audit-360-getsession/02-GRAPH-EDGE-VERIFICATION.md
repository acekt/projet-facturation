# 02 — Vérification des 15 liens « déduits » de Graphify

> **Investigation statique, 03/12/2026.** Source du graphe : `graphify-out/graph.json`, généré le 03/12 sur `apps/`, **non modifié** par cette mission.

## 1. Nature exacte de ces 15 liens

Graphify présente ces liens comme « INFERRED », c'est-à-dire déduits. Ils ne viennent pourtant **pas** d'un rapprochement sémantique fait par un modèle de langage. L'analyse du graphe montre que :
- tous ont `relation: indirect_call`, `confidence_score: 0.85`, `_origin: "ast"` et `context: "argument"` ;
- ils sont produits par l'**analyse syntaxique** du code ;
- l'outil a vu `getSession` passé **en argument** à une fonction, ici `vi.mocked(getSession)`, et en a déduit un appel indirect.

Dans le code, il s'agit chaque fois d'une **simulation Vitest** :
- `vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn(), … }))` remplace le module entier ;
- puis `vi.mocked(getSession).mockResolvedValue(session)` impose la session renvoyée.

**La vraie fonction `getSession()` ne s'exécute jamais dans ces tests.** Aucune signature, aucune expiration et aucune inactivité n'y sont vérifiées.

## 2. Vérification, lien par lien

Tous les fichiers sont dans `apps/desktop/tests/`, et tous sont `[HEAD]`. L'extrémité cible de chaque lien est `getSession()`, définie dans `apps/desktop/lib/api/auth.ts:87` [LOCAL-MODIFIÉ]. « Simulation » donne les lignes de `vi.mock` ; « Ligne citée » est celle que retient le graphe.

| # | Nœud source | Simulation | Ligne citée | Relation réelle | Classement |
|---:|---|---|---|---|---|
| 1 | `integration/an6-credit-notes.test.ts` | l. 14-15 | l. 34 `vi.mocked(getSession).mockResolvedValue(adminSession)` | Simulation | **MOCK** |
| 2 | `integration/contract-invoices.test.ts` | l. 14-15 | l. 88 | Simulation | **MOCK** |
| 3 | `integration/financial-flow.test.ts` | l. 17-18 | l. 46 (et 154) | Simulation | **MOCK** |
| 4 | `integration/payments-rbac.test.ts` | l. 13-14 | l. 54 (et 69) | Simulation | **MOCK** |
| 5 | `integration/phase10-dashboard.test.ts` | l. 7-8 | l. 57 (et 112, 161) | Simulation | **MOCK** |
| 6 | `integration/phase2-services.test.ts` | l. 12-13 | l. 42 (et 70) | Simulation | **MOCK** |
| 7 | `integration/phase3-clients.test.ts` | l. 12-13 | l. 41 (et 66) | Simulation | **MOCK** |
| 8 | `integration/phase5-quotes.test.ts` | l. 11-12 | l. 76 (et 125, 175) | Simulation | **MOCK** |
| 9 | `integration/phase6-invoices.test.ts` | l. 11-12 | l. 88 (et 139, 182) | Simulation | **MOCK** |
| 10 | `integration/phase7-payments.test.ts` | l. 9-10 | l. 68 (et 128, 179) | Simulation | **MOCK** |
| 11 | `integration/phase8-users.test.ts` | l. 9-10 | l. 33 (et 81, 107) | Simulation. Importe aussi `@/app/api/users/route`, qui **n'existe plus** (seule `app/api/health/route.ts` existe) | **MOCK** (test vraisemblablement cassé, NON VÉRIFIÉ) |
| 12 | `integration/phase9-audit-settings.test.ts` | l. 16-17 | l. 50 (et 83, 110) | Simulation | **MOCK** |
| 13 | `integration/quotes-rbac.test.ts` | l. 13-14 | l. 55 (et 70) | Simulation | **MOCK** |
| 14 | `integration/rbac-limits.test.ts` | l. 18-19 | l. 38 (et 55) | Simulation | **MOCK** |
| 15 | `performance/payments.perf.test.ts` | l. 8-9 | l. 50 | Simulation | **MOCK** |

**Résultat** :

| Classement | Liens |
|---|---:|
| MOCK | **15** |
| DIRECT, INDIRECT, TEST, DOCUMENTAIRE, INFÉRÉ, FAUX POSITIF, NON VÉRIFIABLE | 0 |

## 3. Portée réelle de ces tests

- **Ces tests ne s'exécutent pas par défaut.** `apps/desktop/vitest.config.ts` n'inclut que `tests/unit/**` (DEV-05 de l'audit 360). Les dossiers `tests/integration/` et `tests/performance/` sont hors de ce périmètre.
- **Aucune exécution récente n'est documentée** pour ces fichiers ([11 de l'audit 360](../audit-360/11-TESTING-QUALITY-AUDIT.md) §4).
- Même s'ils étaient exécutés, ils ne testeraient **que** la logique des actions avec une session imposée. Ils ne diraient rien de `getSession()` ni d'AUTH-01.

## 4. Autres constats sur le graphe

| Constat | Détail | Conséquence |
|---|---|---|
| Liens « EXTRACTED » (95) | 67 `calls` depuis les fichiers applicatifs et 20 `imports` sont **confirmés** par le code. 3 `calls` sont les appels internes de `getSession` (`verifySignature`, `isSessionIdle`, `sessionActivityKey`) ; 1 est un `contains` ; 4 viennent de tests | Fiables |
| Homonymes correctement écartés | `supabase.auth.getSession()`, dans `cloud-sync-runner.tsx` et `supabaseSession.ts`, n'est **pas** relié à notre fonction | Pas de faux positif |
| **Sous-estimation des tests** | 46 fichiers de test citent `getSession`, mais le graphe n'en relie que 18 à la fonction. Les `vi.mock` des fichiers `tests/unit/**`, par exemple `module1-*`, `m09-lot*` ou `m08-*`, n'ont pas produit de lien | Le graphe **ne peut pas** servir à mesurer la couverture de test de `getSession` |
| Nombre de liens et nombre d'appels | 110 liens pour 67 appels réels | Ne pas confondre les deux |
| Contrôle d'intégrité du graphe | 1 493 liens vers des éléments hors du graphe et 329 liens en double fusionnés (rapport de construction du 03/12) | Le graphe est utile pour s'orienter, mais il doit être vérifié dans le code |

**Aucune relation affirmée par Graphify n'est inexistante dans le code.** Mais le libellé « indirect call » donné aux 15 liens est **trompeur** : il ne s'agit pas d'appels, seulement de simulations.
