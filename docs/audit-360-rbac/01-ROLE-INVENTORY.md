# 01 — Inventaire exhaustif des rôles

> **Audit statique, 03/12/2026.** Copie de travail de `main` (HEAD `cabf247` et modifications locales). Origines des fichiers : `[H]` = identique à HEAD, `[M]` = modifié localement, `[N]` = non suivi. Chemins desktop relatifs à `apps/desktop/`. Aucune exécution.
>
> **Méthode.** Recherche des valeurs littérales comparées ou assignées à un rôle, des types, des énumérations Zod, des constantes, des contraintes SQL et des politiques RLS. Une simple occurrence dans un commentaire n'a jamais suffi à retenir un rôle.

## 1. Réponse courte

**Il existe trois rôles réels, répartis sur deux systèmes de privilèges distincts.**

| Système | Rôles réellement actifs | Valeurs stockées |
|---|---|---|
| **Facturier Desktop** (SQLite local, par entreprise) | Administrateur, Opérateur | `admin`, `user` |
| **Cloud de l'entreprise** (Supabase `profiles`, par tenant) | Administrateur, Opérateur | `admin`, `user`, et les alias `operateur`, `operator` acceptés par la contrainte |
| **Plateforme éditeur** (Hub web) | Super-administrateur | `superadmin` ou `super_admin` (`profiles.role`), claim JWT `user_role`, liste d'e-mails sur `main` ; table `private.platform_admins` sur la branche F3 seulement |

Le libellé « Opérateur » correspond à la valeur technique **`user`**, et non `operator`.

## 2. Rôles du Desktop

