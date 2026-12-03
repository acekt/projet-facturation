# 03 — AUTH-01 : absence de révocation des sessions (analyse approfondie)

> **Investigation statique, 03/12/2026.** Constat d'origine : AUTH-01 et SEC-11 dans [l'audit 360](../audit-360/10-SECURITY-AUDIT.md). Chaque affirmation est appuyée par un fichier et des lignes ; les chemins sont relatifs à `apps/desktop/`. **Aucun comportement n'a été observé à l'exécution.**

## 1. Le fonctionnement actuel, étape par étape

| # | Étape | Mécanisme | Preuve |
|---:|---|---|---|
| 1 | **Création de la session** | Cinq points d'émission construisent la charge `{ userId, name, role, tenantId, force_password_change, exp }`, avec `exp = maintenant + 7 jours` :<br>– `loginUser` ;<br>– `changeOwnPassword` ;<br>– `syncSupabaseSession` (connexion Cloud) ;<br>– `setupApp` et `enrollExistingTenant` (assistant d'installation) | `auth.actions.ts:236-247, 437-446, 549-559` [LOCAL-MODIFIÉ] ; `setup.actions.ts:59-68, 109-118` [LOCAL-MODIFIÉ] ; `SESSION_MAX_AGE_SECONDS = 7 j`, `auth.actions.ts:19` |
| 2 | **Signature du cookie** | HMAC-SHA256 avec `SESSION_SECRET`, format `base64(JSON).base64(signature)`. Le contenu est **signé mais pas chiffré** : il reste lisible | `lib/api/auth.ts:40-53` |
| 3 | **Transmission au navigateur** | Cookie `auth_session` en `httpOnly`, `path=/`, `maxAge` de 7 jours. `secure` est actif en production seulement. Aucune option `sameSite` (valeur par défaut du navigateur) | `auth.actions.ts:266-273` |
| 4 | **Validation** | `getSession()` : lecture du cookie, vérification HMAC, décodage | `lib/api/auth.ts:87-106` |
| 5 | **Expiration** | `session.exp < Date.now()` entraîne un refus | `lib/api/auth.ts:107-109` |
| 6 | **Inactivité** | `isSessionIdle(userId:exp)` : une `Map` **en mémoire du processus** (`globalThis`) mémorise la dernière activité. Le délai vient de `settings.sessionTimeout` (60 min par défaut, 0 = jamais), lu par un « résolveur » que `lib/db.ts` enregistre, avec un cache de 30 s | `lib/api/session-activity.ts:20-70` [NON-SUIVI] ; `lib/db.ts:216-232` [LOCAL-MODIFIÉ] |
| 7 | **Récupération du rôle** | `session.role`, lu **dans le cookie** | Toutes les actions, par exemple `user.actions.ts:128` |
| 8 | **Contrôle des permissions** | `session.role === 'admin'`, ou `Permissions.x(session.role, isOwner)`. Ce sont des **fonctions pures du rôle reçu**, sans lecture de la base | `lib/permissions.ts:14-35` [NON-SUIVI] ; `proxy.ts:85-98` [HEAD] |
| 9 | **Déconnexion** | `logoutUser` : journal d'audit, `forgetSession` (retrait de la `Map`), puis `cookies().delete('auth_session')` | `auth.actions.ts:297-319` |
| 10 | **Désactivation ou rétrogradation** | `updateUser` et `deleteUser` font un `UPDATE users SET role = …`, `is_active = 0` ou `deletedAt = …`. **Aucune action sur les sessions** : ni registre, ni version, ni appel à `forgetSession` | `user.actions.ts:178-198, 236` [LOCAL-MODIFIÉ] |

## 2. Réponses aux questions

**L'identité est-elle relue en base à chaque appel ?**

**Non.** `getSession()` ne contient aucune requête (`lib/api/auth.ts:87-118`). Il n'existe que deux relectures de `users` :
- `app/page.tsx:24-27` [HEAD], au rendu serveur de la page `/` ;
- `getMe()` (`auth.actions.ts:322-345`), qui n'a **aucun appelant** dans le code.

`resolveActiveTenantId` ne lit `users` que si le cookie ne contient pas de `tenantId` (`lib/api/tenant.ts:25-27`).

**Le rôle est-il uniquement contenu dans le cookie ?**

**Oui, pour toutes les décisions d'autorisation** : le proxy, les 18 fichiers d'actions et `Permissions`. Seule `app/page.tsx` relit le rôle en base, et uniquement pour refuser le superadmin.

**Que se passe-t-il quand un administrateur désactive un utilisateur déjà connecté ?**

Il faut distinguer trois cas :
- **Server Actions** : elles restent accessibles avec l'ancien cookie, jusqu'à son expiration (au plus 7 jours) ou jusqu'au délai d'inactivité.
- **Rechargement complet de la page `/`** (F5 ou redémarrage de la fenêtre) : `app/page.tsx` relit `users` et redirige vers `/login`. Mais elle ne supprime pas le cookie, et le proxy laisse passer la redirection.
- **Interface déjà chargée** : c'est une application d'une seule page, qui ne recharge pas `/`. L'utilisateur continue donc à lire et à écrire.

Le test A8 décrit exactement ce cas : « Un utilisateur désactivé conserve l'accès via son cookie » (`tests/unit/security/tenant-isolation-hardening.test.ts:418-423`). C'est un test rouge volontaire. Le cas d'un utilisateur **supprimé** (A9, l. 425-430) est identique.

**Que se passe-t-il quand un administrateur rétrograde un administrateur en opérateur ?**

