# ADR-0098: Lot L1 — connexion Cloud vérifiée côté serveur, Copilot authentifié, mot de passe SMTP en écriture seule

## Status

Accepted

## Scope

- Area: sécurité des autorisations du Desktop (corrections F1, F6 et SEC-06 de l'audit 360, lot L1 du plan RBAC)
- Library or platform: @supabase/supabase-js (`auth.getUser`), actions serveur Next.js, better-sqlite3
- Installed version: @supabase/supabase-js ^2.117.3, Next.js 16.4.3, Electron 42.11.2
- Related files:
  - `apps/desktop/lib/auth/cloudIdentity.ts` (nouveau)
  - `apps/desktop/app/actions/auth.actions.ts` (`syncSupabaseSession`)
  - `apps/desktop/app/login/login-client.tsx`
  - `apps/desktop/app/actions/ai-copilot.actions.ts` (`resolveCopilotContext`, `getCopilotStatusAction`)
  - `apps/desktop/app/actions/settings.actions.ts` (`getSettings`, `updateSettings`)
  - `apps/desktop/components/pages/settings.tsx`, `apps/desktop/components/features/share/ShareDocumentModal.tsx`
  - `apps/desktop/lib/types/api.ts`, `packages/database/src/types/index.ts` (`smtpPassConfigured`)
  - `apps/desktop/tests/unit/l1-secret-smtp-ecriture-seule.test.ts` (nouveau)

## Documentation Source

- Context7 source: `/supabase/supabase`, note « Never trust unencoded session data server-side; use getUser instead » (`apps/docs/content/_partials/get_session_warning.mdx`) et résumé des méthodes d'authentification (`auth_methods.mdx`) : `getUser` interroge le serveur d'authentification et renvoie une identité vérifiée ; les données de `getSession` ne doivent jamais servir à autoriser côté serveur.
- Official fallback source : actions serveur Next.js (`'use server'`) : une action exportée est appelable par le client, elle doit donc vérifier elle-même ses droits (`node_modules/next/dist/docs/01-app/02-guides/authentication.md`, Data Access Layer).
- Date checked: 2026-12-03
- Complément du 2026-12-05 (R5) : Context7 `/websites/ai_google_dev_api`, référence de l'API Gemini, § Authentication : « All requests to the Gemini API must include a `x-goog-api-key` header with your API key ».
- Complément du 2026-12-06 (D-M6-1) : Context7 `/supabase/supabase`, gestion des données utilisateur : `raw_user_meta_data` (`user_metadata`) est modifiable par l'utilisateur lui-même et ne doit pas servir aux décisions d'autorisation ; les données d'autorisation se placent dans `raw_app_meta_data` ou dans une table protégée.

## Context

L'audit 360, puis l'audit RBAC (`docs/audit-360-rbac/`), ont confirmé trois défauts, revérifiés dans le code du 03/12/2026 :

- **F1** : `syncSupabaseSession` créait l'utilisateur local et le cookie de session avec le rôle et l'organisation **envoyés par l'écran**, sans vérifier le jeton Supabase. N'importe quel appel pouvait obtenir une session administrateur.
- **F6** : le Copilot fonctionnait **sans session**, en prenant le contexte du premier utilisateur actif, ou à défaut d'un pseudo-utilisateur `system-copilot` doté du rôle `admin`, puis envoyait des données de l'entreprise au fournisseur d'IA.
- **SEC-06** : `getSettings` renvoyait `SELECT *`, donc le **mot de passe SMTP**, à tout utilisateur connecté, opérateur compris. L'interface le chargeait dans ses formulaires.

L'utilisateur a validé (03/12/2026) : autorisations appliquées côté serveur, plus aucun secret lisible en clair, Copilot derrière une authentification obligatoire, rôles Desktop `admin` et `user` conservés.

## Decision

1. **Connexion Cloud vérifiée (F1).**
   - `syncSupabaseSession` exige `accessToken`. Le serveur appelle `auth.getUser(accessToken)`, puis lit `profiles` (rôle, organisation, état) avec ce jeton : `lib/auth/cloudIdentity.ts`.
   - Les champs `role` et `tenantId` envoyés par l'écran sont **ignorés**. Un identifiant différent de celui du jeton est refusé.
   - Refus si le Cloud est désactivé sur le poste, si le profil n'a pas d'organisation, si le compte Cloud ou local est inactif, ou si le rôle est super-administrateur.
   - Un compte local rattaché à une **autre** organisation que celle du profil Cloud est refusé : aucune donnée locale n'est ré-étiquetée. Seules les lignes sans organisation reçoivent le tenant Cloud vérifié.
   - Un administrateur **local** n'est pas rétrogradé par une connexion Cloud ; la rétrogradation se fait dans la gestion des utilisateurs du Desktop. On évite ainsi qu'un profil Cloud créé avec le rôle par défaut `user` prive l'entreprise de son administrateur. Cette information vient de la base locale, jamais de l'appelant.
   - Le mot de passe n'est enregistré pour la connexion hors ligne qu'après vérification du jeton.
2. **Copilot authentifié (F6).**
   - `resolveCopilotContext` exige une session, relit l'utilisateur en base (refus s'il est inactif ou supprimé) et prend le rôle et l'organisation dans la base.
   - Les replis sur le premier utilisateur actif et sur `system-copilot` sont supprimés.
   - Les trois actions (statut, suggestions, question) refusent sans contexte valide, **avant** toute lecture métier et tout appel au fournisseur d'IA.
