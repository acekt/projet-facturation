# ADR-0099: Lot L2 — l'utilisateur est relu à chaque action ; organisation stricte ; synchronisation sans ré-étiquetage

## Status

Accepted

## Scope

- Area: sessions et isolation multi-tenant du Desktop (corrections AUTH-01, F2, F4 et F5 ; lot L2 du plan RBAC)
- Library or platform: Next.js 16.4.3 (proxy, actions serveur), better-sqlite3, @supabase/supabase-js
- Installed version: Next.js 16.4.3, Electron 42.11.2, @supabase/supabase-js ^2.117.3
- Related files:
  - `apps/desktop/lib/api/session-user.ts` (nouveau), `apps/desktop/lib/api/auth.ts` (`getSession`), `apps/desktop/lib/db.ts`
  - `apps/desktop/lib/api/tenant.ts` (`resolveActiveTenantId`, `buildTenantFilter`, `TenantResolutionError`)
  - `apps/desktop/lib/sync/CloudSyncService.ts` (`resolveContext`, `syncWithCloud`), `apps/desktop/app/actions/sync.actions.ts`
  - `apps/desktop/tests/setup.ts`, `apps/desktop/tests/unit/l2-revocation-session.test.ts` (nouveau)
  - tests et script adaptés à la nouvelle signature de `syncWithCloud` : `tests/unit/cloud-sync.test.ts`, `tests/unit/integrity/sync-*.test.ts`, `scripts/test-full-sync-flow.ts`

## Documentation Source

- Context7 source: non utilisé pour ce lot. Les règles Supabase (`auth.getUser` fait autorité côté serveur) ont été vérifiées pour l'ADR-0098, le même jour.
- Official fallback source :
  - `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md` (§ Runtime) et `01-app/02-guides/authentication.md` (§ Optimistic checks with Proxy, Data Access Layer) : le proxy s'exécute sur chaque route, préchargements compris, et ne doit faire qu'une vérification « optimiste » à partir du cookie, sans base ; les contrôles d'autorisation se font au plus près des données.
- Date checked: 2026-12-04

## Context

Constats revérifiés le 03/12/2026 (`docs/audit-360-getsession/`, `docs/audit-360-rbac/`) :

- **AUTH-01** : `getSession` ne relisait pas l'utilisateur. Le rôle et l'organisation du cookie (valable 7 jours) servaient à décider. Un administrateur rétrogradé gardait ses droits ; un utilisateur désactivé ou supprimé gardait l'accès.
- **F4** : `buildTenantFilter(null)` renvoyait un filtre **vide**, qui ouvrait toutes les organisations.
- **F5** : `resolveActiveTenantId` se rabattait sur l'organisation du **premier administrateur**, et acceptait sans contrôle une organisation de session différente de celle de l'utilisateur.
- **F2** : la synchronisation acceptait le jeton Cloud d'un **autre** utilisateur, et **ré-étiquetait** les données locales vers l'organisation Cloud, même quand celle-ci différait de l'organisation locale.

L'utilisateur a validé (03/12/2026) : « la session ne doit plus permettre de conserver les privilèges d'un utilisateur désactivé ou rétrogradé ».

## Decision

1. **AUTH-01, relecture de l'utilisateur.**
   - `getSession`, lorsqu'il lit lui-même le cookie de la requête (actions serveur, pages), relit l'utilisateur en base par un **résolveur** que `lib/db.ts` enregistre (`lib/api/session-user.ts`). C'est le même principe que le délai d'inactivité : `lib/api/auth.ts` n'importe pas la base, car le proxy l'importe aussi.
   - Utilisateur absent, inactif ou supprimé : session refusée.
   - Organisation du cookie différente de celle de l'utilisateur : session refusée.
   - Le **rôle** et l'**organisation** renvoyés sont ceux de la base. Rétrogradation et promotion s'appliquent dès l'action suivante.
   - Un cookie **fourni explicitement** (proxy) reste une vérification optimiste, sans base, conformément à la documentation Next 16.
   - Lecture par clé primaire, sans cache.
2. **F5.** `resolveActiveTenantId` n'a plus aucun repli sur le premier administrateur. L'organisation de l'utilisateur en base fait autorité. Une organisation fournie qui la contredit lève `TenantResolutionError`. Un utilisateur sans organisation, ou un appel sans contexte, donne `null`.
3. **F4.** `buildTenantFilter` lève `TenantResolutionError` si l'organisation est absente ou vide. Une requête sans organisation est refusée au lieu de tout exposer.
4. **F2, synchronisation.**
   - `syncWithCloud` exige l'identité de la session locale (`{ userId, localTenantId }`, relue en base).
   - Le jeton Cloud doit appartenir au même utilisateur : même identifiant, ou même e-mail pour un compte local créé avant le Cloud.
   - Une organisation Cloud **existante** et différente de l'organisation locale est refusée.
   - Le ré-étiquetage de l'organisation locale vers l'organisation Cloud n'a lieu **qu'au premier rattachement**, quand le compte Cloud n'avait pas d'organisation et vient d'en recevoir une. Sinon, seules les lignes sans organisation sont complétées.
5. **Tests.** La simulation de `@/lib/db` (`tests/setup.ts`) enregistre le même résolveur que le vrai `lib/db.ts`, pour que les tests reflètent le fonctionnement réel.

## Risks

- **Données sans organisation.**
  - Une base dont des lignes n'ont pas de `tenant_id` verrait ces lignes refusées. La migration 0002 renseigne `tenant_id` sur toutes les tables, utilisateurs compris, avant la contrainte NOT NULL. Risque jugé faible, **non vérifié** sur la base installée (aucune base ouverte).
  - Contrôle conseillé sur une **copie** : `SELECT COUNT(*) FROM users WHERE tenant_id IS NULL OR tenant_id = ''`.
- **Coût.** Une lecture `users` par clé primaire à chaque appel de `getSession` dans les actions (jusqu'à environ 18 au chargement initial). Coût de l'ordre de la microseconde avec better-sqlite3 ; non mesuré.
- **Comptes Cloud et locaux d'identifiants différents.** Le rapprochement se fait par e-mail. Un compte local dont l'e-mail diffère de celui du compte Cloud ne peut plus synchroniser avec ce compte.
- **Rattachement à une autre organisation.** Un poste dont l'organisation locale diffère de l'organisation Cloud existante ne synchronise plus ; il faut passer par le rattachement explicite.
- **Proxy.** Il continue d'accepter un cookie valide d'un utilisateur désactivé pour **router** les pages. Chaque action et la page `/` refusent ensuite l'accès aux données.

## Verification

- `tests/unit/security/tenant-isolation-hardening.test.ts` : **tous les tests passent**. Les 15 tests rouges volontaires restants (A1, A2, A3b, A5 à A10, C1, C2, C4, C5, D6, D7) sont corrigés.
- `tests/unit/l2-revocation-session.test.ts` (7 tests, nouveau) :
  - administrateur rétrogradé, directement ou par `updateUser` : refusé dès l'action suivante ;
  - promotion immédiate ;
  - utilisateur désactivé ou supprimé en cours de session : refusé ;
  - organisation incohérente : refusée ;
  - cookie explicite (proxy) : non relu en base.
- Tests de synchronisation et d'intégrité (`cloud-sync`, `integrity/sync-*`) : verts avec l'identité locale transmise.
- `npm run typecheck` (desktop) : 0 erreur. Suite unitaire complète : voir le rapport du lot.
