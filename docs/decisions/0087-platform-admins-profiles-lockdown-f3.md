# ADR-0087: Administrateurs plateforme, verrouillage de profiles et durcissement des fonctions SECURITY DEFINER (F3)

## Status

Proposed — validée sur Supabase local (missions 04B, 04C, 04D), non déployée.

## Scope

- Area: Sécurité cloud multi-tenant, RLS Supabase, autorisation du Hub superadmin, gestion des membres d'un tenant
- Library or platform: Supabase PostgreSQL 17.11, Supabase Auth (MFA TOTP / AAL2), Next.js 16 (web-hub, proxy), @supabase/ssr
- Installed version: PostgreSQL 17.11 (environnement de référence), Supabase CLI 2.122.1 (laboratoire local), @supabase/supabase-js ^2.117.3
- Related files:
  - `supabase/migrations/20261117120000_f3_platform_admins_profiles_lockdown.sql`
  - `supabase/migrations/20261117130000_f3_member_guards_platform_active_legacy.sql`
  - `supabase/migrations/20261117140000_f3_attach_member_target_lock.sql`
  - `supabase/tests/concurrency/attach_member_race.sh`
  - `supabase/tests/database/tenant_isolation_rls.test.sql`
  - `apps/web-hub/src/lib/auth/dal.ts`
  - `apps/web-hub/src/utils/supabase/middleware.ts`
  - `apps/web-hub/src/utils/supabase/admin.ts`
  - `apps/web-hub/src/app/forbidden/page.tsx`
  - `apps/web-hub/tests/auth-security.test.ts`
  - `apps/web-hub/tests/middleware-auth.test.ts`

## Documentation Source

- Context7 source: non disponible dans la session ; repli sur la documentation officielle.
- Official fallback source: documentation PostgreSQL 17 (`GRANT` par colonne, `CREATE POLICY`, `SECURITY DEFINER` et `search_path`, `TRUNCATE` hors RLS) ; guides Supabase « Row Level Security », « Database Functions » et « Multi-Factor Authentication » (claim `aal`) ; Next.js 16 `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/forbidden.md`.
- Date checked: 2026-11-17

## Context

L'audit F3 supposait une auto-promotion superadmin via `profiles.role`. La reproduction sur une base locale construite à partir de l'export schema-only de l'environnement de référence a établi :

1. L'auto-promotion via `profiles.role` est **déjà bloquée** dans l'environnement de référence par un `WITH CHECK` de `profiles_update_self` absent des migrations du dépôt (dérive dépôt / environnement).
2. **Changement de tenant confirmé à l'exécution** : `authenticated` dispose de `UPDATE` sur toutes les colonnes de `profiles`. Un utilisateur modifie son `tenant_id` et obtient lecture, écriture et suppression sur les tables métier du tenant visé.
3. Chaînage confirmé : un profil `admin` qui bascule de tenant rattache ensuite des complices admin via `attach_member`.
4. Un compte désactivé conserve son accès RLS et peut se réactiver lui-même.
5. `anon` exécute toutes les fonctions `SECURITY DEFINER` ; `hub_purge_old_sync_runs` supprime la télémétrie sans authentification.
6. Le Hub accorde le statut superadmin via `profiles.role`, la claim `user_role` ou une liste d'emails avec repli codé en dur (`admin@facturier.cloud`) ; le MFA n'est exigé que s'il est déjà enrôlé.
7. Le schéma `private`, `20261028_schema_hardening.sql` et les triggers `sync_lww_guard` n'ont jamais été appliqués dans l'environnement de référence.

La revue indépendante 04C de la première migration a reproduit trois contournements restants :

- C1 : `attach_member` ne vérifie pas `is_active` de l'appelant ; un admin désactivé rattache un complice admin et rétrograde les admins actifs. `provision_tenant` et `hub_record_sync_telemetry` ignorent aussi `is_active`.
- C2 : `private.is_platform_admin()` ignore `profiles.is_active` ; un administrateur plateforme désactivé garde l'accès inter-tenant par appel direct à l'API.
- C3 : les politiques de `clients_legacy` / `invoices_legacy` ciblent PUBLIC sans condition d'activité.