3. **Mot de passe SMTP en écriture seule (SEC-06).**
   - Aucune action ne renvoie `smtpPass`, quel que soit le rôle. `getSettings` et `updateSettings` renvoient à la place `smtpPassConfigured`.
   - Un mot de passe vide ou absent à l'enregistrement **conserve** celui qui est stocké. Le test de connexion utilise déjà le mot de passe stocké quand le champ est vide.
   - L'interface ne pré-remplit plus le mot de passe et indique seulement qu'il est enregistré.

**Hors de ce lot.**
- L'**activation explicite** du Copilot par l'administrateur, et son ouverture aux opérateurs (décision métier BD-02), demandent un nouveau réglage persistant.
- La relecture de l'utilisateur dans toutes les actions (AUTH-01), et les défauts F2, F4 et F5 : lot L2.
- L'effacement explicite du mot de passe SMTP (action dédiée) et son chiffrement au repos.

## Risks

- **Connexion Cloud.** Un poste dont le Cloud est désactivé ne peut plus ouvrir de session par la voie Cloud. C'est conforme à l'ADR-0092 : l'écran ne contacte pas Supabase dans ce cas.
- **Organisation différente.** Un compte Cloud dont l'organisation diffère du compte local du même e-mail est désormais refusé, au lieu de déplacer les données locales. Un poste à rattacher à une autre organisation passe par le rattachement explicite (assistant d'installation).
- **Profil Cloud sans organisation.** La connexion Cloud est refusée ; auparavant, elle se rabattait sur l'organisation locale.
- **Interface SMTP.** Un administrateur qui veut **effacer** le mot de passe ne peut plus le faire en vidant le champ. Une action dédiée est à ajouter (lot ultérieur).
- **Compatibilité.** `DbSettings` ne contient plus `smtpPass` côté interface. Aucun composant ne l'utilisait en dehors de la page Paramètres et de la fenêtre de partage, toutes deux adaptées.

## Verification

- `tests/unit/security/tenant-isolation-hardening.test.ts` : B1, B2, B3, B4, B5 et B7 (connexion Cloud) et E1, E1b, E2 et E4 (Copilot) **passent**. Ces 10 tests étaient rouges volontaires. Les 15 tests restants (A, C, D : F2, F4, F5, AUTH-01) relèvent du lot L2.
- `tests/unit/l1-secret-smtp-ecriture-seule.test.ts` (7 tests) :
  - aucun `smtpPass` pour l'opérateur ni pour l'administrateur ;
  - indicateur « configuré » juste ;
  - champ vide ou absent : conservation ;
  - remplacement par l'administrateur ;
  - refus de l'opérateur.
- `npm run typecheck` (desktop) : 0 erreur.
- Suite unitaire complète : voir le rapport du lot (comparaison avec la référence du 03/12 : 652 tests, 623 réussis, 29 échecs connus).

## Complément du 2026-12-05 — R1 et R5 (sans migration)

Constats de la vérification du 2026-12-05 :

- **R1.** Le mot de passe SMTP, que le lot L1 ne renvoie plus à l'écran, n'était pas exclu de la synchronisation des paramètres :
  - à l'envoi, `smtp_pass` faisait partie de la ligne envoyée à `tenant_settings` ;
  - à la réception, une colonne distante du même nom aurait remplacé le mot de passe local.

  Le 18/11, l'envoi échouait déjà, la colonne `smtp_host` étant absente à distance (`CURRENT_STATE.md`). L'ajout de ces colonnes, qui est envisagé, aurait fait partir le secret en clair.
