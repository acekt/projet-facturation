# 04 — Impact d'une correction éventuelle d'AUTH-01

> **Étude sans modification de code.** Aucune solution n'est retenue ici ; les approches sont comparées dans [06](06-RECOMMENDATIONS.md). Les estimations de coût sont **statiques** : aucune mesure n'a été faite.

## 1. Hypothèse étudiée : relire l'utilisateur en base dans `getSession()`

L'hypothèse consiste à ajouter, après la vérification HMAC :
- une lecture `SELECT role, is_active, deletedAt, tenant_id FROM users WHERE id = ?` ;
- un refus si l'utilisateur est absent, inactif ou supprimé ;
- le remplacement de `role` et `tenantId` par les valeurs lues en base.

### 1.1 Parcours concernés

| Parcours | Appels de `getSession` | Effet de la relecture |
|---|---:|---|
| Toute requête via `proxy.ts` | 1 par requête, préchargements et requêtes RSC compris | **Problème majeur** (voir §2) |
| Chargement initial (`getInitialAppBootstrap`, 16 actions en parallèle) | Jusqu'à 18 | 18 lectures de clé primaire par chargement |
| Server Actions métier (67 appels, 18 fichiers) | 1, plus le proxy | 1 lecture par action |
| `touchSessionActivity` | 1 par minute | 1 lecture par minute |
| `runCloudSync` | 1 toutes les 5 minutes (Cloud activé) | Négligeable |
| `app/page.tsx` | 1, plus une relecture déjà présente | Doublon, qui pourrait être supprimé |

### 1.2 Coût SQLite

- La requête est une recherche par **clé primaire** (`users.id`), sur une table de quelques lignes (une entreprise, quelques utilisateurs). Avec `better-sqlite3` en mode WAL et une requête préparée, son coût est de l'ordre de la **microseconde**. C'est une estimation : aucune mesure n'a été faite.
- Les lectures sont **synchrones** : elles bloquent la boucle d'évènements le temps de la requête. Sur un chargement initial (18 lectures), l'effet reste négligeable devant les 16 requêtes métier déjà lancées.
- **Transactions** : `getSession` est appelée **avant** les transactions des actions, jamais à l'intérieur (les services n'appellent pas `getSession`). Une lecture en mode WAL ne bloque pas les écritures. Aucun risque d'interblocage n'a été identifié.
- **Répétitions** : sans mémorisation par requête, les 18 lectures du chargement initial sont redondantes. `React.cache` est recommandé par Next pour les composants serveur ; son comportement dans les Server Actions appelées en parallèle n'a **pas été vérifié** dans la documentation locale (NON VÉRIFIÉ).

## 2. Point bloquant : `getSession` est partagée par le proxy

| Fait | Preuve |
|---|---|
| `proxy.ts` importe `getSession` depuis `@/lib/api/auth` | `proxy.ts:3` [HEAD] |
| Le module d'inactivité a été **volontairement** écrit sans dépendance à la base, *parce que* `getSession` est utilisée par `proxy.ts` | Commentaire de `lib/api/session-activity.ts:5-6` [NON-SUIVI] ; `lib/db.ts:216-217` |
| Next 16 : le proxy s'exécute sur le runtime Node.js, sur **chaque route, préchargements compris**. Il doit faire des vérifications « optimistes » à partir du cookie et **éviter les vérifications en base**, pour des raisons de performance | `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md` §Runtime ; `…/02-guides/authentication.md` l. 1026-1036 |
| Next 16 recommande de placer les contrôles d'autorisation dans une couche d'accès aux données (DAL, `verifySession()` mémorisée), au plus près des données, et de ne pas compter sur le seul proxy | `authentication.md` l. 1121, 1131-1190 ; `proxy.md` (encadré sur les Server Functions) |
| Un test vérifie que le pré-rendu des pages ne touche pas la base (M08-023) | `tests/unit/pages-no-db-at-prerender.test.ts` [NON-SUIVI] |

**Conséquence.** Une requête en base ajoutée **dans `getSession()` elle-même** aurait quatre effets :
1. elle importerait `lib/db.ts`, et donc `better-sqlite3`, dans le paquet du proxy ;
2. elle ajouterait une lecture à chaque requête, préchargements compris ;
3. elle irait à l'encontre de la recommandation de Next ;
4. elle risquerait de casser l'invariant « pas de base au pré-rendu » (M08-023).

Il serait plus sûr de **séparer** deux fonctions :
- une lecture « optimiste », cookie seul, pour le proxy ;
- une vérification « faisant autorité », avec relecture, pour les actions et les pages.

