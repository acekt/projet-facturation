# 09 — Authentification et gestion des accès

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).
>
> **Principe.** On distingue toujours ce que l'interface **masque** de ce que le serveur **refuse**. Seul le refus du serveur constitue une protection.

## 1. Desktop : mécanismes d'authentification

| Mécanisme | Implémentation | Qui décide | Statut |
|---|---|---|---|
| **Inscription** | Il n'y a pas d'inscription libre. Le premier administrateur est créé par l'assistant (`setupApp`, refusé si l'application est déjà initialisée : `setup.actions.ts:22`). Les comptes suivants sont créés par l'administrateur (`user.actions.ts`) | Serveur | CONFIRMÉ |
| **Connexion locale** | `loginUser` (`auth.actions.ts:139+`). Identifiant ou e-mail, sans tenir compte de la casse. bcrypt (`bcrypt.compare`), avec une comparaison factice si l'utilisateur est inconnu (contre l'attaque temporelle). Ancien hachage `sha256(mot de passe + PASSWORD_SALT)` accepté puis **converti en bcrypt** à la connexion (l.119-131) | Serveur | CONFIRMÉ [LOCAL-MODIFIÉ] |
| **Limitation des tentatives** | 5 échecs en 15 min, puis blocage de 15 min, par identifiant. Compteur **en mémoire** (`Map`), remis à zéro à chaque redémarrage du serveur (l.30-73) | Serveur | CONFIRMÉ ([SEC-10](21-EVIDENCE-REGISTER.md)) |
| **Connexion cloud** (si le Cloud est activé) | Le renderer s'authentifie auprès de Supabase (`lib/auth/supabaseSession.ts`, clé anon). Il appelle ensuite `syncSupabaseSession({...})` avec le rôle et le tenant **qu'il a lui-même déterminés** (`login-client.tsx:205-216`). Le serveur crée ou met à jour l'utilisateur local et émet le cookie **sans vérifier de jeton** (`auth.actions.ts:468-570`) | **Navigateur** (défaut F1) | CONFIRMÉ ([SEC-01](21-EVIDENCE-REGISTER.md)) |
| **Déconnexion** | `logoutUser(reason?)` : journal d'audit, oubli de l'activité, suppression du cookie (l.297-320) | Serveur | CONFIRMÉ |
| **Changement de mot de passe** | `changeOwnPassword`, avec vérification de l'ancien et refus d'un mot de passe identique. Changement imposé à la première connexion (`force_password_change`) | Serveur | CONFIRMÉ |
| **Mot de passe oublié** | Seulement par e-mail via Supabase (`resetPasswordForEmail`, `login-client.tsx:301`), donc **indisponible sans Cloud**. Hors Cloud, il faut une réinitialisation par l'administrateur (`user.actions.ts`) | Supabase / administrateur | CONFIRMÉ |
| **Vérification d'adresse e-mail** | Aucune côté desktop | — | ABSENT |

## 2. Desktop : session

| Élément | Implémentation | Statut |
|---|---|---|
| **Format** | Cookie `auth_session` = `base64(JSON) + "." + HMAC-SHA256`, signé avec `SESSION_SECRET` (`lib/api/auth.ts:40-80`). Il contient `userId`, `name`, `role`, `tenantId` et `exp` | CONFIRMÉ |
| **Attributs** | `httpOnly`, `secure` en production, `maxAge` de 7 jours, `path=/`. `sameSite` n'est pas précisé : la valeur par défaut du navigateur s'applique (`auth.actions.ts:266-270`) | CONFIRMÉ |
| **Expiration** | `exp` est vérifié à chaque `getSession` (l.107) | CONFIRMÉ |
| **Inactivité** | `isSessionIdle` : délai réglé dans Paramètres > Sécurité (15, 30, 60 min, 4 h ou jamais), plus 90 s de tolérance. Registre **en mémoire** (`globalThis`). L'activité est signalée par `touchSessionActivity`, déclenchée par `session-idle-guard.tsx` (ADR-0093) | CONFIRMÉ [NON-SUIVI] |
| **Révocation** | **Il n'existe pas de révocation côté serveur.** `getSession` vérifie la signature, l'expiration et l'inactivité, mais **ne relit ni l'utilisateur ni son rôle en base** (`lib/api/auth.ts:87-118`). Seule la page racine (`app/page.tsx:24-27`) revérifie `is_active` au chargement complet | CONFIRMÉ ([AUTH-01](21-EVIDENCE-REGISTER.md)) |
| **Rotation des secrets** | Elle survient si `secrets.json` est absent ou trop court. Une rotation invalide toutes les sessions, ainsi que les **anciens hachages** non encore convertis en bcrypt. Les hachages bcrypt ne dépendent pas du sel | CONFIRMÉ (`main/secrets.js:17-43`) |
| **Appareils** | Un identifiant de poste est stocké dans `sync_meta.device_id` (`lib/device/deviceId.ts`). Aucune liste des appareils autorisés n'existe côté desktop | CONFIRMÉ |