- **R5.** Deux constats sur la clé d'IA :
  - `getCopilotStatusAction` renvoyait l'extrait masqué de la clé (4 premiers et 4 derniers caractères) à tout utilisateur connecté ;
  - l'appel Gemini plaçait la clé dans l'adresse (`?key=`) en plus de l'en-tête, et une erreur réseau qui recopie l'adresse pouvait renvoyer la clé au client.

Décision :

1. **R1.** `LOCAL_SECRET_COLUMNS` (`lib/sync/CloudSyncService.ts`) liste les secrets des paramètres : `smtpPass` et `geminiApiKey`, sous leurs noms locaux et distants.
   - Ils ne sont jamais envoyés, et jamais remplacés à la réception.
   - Le stockage local reste inchangé : le chiffrement au repos (S6) est un autre sujet.
2. **R5.**
   - L'extrait masqué n'est renvoyé qu'à l'administrateur (`manageCompanySettings`). L'opérateur apprenait seulement qu'un service est configuré, et lequel ; depuis M3 (2026-12-05, ADR-0100), le Copilot est réservé à l'administrateur jusqu'à la validation de BD-02, et l'opérateur est refusé.
   - `lib/env.ts` ne lit plus `NEXT_PUBLIC_GEMINI_API_KEY` (M3) : une variable publique est intégrée au JavaScript client.
   - La clé Gemini passe uniquement par l'en-tête `x-goog-api-key`.
   - Les messages d'erreur du Copilot renvoyés au client passent par `redactSecrets` (`lib/utils/redact-secrets.ts`), qui masque la clé brute et sa forme encodée.
   - `getSettings` retire aussi un éventuel champ `geminiApiKey`. Aucune migration ne crée cette colonne, mais `lib/env.ts` la lit si elle existe.

Vérification :

- `tests/unit/integrity/sync-secrets-local-only.test.ts` (nouveau, vrai `CloudSyncService`, cloud simulé) :
  - les paramètres sont bien envoyés, mais sans `smtp_pass` ;
  - une valeur `smtp_pass` venue du Cloud ne remplace pas le mot de passe local, alors que les autres champs sont appliqués.
- `tests/unit/r5-cle-ia-non-exposee.test.ts` (nouveau) :
  - opérateur sans extrait, puis refusé depuis M3 ;
  - `NEXT_PUBLIC_GEMINI_API_KEY` seule : aucun service configuré (M3) ;
  - administrateur avec extrait, jamais la clé entière ;
  - refus sans session ;
  - masquage dans les messages ;
  - `getSettings` sans `geminiApiKey`.
- `tests/unit/ai-copilot.test.tsx` (adapté) : l'adresse appelée ne contient plus la clé, et l'en-tête la porte.

## Complément du 2026-12-06 — D-M6-1 : normalisation unique du rôle Cloud (sans migration)

Constat : quatre chemins lisaient le rôle du profil Cloud, chacun à sa façon.
- `syncSupabaseSession` et `EnrollmentService.enrollWithCloudTenant` donnaient le rôle `user` à tout rôle autre que `admin`, y compris un rôle vide, NULL ou inconnu.
- `resolveContext` (`CloudSyncService`) gardait la valeur brute.
- L'écran de connexion lisait d'abord `user_metadata.role` et `user_metadata.tenant_id`, que l'utilisateur modifie lui-même. Le serveur corrigeait ensuite le rôle, mais pas l'organisation affichée.
- L'enrôlement ne refusait ni le Superadmin ni un compte Cloud désactivé.

