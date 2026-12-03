# 06 — Solutions possibles et recommandations

> **Aucune correction n'a été faite.** Ce document compare des approches, il n'en impose aucune ; le choix appartient à l'utilisateur. Il s'appuie sur [03](03-AUTH-01-DEEP-DIVE.md), pour le problème, et sur [04](04-REGRESSION-IMPACT.md), pour les impacts.

## 1. Contraintes qui s'imposent à toute solution

| # | Contrainte | Source |
|---:|---|---|
| C1 | Le **proxy** doit rester une vérification « optimiste », fondée sur le cookie seul, sans base de données (documentation Next 16) | `proxy.md` §Runtime ; `authentication.md` l. 1026-1036 |
| C2 | Le vrai contrôle doit se faire au plus près des données : dans les Server Actions et les pages | `authentication.md` l. 1121-1190 ; `proxy.md` (Server Functions) |
| C3 | `lib/api/auth.ts` ne doit pas importer `lib/db.ts`, car le proxy l'importe. Le précédent du délai d'inactivité utilise un **résolveur** enregistré par `lib/db.ts` | `session-activity.ts:5-6` ; `lib/db.ts:216-232` |
| C4 | 40 fichiers de test remplacent tout le module `@/lib/api/auth`. Toute **nouvelle** fonction appelée par les actions doit y être ajoutée, sinon les tests cassent | [05](05-TEST-COVERAGE.md) §1 |
| C5 | Une migration de schéma prendrait le numéro **0015**. Ce numéro est aussi envisagé pour les index de la migration 0010 (D-06 de la mission 10) : il faut coordonner la numérotation | `docs/mission-10-preparation/10-USER-DECISIONS.md` |
| C6 | Rien ne doit être corrigé avant le versionnement du travail existant (R-01, mission 10) | Plan de la mission 10 |

## 2. Approches comparées

### A. Relire l'utilisateur en base à chaque contrôle

Lecture `SELECT role, is_active, deletedAt, tenant_id FROM users WHERE id = ?`. Refus si l'utilisateur est absent, inactif ou supprimé. Le rôle et le tenant viennent ensuite **de la base**.

| Avantages | Limites | Coût |
|---|---|---|
| Corrige la désactivation (A8), la suppression (A9) **et la rétrogradation**, dès l'action suivante | N'invalide pas un cookie copié après déconnexion | 1 lecture de clé primaire par appel ; jusqu'à 18 au chargement initial, si rien n'est mémorisé |
| Aucune migration | Le refus doit être géré dans l'interface (retour à la connexion) | Faible |
| Le rôle du cookie n'est plus jamais utilisé pour autoriser | Le tenant relu en base est lié à F4 et F5 | — |