**Interprétation de [AUTH-01].** Comme l'application est monopage, la page n'est pas rechargée pendant l'utilisation. Un utilisateur **désactivé** ou **rétrogradé** garde donc ses droits dans les actions tant que son cookie n'expire pas (7 jours au plus), qu'il ne se déconnecte pas et que le délai d'inactivité n'est pas atteint. Le risque est réel en multi-utilisateurs sur un même poste. Cette conclusion n'a pas été testée.

## 3. Desktop : rôles et autorisations

| Couche | Rôle | Fichier | Remarque |
|---|---|---|---|
| **Table des droits** | Source unique pour l'interface et le serveur | `lib/permissions.ts` [NON-SUIVI] | 8 règles : `deleteDraftInvoice`, `cancelIssuedInvoice`, `recordPayment`, `cancelPayment`, `issueCreditNote`, `manageOwnQuote`, `refundCreditNote`, `manageCatalog` |
| **Contrôles en dur** | `session.role !== 'admin'` dans les actions d'utilisateurs, de paramètres, d'audit, de clients et de services | `app/actions/*` | Ils ne passent pas par la table unique (couverture partielle de la règle « écrite une seule fois ») |
| **Contrôles de l'interface** | Masquage de « Nouveau service », du menu Utilisateurs et Journal d'audit, des actions d'annulation | `navigation.tsx`, `services.tsx`, `InvoiceViews.tsx` | À titre de confort seulement |
| **`proxy.ts`** | Redirection des requêtes sans session valide. Ses listes de routes réservées à l'administrateur visent des routes **inexistantes** | `proxy.ts:10-16` [HEAD] | Sans effet réel ([ARC-03](21-EVIDENCE-REGISTER.md)) |
| **Refus du super-administrateur** | Rôle `superadmin` refusé, ainsi que les e-mails ou noms contenant « superadmin » | `app/page.tsx:30-34` [HEAD] ; `auth.actions.ts:480-492` | Heuristique par nom ou e-mail |

### Matrice effective des droits (serveur)

| Action | Administrateur | Opérateur | Source |
|---|---|---|---|
| Voir tous les documents de l'organisation | Oui | Oui | ADR-0097 |
| Créer un devis, une facture ou un client | Oui | Oui | actions |
| Modifier, convertir ou marquer un devis | Oui | Les siens seulement | `manageOwnQuote` |
| Supprimer un brouillon de facture | Oui | Les siens seulement | `deleteDraftInvoice` |
| Annuler une facture émise | Oui | Non | `cancelIssuedInvoice` |
| Encaisser une facture | Oui | Oui (toutes) | `recordPayment` |
| Annuler un paiement | Oui | Non | `cancelPayment` |
| Émettre un avoir | Oui | Sur ses factures | `issueCreditNote` |
| Rembourser un avoir | Oui | Non | `refundCreditNote` |
| Gérer le catalogue | Oui | Non | `manageCatalog` |
| Mouvements de stock | Oui | Oui | `stock.actions` |
| Saisie manuelle au livre | Oui | Oui ; suppression de ses propres saisies seulement | `ledger.actions` (mission 09) |
| Listes personnalisables | Oui | **Oui, sans contrôle** | `custom-options.actions.ts` ([API-01](21-EVIDENCE-REGISTER.md)) |
| Utilisateurs, journal d'audit, paramètres (écriture) | Oui | Non | contrôles en dur |
| Lire les paramètres, **y compris le mot de passe SMTP** | Oui | **Oui** | `getSettings` ([SEC-06](21-EVIDENCE-REGISTER.md)) |
| Activer le Cloud | Oui | Non | `cloud-preference.actions.ts` |