| Élément | `admin` | `user` |
|---|---|---|
| **Nom affiché** | « Administrateur » | « Opérateur » (`topbar.tsx:460`, `UserSummaryCard.tsx:67`, `user-editor.tsx:457`) |
| **Application** | Desktop | Desktop |
| **Source de vérité** | Colonne `users.role` (SQLite), copiée dans le cookie `auth_session` à la connexion. **Les décisions lisent le cookie**, sauf `createQuote`, `updateQuoteStatus` et `convertQuoteToInvoice`, qui relisent le rôle en base | Idem |
| **Création** | `setupApp` (premier administrateur, `setup.actions.ts:62`, `SetupService.ts:28-37`) ; `createUser` par un administrateur (Zod `z.enum(['admin','user'])`, `validations.ts:363`) ; rattachement Cloud (`EnrollmentService.ts:35` : `admin` si le profil Cloud dit `admin`, sinon `user`) ; connexion Cloud `syncSupabaseSession` (`auth.actions.ts:500-507`, rôle fourni par l'appelant : F1) | Mêmes points d'entrée ; valeur par défaut de toute correspondance Cloud |
| **Modification** | `updateUser`, par un administrateur. Un administrateur ne peut pas se rétrograder lui-même (`user.actions.ts:143`) ; le dernier administrateur actif est protégé (l. 148-160) | `updateUser`, par un administrateur |
| **Utilisation** | 36 comparaisons directes dans les actions, 29 dans les dépôts, 3 dans les services, environ 38 dans l'interface (§5) ; `lib/permissions.ts` ; proxy | Idem (`isStaff`) |
| **Suppression ou révocation** | `deleteUser` : *soft delete* (`is_active = 0`, `deletedAt`). **Aucun effet sur les sessions en cours** (AUTH-01) | Idem |
| **État** | **Actif** | **Actif** |

### Valeurs voisines sur le Desktop, qui ne constituent pas des rôles

| Valeur | Où | Rôle effectif ? | Conclusion |
|---|---|---|---|
| `operator` | `lib/constants.ts:4` (`ROLES.OPERATOR`) ; `MetricsRepository.ts:209` (`u.role IN ('user','operator')`) ; correspondance Cloud `operateur`/`operator` → `user` (`auth.actions.ts:506`) | **Non** : aucune voie de l'application n'écrit `operator` dans `users.role` (Zod n'accepte que `admin` et `user`) | **Alias historique**, toléré en lecture |
| `superadmin` et `super_admin` | Refusés à la connexion (`auth.actions.ts:212-218`), sur la page d'accueil (`app/page.tsx:32`), à la connexion Cloud (`login-client.tsx:130, 186` ; `auth.actions.ts:484`) et dans la synchronisation (`CloudSyncService.ts:286`) | **Non** : ce sont des gardes *négatives* | Rôle de **plateforme**, explicitement exclu du Desktop |
| `system-copilot` avec `role: 'admin'` | `ai-copilot.actions.ts:155-158` | **Pseudo-identité** construite quand il n'y a ni session ni utilisateur | Contexte administrateur **synthétique** (risque, voir [07](07-SECURITY-AND-PRIVILEGE-RISKS.md)) |
| `system`, `assistant` | `ai-copilot.actions.ts:1133, 1237` | Non : rôles de messages envoyés au modèle d'IA | Hors sujet |
| `dialog`, `alert`, `combobox`… | Attributs ARIA | Non | Hors sujet |
| `'superadmin' \| 'admin' \| 'user'` | `packages/database/src/types/index.ts:6` (`UserRole`) | Type partagé qui mélange plateforme et entreprise | À clarifier ([08](08-TARGET-RBAC-MODEL.md)) |

## 3. Rôles du Cloud de l'entreprise (Supabase)

| Élément | Constat | Preuve |
|---|---|---|
| Colonne | `public.profiles.role text not null default 'user'` | `supabase/migrations/20261013_desktop_sync.sql:24` [H] |
| Valeurs autorisées | `superadmin`, `super_admin`, `admin`, `user`, `operateur`, `operator` (insensible à la casse) : **six orthographes pour trois notions** | Même fichier, l. 37-40 (contrainte `profiles_role_check`) |
| Rôle dans le jeton | Le hook `custom_access_token` copie `profiles.role` dans le claim `user_role` (valeur `user` par défaut) | `20261020_hub_security.sql:10-37` [H] |
| Usage du rôle `admin` du tenant | `attach_member` exige que l'appelant soit `admin` de son tenant ; `provision_tenant` crée un administrateur | `20261013_attach_member.sql:9-28`, `20261013_desktop_sync.sql:126-155` [H] |
| **Politiques RLS des tables métier** | `tenant_id = current_tenant_id() OR is_superadmin()` : **aucune distinction entre `admin` et `user`** | `20261013_desktop_sync.sql:293-294` [H] |
| Correspondance avec le Desktop | La table `users` locale **n'est pas synchronisée** (SYN-02). Le rôle local vient du profil Cloud au rattachement (`EnrollmentService`) ou de l'appelant à la connexion Cloud (F1) | [audit 360, 13](../audit-360/13-INTEGRATIONS-SYNC-AUDIT.md) |
| État | `admin` et `user` actifs ; `operateur` et `operator` sont des alias tolérés ; aucune voie d'écriture de ces alias n'a été trouvée | — |

## 4. Rôle de la plateforme (Hub éditeur)

| Élément | Sur `main` (HEAD et copie locale) | Sur la branche `security/f3-rls-platform-admins` (non intégrée) |
|---|---|---|
| Valeur | `superadmin` ou `super_admin` | Inscription dans `private.platform_admins` |
| Source de vérité | **Trois sources acceptées, chacune suffisante** : `profiles.role` ; claim JWT `app_metadata.user_role` ; adresse e-mail présente dans `SUPERADMIN_EMAILS`, avec **une adresse par défaut codée en dur** si la variable manque (`web-hub/src/lib/auth/dal.ts:51-63`) | La RPC `platform_admin_status()` seulement ; profil actif ; compte Auth valide |
| Côté base | `public.is_superadmin()`, d'après `profiles.role` (`20261013_desktop_sync.sql:50-53`). Une variante `private.is_superadmin` avec la liste blanche `superadmin_whitelist` existe dans `20261028_schema_hardening.sql:214`, migration **jamais appliquée** à l'environnement de référence d'après l'ADR-0087 | `private.platform_admins` |
| MFA | Exigée seulement si un facteur est déjà enrôlé (`dal.ts:72-79`) | **Obligatoire** (AAL2) |
| Utilisation | `requireSuperadmin()` dans les actions et requêtes du Hub (10 fichiers, audit 360) ; middleware du Hub | Idem, avec page 403 |
| Création | Écriture de `profiles.role`, ou variable d'environnement | Insertion dans `platform_admins` (hors application) |
| Révocation | Modifier le profil ou la variable ; la session Supabase garde son claim jusqu'au rafraîchissement du jeton (NON VÉRIFIÉ) | Retrait de `platform_admins`, relu à chaque appel |
| Accès au Desktop | **Refusé** explicitement | Idem |
| État | **Actif** | Implémentation alternative, **non intégrée** |

## 5. Volume des contrôles par rôle

Comptage par motif : `role === / !== 'admin' | 'user'` ou `ROLES.X`. Les variables `isAdmin` de l'interface comptent une seule fois.

| Zone | Comparaisons directes au rôle | `Permissions.*` |
|---|---:|---:|
| `app/actions/` | 36 | 5 |
| `lib/repositories/` | 29 (`MetricsRepository` : 22 ; `Invoice` et `Quote` : 7) | 0 |
| `lib/services/` | 3 | 0 |
| `lib/sync/` | 3 | 0 |
| `proxy.ts` | 2 | 0 |
| `components/` | environ 38, plus des variables `isAdmin` | 5 |
| `lib/store/` | 1 (`getPermissionsForRole`) | 0 |

**Mécanismes de décision recensés** : `lib/permissions.ts` ; comparaisons directes ; filtres par auteur dans les dépôts ; drapeaux `RolePermissions` du store ; listes `roles` de la navigation ; `ADMIN_ONLY_PAGES` ; listes de routes du proxy. Leur effet réel est analysé dans [03](03-PERMISSION-INVENTORY.md) et [06](06-REDUNDANCY-AND-DEAD-CODE.md).