Décision (proposée par l'utilisateur, D-M6-1) :

1. `lib/auth/cloudRole.ts` (nouveau, sans dépendance serveur) porte la règle unique `normalizeCloudRole` :
   - `admin` → `admin` ;
   - `user`, `operator`, `operateur` → `user` (anciennes orthographes lues, jamais réécrites) ;
   - `superadmin`, `super_admin` → aucun rôle d'entreprise ;
   - vide, NULL ou inconnu → aucun rôle : accès refusé.
2. Elle s'applique à la connexion Cloud (`syncSupabaseSession`), à l'enrôlement d'un poste et à la synchronisation (`resolveContext`, après un éventuel rattachement). Un rôle non reconnu est refusé avec le même message et ne crée ni session ni compte local. Le traitement des membres en attente (`processPendingMembers`) reste réservé au rôle normalisé `admin`.
3. L'enrôlement refuse aussi le Superadmin et un compte Cloud désactivé (`profiles.is_active = false`).
4. L'écran de connexion ne lit plus aucun rôle ni aucune organisation dans `user_metadata` ou `app_metadata`. Le rôle et l'organisation affichés sont ceux que renvoie le serveur après vérification du jeton.
5. Inchangé : un administrateur local n'est jamais rétrogradé par une connexion Cloud (décision D-M6-4 encore ouverte). Aucun profil distant n'est modifié ; aucune politique RLS, aucune migration.

Vérification P3 (constat, sans correction dans ce lot) : la quarantaine de synchronisation (`sync_failures`) compte les échecs par ligne, sans tenir compte de la session qui pousse.
- Une ligne refusée est retentée avec le jeton de la session suivante, quel que soit l'utilisateur.
- Après 5 échecs, elle est exclue de l'envoi sans limite de durée. Une modification ultérieure de la ligne ne la réintègre pas, et aucun écran ne montre la quarantaine.
- Dans `pushTable`, un lot complet (200 lignes) refusé est resélectionné dans la même synchronisation : les 5 tentatives peuvent s'épuiser en une seule exécution.
- Avec la politique Cloud actuelle (isolation par organisation seulement), le refus ne dépend pas de l'auteur. Ce point devient bloquant pour M6-B : un contrôle par auteur côté Cloud mettrait en quarantaine définitive les lignes d'un utilisateur poussées par la session d'un autre.

Vérification :
- `tests/unit/security/tenant-isolation-hardening.test.ts` :
  - B9 : table de normalisation complète ;
  - B10 : rôle NULL, vide ou inconnu, connexion refusée sans session ni compte local ;
  - B11 : `operator` et `operateur` ouvrent une session opérateur, sans écriture du profil Cloud ;
  - C7 : rôle inconnu, synchronisation refusée sans écriture ni traitement administrateur ;
  - C8 : `operateur` synchronise comme opérateur.
- `tests/unit/phase2-enrollment-license-migration.test.ts` (Supabase simulé, aucun appel réseau) :
  - 3.2 : profil absent, rôle NULL, vide ou inconnu, enrôlement refusé ;
  - 3.3 : Superadmin refusé ;
  - 3.4 : compte désactivé refusé ;
  - 3.5 : `operateur` est enrôlé comme opérateur.

## Complément du 2026-12-06 — P3 : quarantaine d'envoi sans blocage définitif (sans migration)

Décision (`pushTable`, `lib/sync/CloudSyncService.ts`) :

1. **Une tentative par ligne et par synchronisation.** La sélection des lignes à envoyer avance par curseur sur `rowid`. Une ligne refusée reste « à envoyer », mais n'est plus resélectionnée dans la même exécution. Un lot complet refusé ne consomme donc plus les 5 tentatives en une seule synchronisation.
2. **Quarantaine levée par une modification.** Une ligne refusée 5 fois (`QUARANTINE_ATTEMPTS`) n'est plus envoyée tant qu'elle n'a pas changé. Si elle est modifiée après son dernier échec (`updated_at` postérieur à `last_attempt_at`), elle repart.
3. **Quarantaine limitée dans le temps.** 24 h après le dernier échec (`QUARANTINE_RETRY_HOURS`), la ligne est retentée, éventuellement avec la session d'un autre utilisateur. Si elle est encore refusée, elle repart en quarantaine pour 24 h.
4. Inchangés :
   - le schéma local (`sync_failures` garde ses colonnes) ;
   - la levée de quarantaine après un envoi réussi ;
   - les conflits de numérotation (`sync_conflicts`) ;
   - le Cloud, les politiques RLS.

Limites restantes :
- `sync_failures` ne note pas la session qui a échoué : le délai de 24 h remplace ce suivi.
- Les échecs de réception (pull) partagent la même table et le même compteur.
- Aucun écran ne montre encore la quarantaine.

Vérification : `tests/unit/integrity/sync-quarantine-timeouts.test.ts` (vrai `CloudSyncService`, Cloud simulé ; `tests/helpers/fake-supabase.ts` simule un refus de type RLS qui fait échouer tout le lot).
- 200 lignes refusées : une seule tentative chacune, les lignes saines partent, aucune ligne perdue.
- Quarantaine récente et ligne inchangée : non envoyée (témoin).
- Ligne modifiée après l'échec : envoyée.
- Échec de plus de 24 h : envoyée.
- Nouvel échec : retour en quarantaine.
- Les 4 nouveaux cas échouent sur la version précédente de `pushTable`.
- Le cas existant « 250 lignes en quarantaine » enregistre désormais la quarantaine après la dernière modification des lignes.

## Complément du 2026-12-06 — écran « Problèmes de synchronisation » (administrateur, sans migration)

Constat : ni les échecs d'envoi (`sync_failures`) ni les conflits de numérotation (`sync_conflicts`, ADR-0089) n'apparaissaient dans l'application. L'ADR-0089 prévoyait cet écran (« écran d'arbitrage à prévoir, décision D4 »).

Décision :

1. **Nouveau droit `manageSyncIssues`.** Il est réservé à l'administrateur et figure dans la table unique `lib/permissions.ts`. Il est lu par le serveur et par l'écran.
2. **`lib/sync/syncIssues.ts` (nouveau).**
   - **Échecs d'envoi listés :** seulement ceux des lignes de l'organisation de la session, par jointure sur la table d'origine filtrée par `tenant_id`. Une table sans `tenant_id` n'est jamais lue.
   - **Indicateur « en quarantaine » :** il applique la même règle que l'envoi. `quarantineActiveSql` (`CloudSyncService`) est partagée entre les deux.
   - **Conflits ouverts :** ceux de l'organisation seulement.
3. **`app/actions/sync-issues.actions.ts` (nouveau).**
   - `getSyncIssuesAction` est en lecture seule.
   - `retrySyncRecordAction` efface l'échec d'envoi d'une ligne de l'organisation, pour une table synchronisée seulement. La ligne n'est pas modifiée et repart à la prochaine synchronisation. L'opération est inscrite au journal d'audit (`entityType = 'sync'`).
4. **`SyncIssuesCard`** (onglet Système des paramètres) n'est affichée qu'à l'administrateur. Les conflits de numérotation y sont **seulement affichés**. Choisir le document qui garde le numéro, ce qui revient à renuméroter une pièce comptable, reste la décision D4, non tranchée. Aucun bouton ne modifie un document.

Limite : un échec de réception (pull) qui ne correspond à aucune ligne locale n'est pas listé, car il ne peut pas être rattaché à l'organisation.

Vérification :
- `tests/unit/sync-issues.test.ts` (nouveau, vrai `getSession`, base de test) :
  - administrateur : lecture limitée à son organisation, quarantaine signalée puis levée après modification ;
  - opérateur, Superadmin, rôle inconnu et absence de session : refus ;
  - « Réessayer » : échec effacé, ligne intacte, trace au journal ;
  - refus pour une ligne d'une autre organisation, une table non synchronisée ou un nom de table forgé ;
  - opérateur refusé, sans trace.
- `tests/unit/l3-table-unique-droits.test.ts` : la table attendue inclut `manageSyncIssues` (A).

## Complément du 2026-12-07 — D-M6-4 : le rôle Cloud fait foi, sauf pour le dernier administrateur

Constat : la connexion Cloud ne rétrogradait jamais un administrateur local (règle présente depuis `acd121e`, 23/10/2026). L'enrôlement d'un poste, lui, appliquait toujours le rôle Cloud. Les deux chemins étaient incohérents, et un administrateur rétrogradé dans le Cloud restait administrateur sur les postes où il l'avait été.

Décision de l'utilisateur (« le Cloud fait foi ») :

1. `lib/auth/localRoleFromCloud.ts` (nouveau, `resolveLocalRoleFromCloud`) : le rôle local devient le rôle Cloud normalisé (D-M6-1). Il est appliqué à la connexion Cloud (`syncSupabaseSession`) et à l'enrôlement d'un poste existant.
2. **Garde-fou.** Le dernier administrateur actif de l'organisation sur ce poste n'est jamais rétrogradé.
   - Un administrateur compte s'il est rattaché à la même organisation (`tenant_id`), actif (`is_active = 1`) et non supprimé.
   - Un administrateur d'une autre organisation ou désactivé ne compte pas.
3. **Traçabilité.** Tout changement de rôle est tracé au journal d'audit, avec l'ancien et le nouveau rôle. Le refus de rétrograder le dernier administrateur est tracé aussi.
4. Inchangés :
   - aucun profil Cloud n'est modifié ;
   - la synchronisation utilise déjà le rôle Cloud normalisé ;
   - la gestion des utilisateurs du poste reste le moyen de changer un rôle localement. Un changement local est remplacé par le rôle Cloud à la prochaine connexion Cloud de la personne.

Point relevé, non traité : l'enrôlement réactive un compte local désactivé (`is_active = 1`). Ce comportement est antérieur à cette décision.

Vérification :
- `tests/unit/security/tenant-isolation-hardening.test.ts` (B12) :
  - rétrogradation appliquée quand un autre administrateur actif existe, et tracée ;
  - dernier administrateur conservé, et tracé ;
  - un administrateur désactivé ne compte pas ;
  - promotion d'un opérateur appliquée, et tracée.
- `tests/unit/phase2-enrollment-license-migration.test.ts` (3.6) : à l'enrôlement, un administrateur est rétrogradé si un autre administrateur actif existe, et conservé s'il est le dernier.
