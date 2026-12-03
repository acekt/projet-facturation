# 06 — Worktrees et branches alternatives

> **Préparation documentaire, en lecture seule.** Aucun worktree n'a été modifié. Aucun fichier n'a été copié, fusionné ou déplacé entre worktrees. Les contenus de la branche F3 ont été lus par `git show` et `git diff`, sans extraction.

## 1. Branche `security/f3-rls-platform-admins` (worktree `C:/Users/LENOVO/Downloads/facturier-sec-f3`)

### 1.1 Identité

| Élément | Valeur |
|---|---|
| Commit | `a153637`, 17/11/2026 à 19:29 (UTC+1). Auteur Git : le compte de l'utilisateur. Message co-signé par Claude |
| Base | `cabf247`, la même que `main` |
| Commits propres | **1** (`main..branche`) |
| Publication | **Poussée** sur `origin` (la référence `origin/security/f3-rls-platform-admins` pointe sur `a153637`, état du dernier `fetch` ; non revérifié en ligne) |
| Fusion dans `main` | **Non** |
| Copie de travail du worktree | Propre (0 modification) |
| Origine | Missions M04B à M04L (journaux du 17/11, de 01:43 à 18:34 UTC), commit et push demandés explicitement par l'utilisateur |
| Validation | Laboratoire Supabase **local** uniquement : pgTAP 151/151, concurrence 260/260, Hub 76/76 (source interne, `CURRENT_STATE.md` §4 et §6). **Non déployée** |

**Statut : implémentation alternative NON INTÉGRÉE.** Aucune preuve d'intégration n'existe, ni dans `main` ni dans un déploiement.

### 1.2 Fichiers propres à la branche (12 ; +2 364 et −89 lignes)

| Fichier | Nature |
|---|---|
| `supabase/migrations/20261117120000_f3_platform_admins_profiles_lockdown.sql` | Migration : `private.platform_admins` devient la seule source des super-administrateurs ; verrouillage des colonnes d'autorité de `profiles` (`tenant_id`, `role`, `is_active`, `email`) ; `anon` privé des fonctions `SECURITY DEFINER` |
| `supabase/migrations/20261117130000_f3_member_guards_platform_active_legacy.sql` | Migration : garde-fous sur les membres, comptes actifs, tables héritées limitées au tenant |
| `supabase/migrations/20261117140000_f3_attach_member_target_lock.sql` | Migration : `attach_member` avec ordre de verrouillage fixe (E1) et gestion du code 23505 (G1) |
| `supabase/tests/database/tenant_isolation_rls.test.sql` | Suite pgTAP, **810 lignes** |
| `supabase/tests/concurrency/attach_member_race.sh` | Test de concurrence à deux sessions |
| `apps/web-hub/src/lib/auth/dal.ts` | `requireSuperadmin` fondé sur `platform_admin_status()` ; **AAL2 (MFA) obligatoire** |
| `apps/web-hub/src/utils/supabase/middleware.ts` | Même règle dans le middleware |
| `apps/web-hub/src/utils/supabase/admin.ts` | Fin des replis silencieux vers la clé anon ou une clé factice |
| `apps/web-hub/src/app/forbidden/page.tsx` | Page 403 |
| `apps/web-hub/tests/auth-security.test.ts`, `middleware-auth.test.ts` | Tests du Hub |
| `docs/decisions/0087-platform-admins-profiles-lockdown-f3.md` | ADR, statut « Proposed » |

### 1.3 Différences d'architecture avec `main`

| Sujet | `main` (HEAD et copie locale) | Branche F3 |
|---|---|---|
| Désignation des super-administrateurs du Hub | `profiles.role`, claim `user_role` ou **liste d'e-mails avec une valeur par défaut codée en dur** | Table `private.platform_admins`, lue par une RPC |
| MFA du Hub | Exigée seulement si un facteur est déjà enrôlé | **Obligatoire** (AAL2) |
| `profiles` | Colonnes d'autorité modifiables par l'utilisateur lui-même | Verrouillées (droits par colonne et déclencheur) |
| Fonctions `SECURITY DEFINER` | Exécutables par `anon` | Retirées à `anon` |
| `attach_member` | Sans contrôle de l'appelant actif ; concurrence non maîtrisée | Règles R1 à R5, verrouillage ordonné |

**L'ADR-0087 relève aussi une dérive entre le dépôt et l'environnement Supabase de référence.** Celui-ci contient une politique absente des migrations, et des migrations du dépôt n'y ont jamais été appliquées. Cela renforce la question D3 : quel est cet environnement ?

### 1.4 Dépendances et conflits avec la copie de travail principale

| Point | Constat | Conséquence |
|---|---|---|
| Fichier commun | `supabase/tests/database/tenant_isolation_rls.test.sql` : **non suivi** sur `main` (version M03 de 229 lignes, créée par Claude le 17/11 à 01:01 UTC) **et** suivi dans F3 (810 lignes). 585 lignes diffèrent ; la version locale teste encore `superadmin_whitelist`, que F3 abandonne | `git merge` de F3 **refusera** de s'exécuter tant que le fichier non suivi existe. Si la version locale est commitée sur `main` avant la fusion, il y aura un **conflit** de contenu. Décision **D-07** |
| ADR-0087 | Absente de `main`, alors que `main` contient déjà les ADR 0088 à 0097 | Trou de numérotation, comblé par la fusion de F3 |
| Fichiers du Hub | Non modifiés dans la copie locale de `main` | Aucun conflit |
| Migrations Supabase | Aucune migration Supabase locale nouvelle sur `main` | Aucun conflit de nommage |
| `CURRENT_STATE.md` et `LAST_SESSION.md` | Décrivent F3 comme validée en laboratoire (sources internes) | Pas de conflit Git |
| Déploiement | Les 3 migrations doivent être appliquées **à la main, dans l'ordre, en une transaction** (message de commit) | Opération distante, hors périmètre ; décisions D-14 et D3 |

### 1.5 Recommandation (sans exécution)

Intégrer F3 **par une pull request distincte**, avant le versionnement du groupe V15 (suite de sécurité), puis traiter le fichier SQL en conflit selon la décision D-07. **Aucun déploiement Supabase** ne doit avoir lieu avant que la question D3 (nature de l'environnement) soit tranchée.

## 2. Worktrees `.gemini/antigravity`

| Worktree | Branche | HEAD | Commits hors de `main` | Modifications non commitées | Pertinence |
|---|---|---|---:|---|---|
| `fix_nextjs_playwright_sync` | idem | `f78d767` (21/08) | 0 | 0 | Aucune : entièrement contenu dans `main` |
| `fix_playwright_storage_state` | idem | `33dda08` (24/08) | 0 | **9** : `playwright.config.ts` et 8 fichiers `tests/e2e/**` | Modifications d'août, **origine inconnue** (Antigravity probable, d'après l'emplacement), étrangères aux missions récentes. À conserver en l'état ; décision **D-16** |

## 3. Stashes et autres branches

- **Stashes** : `stash@{0}` et `stash@{1}`, sur des branches anciennes (fonctionnalités d'avoirs et de PDF, état de `main` en `c5002ad`). Ils sont étrangers à la période étudiée. À conserver ; ne pas les appliquer sans revue.
- **Branches locales anciennes** :
  - `chore/rebrand-facturier-…` ;
  - `feat/sqlite-quotes-workflow-…` ;
  - `feature/qa-deep-audit-report-…`.

  Elles n'ont pas été analysées en détail : aucun lien avec la copie de travail actuelle n'a été trouvé.
- **155 branches distantes** : surtout des rapports d'audit automatiques. Hors périmètre de l'intégration.
