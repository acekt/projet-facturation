# 05 — Tests relatifs aux sessions

> **Aucun test n'a été exécuté.** Inventaire statique du 03/12/2026. Les résultats historiques sont datés et sourcés ; ils ne sont **pas** transposés à aujourd'hui.
>
> **Périmètre exécuté par défaut** : `apps/desktop/vitest.config.ts` n'inclut que `tests/unit/**` (DEV-05). Le reste ne s'exécute que par une configuration dédiée.

## 1. Vue d'ensemble

| Mesure | Valeur |
|---|---:|
| Fichiers de test qui citent `getSession` | 46 |
| … qui **remplacent entièrement** le module `@/lib/api/auth` (`vi.mock` sans `importOriginal`) | **40** : 25 dans `tests/unit/**`, 15 hors du périmètre par défaut |
| … qui le simulent **partiellement** (`importOriginal`) | 1 (`m09-lot1-securite-tresorerie.test.ts`) |
| … qui exécutent la **vraie** `getSession()` | 3 : `tenant-isolation-hardening`, `m09-lot1` (bloc C1, via `importActual`), harnais 08 `00-harness-smoke` |
| … qui ne citent qu'un **homonyme** (`supabase.auth.getSession`) | 2 : `supabase-session-logout`, et une partie de `tenant-isolation-hardening` (l. 126) |

**Conséquence.** Dans la grande majorité des tests, la session est **imposée**. Ces tests vérifient les actions **pour un rôle donné**. Ils ne disent rien de la validité, de l'expiration ou de la révocation de la session.

## 2. Couverture par comportement

| Comportement | Test | Origine | Périmètre | Statut statique | Historique |
|---|---|---|---|---|---|
| **Signature valide reconnue** | `tests/audit-08/lot-0/00-harness-smoke.audit.test.ts:67` (H0.3) | [NON-SUIVI] | Hors périmètre par défaut (harnais 08) | Écrit | Harnais 08 : 88/88 lors des exécutions ciblées du 24/11 (ADR-0093 à 0096, source interne) |
| **Signature falsifiée ou mauvaise clé** | `tests/integration/phase4-security.test.ts:58, 74` | [HEAD] | Hors périmètre | Écrit. Importe `@/app/api/auth/login/route`, **absente** : vraisemblablement cassé (NON VÉRIFIÉ) | Aucune exécution récente documentée |
| **Expiration (`exp`)** | **Aucun test dédié** à `getSession`. `tenant-isolation-hardening` et `hub-channel` citent des expirations dans d'autres contextes | — | — | **ABSENT** | — |
| **Inactivité** | `tests/unit/m09-lot1-securite-tresorerie.test.ts:26-89` (C1, 4 tests) ; `tests/unit/components/session-idle-guard.test.tsx:34-59` (4 tests, côté interface) | [NON-SUIVI] | Défaut | Écrits | 24/11 : lot 1, 44 fichiers et 274 tests réussis (ADR-0093, exécution **ciblée**) |
| **Déconnexion** (`logoutUser`) | Seulement par simulation dans `session-idle-guard.test.tsx` (interface). **Aucun test** ne vérifie la suppression du cookie ni `forgetSession` côté serveur | [NON-SUIVI] | Défaut | **PARTIEL** | idem |
| **Déconnexion Supabase** (homonyme, sans rapport avec AUTH-01) | `tests/unit/supabase-session-logout.test.ts` | [NON-SUIVI] | Défaut | Écrit | Résultat non consolidé |
| **Utilisateur désactivé, session refusée** | `tests/unit/security/tenant-isolation-hardening.test.ts:418-423` (**A8**) | [NON-SUIVI] | Défaut | Écrit ; **rouge volontaire**, conçu pour échouer tant qu'AUTH-01 n'est pas corrigé | Suite : 26 échecs volontaires au 18/11, 25 au 24/11 ; résultat individuel d'A8 **non consolidé** |
| **Utilisateur supprimé, session refusée** | Même fichier, l. 425-430 (**A9**) | [NON-SUIVI] | Défaut | idem | idem |
| **Rétrogradation d'un administrateur** (cookie « admin », base « user ») | **Aucun** | — | — | **ABSENT** | — |
| **Rôle fourni par le navigateur ignoré (Cloud)** | Même fichier, l. 462 (**B2**, F1) | [NON-SUIVI] | Défaut | Rouge volontaire | idem |
| **Refus du superadmin** | Même fichier, l. 509 (B8, contrôle positif) | [NON-SUIVI] | Défaut | Écrit | idem |
| **Révocation individuelle ou globale** | **Aucun** (« revocation » n'apparaît que pour Supabase) | — | — | **ABSENT** | — |
| **Redémarrage du serveur** (secret persistant, `Map` vidée) | **Aucun** | — | — | **ABSENT** | — |
| **Contrôle des rôles par le proxy** | `tests/unit/security-audit-rbac.test.ts:40, 58` [HEAD] ; `tests/security/auth*.test.ts` [HEAD] | Mixte | `tests/unit` : défaut ; `tests/security` : hors périmètre | Les tests de `tests/security` visent des routes `/api/*` absentes : vraisemblablement périmés (NON VÉRIFIÉ) | Non documenté |
| **Protection de l'administrateur contre sa propre rétrogradation ou suppression** | `tests/integration/phase8-users.test.ts:75, 101` | [HEAD] | Hors périmètre | Importe `@/app/api/users/route`, **absente** : vraisemblablement cassé | — |

## 3. Les 15 tests désignés par Graphify

Tous **simulent** `getSession` ([02](02-GRAPH-EDGE-VERIFICATION.md)) et sont hors du périmètre par défaut. Ils **ne couvrent pas** `getSession()`. Ils couvrent la logique d'actions métier pour une session imposée. Deux d'entre eux, `phase8-users` et `phase4-security` (ce dernier n'étant pas dans la liste des 15), importent des routes qui n'existent plus.

## 4. Tests absents qu'une correction d'AUTH-01 devrait apporter

1. **Rétrogradation** : un cookie signé « admin » pour un utilisateur passé « user » en base doit être refusé sur une action administrateur (par exemple `updateSettings`, `getUsers`, `deletePayment`).
2. **Désactivation en cours de session** : une première action réussit, l'utilisateur est désactivé, la seconde action est refusée. Ce test complète A8.
3. **Changement de mot de passe par l'administrateur** : les sessions existantes de la personne sont invalidées, si cette règle est retenue.
4. **Déconnexion côté serveur** : un cookie conservé après `logoutUser` est refusé, si une révocation côté serveur est retenue.
5. **Expiration** : `exp` dépassé conduit à `null`.
6. **Redémarrage** : comportement voulu documenté. Le secret est persistant, et les délais d'inactivité repartent à zéro.
7. **Proxy** : vérification que le proxy reste « optimiste » (cookie seul) et ne charge pas la base. Ce test est à rapprocher de M08-023.