## Decision

1. Nouvelle source de vérité `private.platform_admins` (schéma non exposé par PostgREST, RLS sans politique, accessible à `service_role` seul ; `authenticated` n'a plus `USAGE` sur `private`).
2. Un administrateur plateforme est **éligible** (`private.platform_admin_eligible()`) si et seulement si : ligne active dans `platform_admins` (`revoked_at` nul), profil existant avec `is_active = true`, compte Auth non supprimé et non banni. Les **privilèges** (`private.is_platform_admin()`, donc `public.is_superadmin()` et `public.is_superadmin_aal2()`) exigent en plus `aal = aal2`. `profiles.role` n'intervient plus. `public.platform_admin_status()` renvoie `none` / `mfa_required` / `active` au Hub.
3. `public.profiles` : écritures retirées à `anon` et `authenticated`, sauf `UPDATE (full_name, phone)` ; trigger `trg_00_guard_profile_authority` bloquant toute modification de `id`, `tenant_id`, `role`, `is_active`, `email` par un rôle applicatif ; rôle par défaut `user`.
4. `current_tenant_id()` exige `is_active` : toutes les politiques métier et legacy en héritent.
5. `handle_new_user` crée des profils `user`, avec `search_path = ''`.
6. Permissions d'exécution explicites : `anon` n'exécute aucune fonction `SECURITY DEFINER` ; purge et KPI réservés à `service_role` ; hook JWT réservé à `supabase_auth_admin`.
7. **Gestion des membres** (`attach_member`), règles métier retenues :
   - R1 : seul un admin **actif**, rattaché à un tenant dont le statut est `active` ou `trial`, peut rattacher un membre ou changer un rôle (`suspended` et `expired` refusés).
   - R2 : un admin ne peut pas rétrograder un **autre** admin du tenant, actif ou non.
   - R3 : un admin peut se rétrograder lui-même seulement s'il reste au moins un autre admin actif. Procédure de transfert : promouvoir un membre admin, puis se retirer. Les changements concurrents sont sérialisés par un verrou sur la ligne du tenant.
   - R4 : `attach_member` ne modifie jamais `is_active` (ni activation, ni réactivation).
   - R5 : toute autre modification d'autorité (désactivation d'un membre, retrait du dernier admin, changement de tenant, réactivation) relève de `service_role`, c'est-à-dire d'une opération Hub superadmin journalisée.
   - Les messages d'erreur existants (`forbidden: admin only`, `user belongs to another tenant`, `unknown user`) sont conservés ; nouveaux messages : `forbidden: account deactivated`, `forbidden: no profile`, `forbidden: tenant not active`, `forbidden: cannot demote another admin`, `forbidden: last active admin`.
8. `provision_tenant` et `hub_record_sync_telemetry` refusent un compte désactivé. La télémétrie d'un tenant suspendu reste acceptée (supervision Hub).
9. Tables legacy : politiques `legacy_tenant_isolation` restreintes à `authenticated`, condition `tenant_id = current_tenant_id()` en `USING` et `WITH CHECK` (tenant + statut actif) ; `anon` sans aucun droit ; `TRUNCATE`, `REFERENCES`, `TRIGGER` retirés à `authenticated`. Tables conservées ; `SELECT` du rôle PowerSync inchangé.
10. Hub : `requireSuperadmin` et le proxy s'appuient sur `platform_admin_status()` ; AAL2 obligatoire (`/mfa/enroll` si aucun facteur, `/mfa/verify` sinon). Un compte authentifié non administrateur, ou une erreur de la RPC, mène à `/forbidden` (403) ; `/forbidden` est servi sans interroger le statut (plus de boucle de redirection) et `/login` reste accessible à un non administrateur pour changer de compte. Suppression de la liste d'emails, de la lecture de `profiles.role` et des valeurs de repli du client `service_role`.
11. Aucune migration historique n'est modifiée. Les trois migrations (`20261117120000`, `20261117130000`, `20261117140000`) sont rédigées contre le schéma réel de l'environnement de référence et doivent être appliquées ensemble, dans cet ordre.