L'ancien administrateur **garde tous les droits d'administrateur** tant que son cookie est valide : écrans administrateur (proxy), utilisateurs, paramètres, annulation de factures et de paiements, livre, catalogue. La raison : `role: 'admin'` est signé dans son cookie, et toutes les vérifications lisent `session.role`. Même un rechargement de la page `/` ne corrige rien, puisque `app/page.tsx` ne compare pas le rôle en base au rôle du cookie. **Aucun test ne couvre ce cas.**

**La déconnexion invalide-t-elle seulement le cookie, ou aussi une session côté serveur ?**

Elle invalide **seulement le cookie** du navigateur et l'entrée d'inactivité en mémoire. Il n'existe **pas de session côté serveur**. Une copie du cookie faite avant la déconnexion reste **valable** jusqu'à `exp` :
- si le délai d'inactivité est désactivé (`0`) ;
- ou si l'entrée d'inactivité est recréée. En effet, `isSessionIdle` réinitialise une clé inconnue à « maintenant » (`session-activity.ts:61-63`), et c'est précisément le cas d'une clé retirée par `forgetSession`.

Cette conclusion est statique et NON VÉRIFIÉE à l'exécution.

**Existe-t-il un identifiant de session enregistré en base ?**

**Non.** Aucune table de sessions, aucun `session_id`, aucune colonne `session_version` ou `token_version`. La recherche de `session_version`, `token_version` et `revok` dans `user.actions.ts` et `UserRepository.ts` ne donne rien. La seule clé est la paire `userId:exp`, en mémoire.

**Existe-t-il un mécanisme de révocation globale ou individuelle ?**

**Non.**
- La seule révocation globale *de fait* serait de changer `SESSION_SECRET`, c'est-à-dire de supprimer ou modifier `%APPDATA%\Facturier\secrets.json` (`main/secrets.js:14-38`). Mais cela invalide aussi `PASSWORD_SALT`, et donc les anciens hachages ([audit 360, 15 §4](../audit-360/15-OPERATIONS-MAINTENANCE.md)).
- Un changement de mot de passe par l'administrateur (`updateUser` avec `password`) n'invalide pas les sessions de la personne concernée.
- `changeOwnPassword` émet un nouveau cookie, mais **l'ancien reste valide**.

**Le contrôle d'inactivité dépend-il uniquement de la mémoire du processus ?**

**Oui** : c'est une `Map` sur `globalThis` (`session-activity.ts:18-24`). Le délai lui-même est lu en base, avec un cache de 30 s. Par ailleurs, le résolveur n'est enregistré que lorsque `lib/db.ts` est chargé dans le processus. Avant cela, `getIdleTimeoutMinutes()` renvoie `null`, et aucun délai n'est appliqué (`session-activity.ts:40-48`). L'ordre de chargement entre le proxy et les actions n'a pas été vérifié à l'exécution.

**Que se passe-t-il au redémarrage du serveur ?**

- `SESSION_SECRET` est **persistant** (`secrets.json`). Les cookies émis avant le redémarrage **restent valides** jusqu'à `exp`.
- La `Map` d'inactivité est **vidée** : chaque session déjà émise repart d'une activité fixée à l'instant de sa première vérification (`session-activity.ts:52-63`). Un redémarrage **remet donc à zéro** le délai d'inactivité de tous les cookies existants.
- Le limiteur de tentatives de connexion, lui aussi en mémoire, est remis à zéro (SEC-10).

**Tous les consommateurs vérifient-ils correctement les permissions ?**

**Avec le rôle du cookie, oui pour la plupart ; quatre exceptions sont notables** :

| Consommateur | Constat | Lien |
|---|---|---|
| `resolveCopilotContext` (`ai-copilot.actions.ts:130-150`) | Sans session, prend le contexte du premier utilisateur actif, administrateur de préférence ; rôle `'admin'` par défaut | F6, SEC-05 |
| `addCustomSelectOptionAction` et `removeCustomSelectOptionAction` | Présence de la session seulement, aucun rôle exigé | API-01 |
| `getSettings` | Renvoie `smtpPass` à toute session valide | SEC-06 |
| `syncSupabaseSession` | Émet un cookie dont le rôle vient de l'appelant | F1, SEC-01 |

**Le défaut AUTH-01 les concerne tous** : un rôle ou un statut périmé y est accepté.

## 3. Synthèse du risque

| Scénario | Effet aujourd'hui | Durée maximale | Gravité |
|---|---|---|---|
| Opérateur désactivé (départ, faute) avec l'interface ouverte | Garde l'accès en lecture et en écriture | Jusqu'à 7 jours, ou jusqu'au délai d'inactivité (60 min par défaut) s'il n'utilise plus l'interface | Moyenne : un seul poste, mais des données financières |
| Administrateur rétrogradé en opérateur | Garde **tous** les droits d'administrateur, même après rechargement de la page | 7 jours ou délai d'inactivité | **Élevée** : contournement complet du modèle de droits |
| Utilisateur supprimé (*soft delete*) | Comme un utilisateur désactivé (A9) | idem | Moyenne |
| Cookie copié, puis déconnexion | Le cookie copié reste valable | 7 jours, si le délai d'inactivité est désactivé ou réinitialisé | Faible à moyenne : cela suppose un accès au profil du navigateur Electron |
| Redémarrage de l'application | Les délais d'inactivité repartent à zéro | — | Faible |

**Facteur atténuant propre au desktop.** L'application est mono-poste. Le serveur écoute sur `127.0.0.1` ([audit 360, 03](../audit-360/03-TECHNICAL-ARCHITECTURE.md)), et le cookie vit dans le profil Electron de la machine. Le risque concerne donc surtout **un poste partagé**, où plusieurs personnes utilisent la même installation.