## 3. Effets sur les autres parcours

| Domaine | Effet attendu d'une relecture côté actions | Risque de régression |
|---|---|---|
| **Système de permissions** | `Permissions.x(role)` reçoit le rôle relu en base au lieu de celui du cookie : effet voulu. Les fonctions de `lib/permissions.ts` ne changent pas | Faible |
| **Server Actions** | Les 18 fichiers continuent de recevoir un objet session de même forme, si la nouvelle fonction garde la même interface. Il faut prévoir un message clair pour « Compte désactivé » | Moyen : le message d'erreur et le retour à la connexion dans l'interface sont à prévoir |
| **Assistant d'installation** (`setupApp`, `enrollExistingTenant`) | Le cookie est émis juste après l'insertion de l'administrateur : la ligne `users` existe. À vérifier pour `enrollExistingTenant`, qui crée l'utilisateur à partir du Cloud | Faible à moyen |
| **Connexion locale** (`loginUser`) | Refuse déjà `is_active = 0` (`auth.actions.ts:207`) ; pas de changement | Faible |
| **Connexion Cloud** (`syncSupabaseSession`) | Crée ou met à jour la ligne `users` locale avant d'émettre le cookie. La relecture **corrigerait en partie F1** : le rôle viendrait de la base locale, mais cette base aura été écrite avec le rôle fourni par l'appelant. F1 doit être corrigé séparément | Moyen : les deux corrections sont liées |
| **Hors connexion** | Tout est local (SQLite) : aucune dépendance réseau ajoutée | Nul |
| **Synchronisation Cloud** | `runCloudSync` ne vérifie que la présence de la session ; une relecture refuserait un compte désactivé, ce qui est l'effet voulu. Une synchronisation descendante qui changerait `role` ou `is_active` agirait immédiatement | Faible |
| **Délai d'inactivité** | Indépendant ; peut rester tel quel | Nul |
| **Copilot** | `resolveCopilotContext` bénéficierait de la relecture ; le repli sans session (F6) reste à corriger séparément | Faible |
| **Tenant** | Relire `tenant_id` en base supprimerait la dépendance au `tenantId` du cookie. Il faut en revanche le coordonner avec F4 et F5 (`resolveActiveTenantId`, `buildTenantFilter`) | Moyen |

## 4. Effets sur les tests

| Groupe | Fichiers | Effet d'une relecture placée dans une **nouvelle** fonction appelée par les actions |
|---|---:|---|
| Tests qui simulent tout le module `@/lib/api/auth` (`vi.mock(...)` avec `getSession: vi.fn()`) | 26 dans `tests/unit/**` (25 remplacent tout le module, 1 partiellement), 15 hors périmètre par défaut | Si les actions appellent une **nouvelle** fonction exportée du même module, la simulation doit aussi la fournir. Sinon, elle serait `undefined` (simulation partielle) ou les tests échoueraient. **Risque élevé de régression des tests** ; le choix de l'interface est donc décisif |
| Tests qui utilisent le vrai `getSession` avec une base de test (`tenant-isolation-hardening`, harnais 08) | 2 | Ils créent des lignes `users` ; la relecture devrait passer. **A8 et A9 deviendraient verts** |
| `m09-lot1-securite-tresorerie` (C1, inactivité) | 1 | Utilise le vrai `getSession` (`importActual`) avec un `userId` sans ligne en base. Si la relecture était placée **dans** `getSession`, ces 4 tests échoueraient. Ils ne seraient pas touchés si la relecture était placée ailleurs |
| Tests périmés visant `/api/users` et `/api/auth/login` (`integration/phase4-security`, `phase8-users`, `tests/security/*`) | Plusieurs | Déjà vraisemblablement cassés (routes absentes) ; sans rapport |

## 5. Risques de régression, par ordre d'importance

1. **Paquet du proxy** : une dépendance à SQLite introduite dans le proxy (si la relecture est placée dans `getSession`).
2. **Tests simulés** : 25 fichiers de `tests/unit/**` (et 15 hors périmètre) qui remplacent tout le module, à adapter si l'interface du module change.
3. **Interface** : un utilisateur désactivé doit être renvoyé proprement à la connexion. Aujourd'hui, seule l'erreur de l'action s'afficherait, puisque `getMe` n'est pas utilisée.
4. **Chargement initial** : 18 lectures redondantes sans mémorisation (coût faible, mais évitable).
5. **Interaction avec F1, F4 et F5** : à corriger dans un ordre cohérent ([06](06-RECOMMENDATIONS.md)).