### Concurrence dans `attach_member` (correction E1, revue 04E)

- Défaut : le verrou portait sur le tenant de l'appelant, la cible était lue sans verrou et `ON CONFLICT DO UPDATE` était inconditionnel. Deux admins de tenants différents rattachant simultanément le même compte libre obtenaient tous deux un succès, et le dernier écrasait le premier.
- Correction (migration `20261117140000`) : ordre de verrous fixe, tenant de l'appelant puis profil cible (`FOR UPDATE`), vérifications de la cible après le verrou ; `DO UPDATE` conditionnel (`tenant_id IS NULL` ou déjà égal au tenant de l'appelant) pour la course sur un compte sans profil ; contrôle `ROW_COUNT = 1`. L'UPSERT étant la seule écriture, tout échec annule l'appel entier.
- Messages de l'opération perdante : `user belongs to another tenant`, `user belongs to another tenant (concurrent attach)`, `user belongs to another tenant (concurrent insert)`.

#### Traitement des violations d'unicité (correction G1, revue 04G)

- Seule une violation de **`profiles_email_key`** peut être convertie en erreur métier. Elle survient lorsque deux insertions concurrentes d'un compte sans profil franchissent ensemble le pré-contrôle de la clé primaire : la perdante heurte alors l'index unique non arbitre de l'email.
- Le gestionnaire lit `SCHEMA_NAME`, `TABLE_NAME` et `CONSTRAINT_NAME` par `GET STACKED DIAGNOSTICS` et délègue la décision à `private.attach_member_email_conflict_is_concurrent` (SQL, `STABLE`, `SECURITY INVOKER`, `search_path = ''`, aucun droit pour `anon` ni `authenticated`, appelée uniquement par `attach_member`). La conversion en `user belongs to another tenant (concurrent insert)` exige **simultanément** :
  1. schéma `public`, table `profiles`, contrainte `profiles_email_key` ;
  2. un tenant d'appelant connu ;
  3. un profil de la cible qui existe et porte **exactement l'email inséré** (l'email étant unique, c'est donc lui qui a provoqué le conflit) ;
  4. un `tenant_id` de ce profil **non nul et différent** du tenant de l'appelant.