## 4. Isolation des données (tenant)

| Mécanisme | Implémentation | Statut |
|---|---|---|
| **Résolution du tenant** | `resolveActiveTenantId(userId, explicit)`. Ordre : tenant explicite, puis tenant de l'utilisateur, puis **tenant du premier administrateur** (`lib/api/tenant.ts:21-53`) | CONFIRMÉ [HEAD] (F5, [SEC-04](21-EVIDENCE-REGISTER.md)) |
| **Filtre SQL** | `buildTenantFilter` renvoie `AND tenant_id = ?`, ou **une chaîne vide si le tenant est absent** (`tenant.ts:58-70`) | CONFIRMÉ [HEAD] (F4, [SEC-03](21-EVIDENCE-REGISTER.md)) |
| **Ré-étiquetage** | `reconcileLocalTenantId` réécrit `tenant_id` dans 11 tables. Appelé par la synchronisation et par `syncSupabaseSession` avec un tenant fourni par le client (`auth.actions.ts:514-518`) | CONFIRMÉ (F2, [SEC-02](21-EVIDENCE-REGISTER.md)) |
| **Contexte réel** | **Une base par poste et, en pratique, un seul tenant par base.** Sur un poste isolé, Cloud désactivé, l'exposition de F4 et F5 se limite au cas d'une base qui contiendrait plusieurs tenants | INTERPRÉTATION |

## 5. Cloud et Hub

| Mécanisme | Implémentation | Statut |
|---|---|---|
| **Authentification** | Supabase Auth (e-mail et mot de passe). Hook JWT `custom_access_token_hook` (migration `20261020_hub_security.sql`) | CONFIRMÉ (SQL présent) ; déploiement NON VÉRIFIÉ |
| **RLS** | Politiques `tenant_isolation_*` fondées sur `private.current_tenant_id()` (migration `20261028_schema_hardening.sql`) | Présence CONFIRMÉE. Efficacité réelle NON VÉRIFIÉE : aucun test exécuté pendant cet audit. Les pgTAP F3 (151/151, le 17/11, branche F3) sont un résultat **historique** sur un **labo local** |
| **Garde du Hub** [HEAD] | `requireSuperadmin` (`apps/web-hub/src/lib/auth/dal.ts:32-100`). Le rôle vient de `profiles.role`, **ou** de la claim `app_metadata.user_role`, **ou** d'une **liste d'e-mails** (`SUPERADMIN_EMAILS`, valeur par défaut codée en dur). La MFA n'est exigée que si un facteur est déjà enrôlé (l.72-81) | CONFIRMÉ ([SEC-13](21-EVIDENCE-REGISTER.md)) |
| **Garde du Hub sur la branche F3** | Source de vérité `private.platform_admins` via la RPC `platform_admin_status()`. AAL2 **obligatoire**. Profil, claim et liste d'e-mails ne confèrent plus aucun droit | [AUTRE-WORKTREE:facturier-sec-f3] : **non intégrée, non déployée** |
| **Client `service_role` du Hub** | Repli sur la clé anon, puis sur une clé factice ; URL de projet codée en dur en repli (`utils/supabase/admin.ts`) | CONFIRMÉ ([SEC-14](21-EVIDENCE-REGISTER.md)) |

## 6. Synthèse

- **Ce qui protège réellement**
  - Contrôles de session et de droits dans les actions.
  - Table des droits pour les actions métier sensibles.
  - bcrypt.
  - Cookie HMAC.
  - Serveur lié à 127.0.0.1.
  - Instance unique.
- **Ce qui ne protège pas**
  - Le masquage dans l'interface.
  - Les listes de routes de `proxy.ts`.
  - Le rôle inscrit dans le cookie pendant 7 jours, sans relecture en base.
- **Défauts confirmés dans le code actuel**
  - F1, F4, F5, F6.
  - F2, partiellement.
  - Mot de passe SMTP exposé aux opérateurs.
  - Absence de révocation des sessions.
  - Hub de `main` sans MFA obligatoire, avec un super-administrateur désigné par e-mail.