**Deux placements possibles :**
- **A1, dans `getSession` par un résolveur** enregistré par `lib/db.ts` (même méthode que l'inactivité), avec une option pour que le proxy n'en dépende pas.
  - L'interface de `getSession` est inchangée : **les 40 simulations de test restent valables**.
  - Le harnais réel (`tenant-isolation-hardening`) ferait passer A8 et A9 au vert.
  - Les tests d'inactivité de `m09-lot1`, qui ne chargent pas `lib/db.ts`, ne seraient pas touchés. À vérifier.
- **A2, dans une nouvelle fonction** de couche d'accès aux données (`requireSession()`, par exemple), appelée par les actions.
  - La séparation est plus claire et conforme à la documentation Next.
  - Mais il faut modifier **67 points d'appel** et **40 fichiers de test**.

### B. Version de session (compteur de révocation par utilisateur)

Une colonne `users.session_version`, copiée dans le cookie à la connexion, est incrémentée à chaque désactivation, changement de rôle, réinitialisation de mot de passe ou « déconnecter partout ». La session est refusée si la version du cookie diffère de celle en base.

| Avantages | Limites | Coût |
|---|---|---|
| Révocation **globale par utilisateur**, déclenchée explicitement | Demande une **migration** (C5) et un incrément à chaque point de modification (`updateUser`, `deleteUser`, `changeOwnPassword`…) | Lecture en base identique à A, pour comparer les versions |
| Permet « déconnecter toutes mes sessions » | Seule, elle laisse le rôle du cookie en usage jusqu'à l'incrément. Un oubli d'incrément rouvre la faille | Moyen |
| Invalide les anciens cookies après un changement de mot de passe | — | — |

### C. Sessions enregistrées côté serveur (révocation individuelle)

Une table `sessions(id, user_id, created_at, expires_at, revoked_at, last_activity)`. Le cookie ne porte plus que l'identifiant de session, signé. La déconnexion met `revoked_at`.

| Avantages | Limites | Coût |
|---|---|---|
| Révocation **individuelle** réelle : un cookie copié après déconnexion est refusé | Changement d'architecture : migration, nettoyage des sessions expirées, et exclusion de la table de la synchronisation Cloud | **Élevé** |
| L'inactivité pourrait être **persistée** : elle survivrait au redémarrage | Écriture en base à chaque activité, ou par lots | Écritures supplémentaires |
| Journal précis des sessions | Plus de code de sécurité à maintenir ; tous les points d'émission du cookie à réécrire (5) | — |

### D. Combinaisons

| Combinaison | Couverture | Coût |
|---|---|---|
| **A1 seul** | Désactivation, suppression et rétrogradation : immédiat | Faible ; aucune migration |
| **A + B** (une seule lecture : rôle, statut, version) | Ajoute la révocation volontaire de toutes les sessions d'un utilisateur et l'invalidation après changement de mot de passe | Moyen ; une migration |
| **A + C** | Couverture complète, cookie copié compris | Élevé |
| **A + durée de cookie réduite** (par exemple 12 h au lieu de 7 jours, avec renouvellement glissant) | Réduit la fenêtre d'exposition du cookie copié, sans table | Faible ; change le parcours de reconnexion |

## 3. Recommandation (à valider)

1. **Court terme (P1, R-12 de l'audit 360), approche A1.**
   - La relecture passe par un résolveur dans `getSession`, que le proxy appelle en mode « cookie seul ».
   - C'est le meilleur rapport entre couverture et risque de régression : aucune migration, interface inchangée, simulations de test intactes, A8 et A9 au vert.
   - Mémoriser la relecture **par requête** si la vérification dans les Server Actions le permet (NON VÉRIFIÉ, §4).
2. **Ensemble, dans le même lot** :
   - faire porter les contrôles de rôle sur le rôle **relu en base**, y compris dans `resolveCopilotContext`, et supprimer la valeur `'admin'` par défaut ;
   - ajouter le test de **rétrogradation** et le test de **désactivation en cours de session** ([05](05-TEST-COVERAGE.md) §4) ;
   - gérer le refus dans l'interface : retour propre à la connexion. `getMe` pourrait servir, ou être supprimée si elle reste inutilisée.
3. **Ensuite (P2), si le besoin est confirmé** : l'approche B, avec la migration 0015 ou 0016 selon D-06, pour « déconnecter partout » et l'invalidation après changement de mot de passe.
4. **Seulement si l'application devient multi-postes avec un serveur partagé** : l'approche C.

## 4. Ordre avec les autres corrections

```mermaid
flowchart LR
  R01[R-01 Versionner le travail\nmission 10] --> F1[F1 syncSupabaseSession\nrôle et tenant vérifiés]
  F1 --> AUTH[AUTH-01 relecture A1]
  F45[F4 / F5 tenant strict] --> AUTH
  AUTH --> T[Tests : rétrogradation,\ndésactivation, A8, A9 verts]
  AUTH -. option .-> B[B : session_version\nmigration coordonnée avec D-06]
```

- **F1 avant AUTH-01** : sinon, la relecture fait autorité sur une base locale que la connexion Cloud peut encore remplir avec un rôle fourni par l'appelant.
- **F4 et F5 avec AUTH-01** : la relecture fournit `tenant_id`, et le repli de F5 sur le premier administrateur doit disparaître en même temps.

## 5. Points à vérifier avant de choisir

| Point | Pourquoi | Comment (dans une mission autorisée) |
|---|---|---|
| Mémorisation par requête dans les Server Actions (`React.cache` ou équivalent) | Éviter 18 lectures au chargement initial | Consulter la documentation Next 16 locale ; test ciblé |
| Ordre de chargement du proxy et des actions (résolveurs sur `globalThis`) | Le délai d'inactivité dépend déjà de cet ordre | Test au démarrage ; journal |
| Comportement réel d'une application chargée face à une action refusée | Retour à la connexion attendu | Parcours Playwright sur une **copie** de la base |
| Résultats actuels d'A8 et A9 | Confirmer qu'ils échouent bien aujourd'hui pour cette raison | Exécution ciblée de la suite d'isolation, sur autorisation |

## 6. Ce que cette mission établit

| Question | Réponse |
|---|---|
| Quels composants dépendent de `getSession()` ? | 20 fichiers applicatifs, **67 appels directs** : 18 fichiers d'actions, `app/page.tsx` et `proxy.ts`. Aucun service, aucun dépôt ([01](01-GETSESSION-DEPENDENCY-MAP.md)) |
| Les 15 liens déduits de Graphify ? | **15 sur 15 sont des simulations (MOCK)** dans des tests non exécutés par défaut. Il n'y a aucune dépendance réelle ([02](02-GRAPH-EDGE-VERIFICATION.md)) |
| Quels tests sont réellement concernés ? | 3 exécutent la vraie fonction. A8 et A9 décrivent AUTH-01. La **rétrogradation, l'expiration et la révocation ne sont pas testées** ([05](05-TEST-COVERAGE.md)) |
| AUTH-01 est-il confirmé dans le code ? | **Oui, statiquement.** Aucune relecture en base dans `getSession`, rôle tiré du cookie, aucune session côté serveur, aucun mécanisme de révocation ([03](03-AUTH-01-DEEP-DIVE.md)). Le cas le plus grave est la rétrogradation d'un administrateur |
| Comment corriger sans régression ? | Garder le proxy en lecture du cookie seul, relire l'utilisateur côté actions par un résolveur (A1), corriger F1 avant, F4 et F5 en même temps, et ajouter les tests manquants ([04](04-REGRESSION-IMPACT.md)) |