- Dans **tous les autres cas** (autre contrainte unique, cible encore libre, cible du même tenant, cible absente, email détenu par un autre profil, contrainte non renseignée), l'erreur d'origine est relancée par `RAISE` sans paramètre : SQLSTATE `23505`, nom de contrainte et message sont conservés. Aucune violation n'est transformée en succès.
- Visibilité transactionnelle : le contrôle d'unicité B-tree attend la fin d'une transaction concurrente en cours et ne lève `23505` que si elle a validé ; `attach_member` étant `VOLATILE`, la lecture faite dans le gestionnaire prend, en `READ COMMITTED` (niveau utilisé par PostgREST), un nouvel instantané qui voit la ligne gagnante. En `REPEATABLE READ` ou `SERIALIZABLE`, l'instantané figé peut ne pas la voir : la condition 3 échoue et l'erreur d'origine est relancée (comportement sûr).
- La conversion dépend du nom `profiles_email_key` (identique dans l'environnement de référence) : si la contrainte était renommée, la conversion se désactiverait et l'erreur d'origine serait relancée.
- Preuves : pgTAP 13.12 à 13.18 (reproduction séquentielle de N3 avec une contrainte unique temporaire sur `phone`, collisions réelles de `profiles_email_key`, matrice déterministe de la décision, absence d'écriture partielle, absence de masquage) ; conversions réelles observées dans le test à deux sessions.
- Pas de cycle de verrous entre appels `attach_member` (chaque appel prend son tenant puis un seul profil). Effet de bord connu : pendant l'appel, les insertions dont la clé étrangère référence le tenant de l'appelant (télémétrie, profils) attendent la fin de la transaction.

### Garanties apportées (vérifiées sur l'instance locale)

- Un utilisateur ne modifie ni son rôle, ni son tenant, ni son statut, ni son email, directement ou via une fonction exposée.
- Un compte désactivé n'accède plus aux données (tables métier et legacy), ne rattache ni ne promeut personne, ne provisionne pas de tenant et n'écrit plus de télémétrie.
- Un tenant garde toujours au moins un admin actif via les chemins applicatifs.
- Les privilèges plateforme exigent : ligne active, profil actif, compte Auth valide, AAL2.

### Ce que la correction ne garantit pas

- `service_role` contourne toutes ces règles : le Hub doit appeler `requireSuperadmin()` avant toute opération `service_role`.
- La désactivation d'un membre par l'admin de son tenant n'existe pas encore côté cloud (R5) : un utilisateur désactivé sur le desktop seul garde son compte cloud tant qu'un superadmin ne l'a pas désactivé.
- Les tables métier autorisent toujours le `DELETE` physique dans son propre tenant (`tenant_isolation` FOR ALL), utilisé par la synchronisation desktop.

### Désactivation, sessions et révocation

- **Désactivation d'un compte** (`profiles.is_active = false`, par `service_role`) : effet **immédiat** sur toutes les requêtes base, car chaque politique et chaque fonction relit le profil ; il n'est pas nécessaire d'attendre l'expiration du JWT. Le JWT déjà émis reste cryptographiquement valide jusqu'à son expiration, mais n'ouvre plus aucune donnée. Pour couper aussi la session Auth : bannir l'utilisateur dans Supabase Auth (`banned_until`), ce qui empêche le renouvellement du jeton et retire immédiatement les privilèges plateforme.
- **Réactivation** : uniquement par `service_role` (Hub), jamais par l'utilisateur ni par `attach_member`.
- **Révocation d'un administrateur plateforme** : `update private.platform_admins set revoked_at = now(), revoked_by = <superadmin>, revoked_reason = '<motif>' where user_id = <id>` via `service_role` (la ligne est conservée pour l'historique ; la contrainte impose un motif). Effet immédiat. La désactivation du profil ou le bannissement Auth produisent le même effet sans révocation explicite.
- **Ajout d'un administrateur plateforme** : insertion dans `private.platform_admins` par `service_role` avec un motif ; l'intéressé doit enrôler un facteur TOTP avant tout accès.

### Retour arrière

- **Interdit** : revenir à une version précédente qui rétablit les anciennes autorisations (droits `UPDATE` complets sur `profiles`, `is_superadmin()` fondé sur `profiles.role`, `EXECUTE` pour `anon`, politiques legacy sur PUBLIC, `attach_member` sans contrôle d'activité). Ce serait réintroduire F3 en connaissance de cause.
- **Procédure en cas d'incident** : toute restauration passe par une **nouvelle migration corrective** qui conserve les garanties ci-dessus (par exemple un `GRANT EXECUTE` ciblé à `authenticated` si une fonction légitime a été bloquée, ou l'assouplissement documenté d'une règle R1 à R5), testée sur l'instance locale avec la suite pgTAP complète avant application.
- **Pendant la transaction de déploiement** : `ROLLBACK` reste possible tant que `COMMIT` n'a pas été exécuté (contrôles de la liste amorcée et des politiques).
- **Hub** : redéployer la version précédente du Hub est également **interdit**. Elle ne rouvre pas la faille RLS en base, mais elle rétablit pour les pages `service_role` l'accès par `profiles.role`, la claim `user_role` et l'email de repli `admin@facturier.cloud`, sans AAL2 obligatoire. En cas de régression du Hub, livrer un correctif du Hub.

## Alternatives Considered

- Réappliquer `20261028_schema_hardening.sql` : rejeté, car la migration dépend de `superadmin_whitelist` (jamais créée) et ne traite ni `tenant_id`, ni `is_active`, ni les droits d'exécution.
- Conserver uniquement le `WITH CHECK` de `profiles_update_self` et l'étendre à `tenant_id` et `is_active` : rejeté comme protection unique, car il laisse le droit `UPDATE` de table ouvert. Les privilèges de colonne plus le trigger offrent deux barrières indépendantes.
- Exiger l'AAL2 uniquement côté Hub : rejeté, car les politiques RLS utilisant `is_superadmin()` resteraient exploitables en AAL1 avec un JWT direct.
- Trigger « dernier admin » sur `profiles` pour tous les rôles : rejeté, car il bloquerait aussi les opérations `service_role` légitimes (suppression d'un tenant, support) ; la règle est appliquée dans `attach_member`, seul chemin applicatif, et les écritures directes sont déjà interdites.
- Supprimer les tables legacy : reporté, leur usage par les règles de synchronisation PowerSync configurées hors dépôt n'est pas établi.

## Risks

- Risk: l'amorçage copie dans `platform_admins` les profils dont `role` vaut `superadmin` ; un rôle posé illégitimement par le passé serait conservé.
- Mitigation: contrôle nominatif par `SELECT` sur `private.platform_admins` dans la transaction de déploiement, avant `COMMIT` (les `NOTICE` ne sont pas toujours affichés par l'éditeur SQL).
- Risk: les administrateurs plateforme sans facteur TOTP perdent l'accès au Hub jusqu'à leur enrôlement MFA.
- Mitigation: enrôlement guidé `/mfa/enroll` ; communiquer avant le déploiement.
- Risk: le desktop met en file des membres créés localement ; une rétrogradation d'un autre admin ou une création dans un tenant suspendu est désormais refusée et reste en erreur dans `pending_cloud_members`.
- Mitigation: comportement voulu (R1, R2) ; message d'erreur explicite dans `last_error`.
- Risk: fenêtre entre la migration et le déploiement du nouveau Hub : les actions RLS de l'ancien Hub sans AAL2 n'affectent plus aucune ligne tout en affichant un succès ; les pages `service_role` de l'ancien Hub suivent encore l'ancienne logique.
- Mitigation: déployer le Hub immédiatement après la migration, ou le mettre en maintenance pendant la fenêtre.
- Risk: `provision_tenant` conserve une lecture non verrouillée suivie d'un UPSERT inconditionnel ; si le titulaire d'un compte libre le lance pendant qu'un admin le rattache, le compte quitte ce tenant pour un nouveau tenant dont il devient admin (reproduit en 04F). Aucun accès aux données d'un autre tenant n'en résulte.
- Mitigation: correction du même type que E1 à traiter dans un lot ultérieur.
- Risk: dérive persistante entre le dépôt et l'environnement de référence ; `supabase db push` rejouerait des migrations jamais appliquées.
- Mitigation: déploiement manuel en transaction ; ligne de base issue de l'export dans un lot suivant.

## Verification

- Command: `npm run quality:decisions`
- Test: `supabase/tests/database/tenant_isolation_rls.test.sql` sur Supabase local : 25/28 avant toute correction ; 60/60 après la migration 20261117120000 ; 87/122 avec les tests 04D avant la migration 20261117130000 (35 échecs C1 à C3) ; 122/122 après ; 124/124 après la migration 20261117140000 (collision d'email réelle relancée sans maquillage) ; 135/151 avec les tests 04H avant la correction G1 (N3 reproduit : `P0001` au lieu de `23505|tests_tmp_profiles_phone_key`, fonction de décision absente) ; 151/151 après.
- Test: `supabase/tests/concurrency/attach_member_race.sh` (deux sessions PostgreSQL réelles) : 16 échecs sur 18 scénarios avant la migration 20261117140000 ; 58/58 sur trois exécutions après (verrou, contrôle ROW_COUNT et gestionnaire d'unicité tous sollicités). Depuis 04H, le script affirme la contention réelle (attente mesurée ; obligatoire pour les scénarios déterministes, au moins 50 % des scénarios variables), contrôle chaque fixture, refuse toute base non vide, nettoie aussi sur SIGINT/SIGTERM et couvre le retrait concurrent du dernier admin (exactement un admin actif restant).
- Test: `apps/web-hub/tests/auth-security.test.ts` 10/10 ; `apps/web-hub/tests/middleware-auth.test.ts` 14/14 (6/14 contre le middleware de 04B) ; suite Hub complète 76/76 ; `tsc --noEmit` sans erreur.
- Manual check: scripts de laboratoire `f3_repro.sql`, `f3_repro_extra.sql`, `review_04c.sql` et `powersync_legacy_04D.sql` rejoués après correction.

## Complément du 2026-12-07 — script de déploiement M2 en une transaction

`supabase/deploy_f3_transaction.sql` (nouveau, hors de `supabase/migrations`, donc jamais lu par `supabase db push`) regroupe le déploiement de F3 en une seule transaction :

0. Identification de la cible : base, utilisateur, version, nombre d'organisations et de profils.
1. **Prérequis.** En cas d'absence, la transaction échoue avant toute modification. Le script vérifie :
   - les fonctions que F3 remplace ou dont il modifie les droits, avec leur signature exacte et leur type de retour (un `CREATE OR REPLACE` échoue si le type change) ;
   - les tables `clients_legacy`, `invoices_legacy`, `sync_devices` et `sync_runs` ;
   - la colonne `tenants.status` et les colonnes de `profiles` ;
   - la contrainte `profiles_email_key` et la clé `(device_id, tenant_id)` de `sync_devices`.
2. **Les trois migrations F3**, recopiées sans modification. Leur SHA-256 figure en en-tête.
3. **Contrôles après application.** Toute garantie manquante annule la transaction :
   - absence de droit de modification de `authenticated` sur les colonnes d'autorité de `profiles` ;
   - rôle par défaut `user` ;
   - aucune fonction `SECURITY DEFINER` exécutable par `anon` ; purge et KPI réservés à `service_role` ;
   - `attach_member` et `provision_tenant` toujours ouverts à `authenticated` (desktop) ;
   - schéma `private` fermé ;
   - `is_superadmin()` ne lit plus `profiles` ; `current_tenant_id()` exige `is_active` ;
   - politiques legacy limitées à `authenticated`.
4. **Relecture nominative avant décision** : administrateurs plateforme amorcés, profils par rôle, organisations sans administrateur actif. Le fichier se termine sans `COMMIT`. L'opérateur décide `COMMIT` ou `ROLLBACK` dans la même session `psql`.

Vérification locale, sur une base PostgreSQL 18 jetable : un socle minimal reproduit les rôles et fonctions Supabase que F3 suppose, avec des données fictives. Le test ne porte pas sur le schéma réel de l'environnement de référence.
- Prérequis retirés (fonction `log_hub_action`, contrainte `profiles_email_key`) : refus nominatif, rien n'est appliqué.
- Cas nominal, puis `COMMIT` :
  - un utilisateur ne peut plus modifier son rôle ni son organisation, mais peut modifier son nom ;
  - `anon` n'exécute plus `provision_tenant` et `authenticated` ne lance plus la purge ;
  - le superadmin amorcé n'a ses privilèges qu'en AAL2, jamais un administrateur d'organisation ;
  - un compte désactivé n'a plus d'organisation.
- Seconde application : idempotente.
- Droits rouverts avant les contrôles : la transaction échoue en nommant chaque écart.
