# 16 — Historique Git et état du dépôt

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).
>
> **Méthode.** Commandes en lecture seule (`log`, `status`, `branch`, `worktree list`, `stash list`, `diff --stat`), toutes avec `GIT_OPTIONAL_LOCKS=0`. **Aucune** opération Git qui modifie le dépôt.
>
> **Ne pas confondre** :
> - le code **local** (copie de travail) ;
> - le code **commité** (`main`, `cabf247`) ;
> - le code **poussé** (`origin/main`, identique à `cabf247` d'après `CURRENT_STATE.md` du 18/11 ; non revérifié, faute d'accès réseau) ;
> - le code **déployé**, inconnu.

## 1. État au 30/11/2026, 22:34 (empreinte initiale)

| Élément | Valeur |
|---|---|
| Branche | `main` |
| HEAD | `cabf247e9fb14f5a0bb3ec0743dc0a066f2cb983`, « Merge pull request #202 », 09/11/2026 |
| Fichiers suivis modifiés | **172** (12 588 insertions, 4 699 suppressions selon `git diff --shortstat HEAD`) |
| Fichiers non suivis | **150** (hors fichiers ignorés) |
| Index | Vide |
| Stash | 2 : `stash@{0}`, « WIP: credit-notes and PDF features » (22/05, branche `feat/sqlite-quotes-workflow-…`), et `stash@{1}`, « WIP on main: c5002ad » (16/05). **Intacts, à ne pas toucher** |
| Tags | 1 seul : `v1.0.2` sur `0c473cb` (08/09/2026, « fix(ci): workflow reecrit… ») |
| Branches locales | `main`, `chore/rebrand-facturier-…`, `feat/sqlite-quotes-workflow-…`, `feature/qa-deep-audit-report-…`, `fix_nextjs_playwright_sync`, `fix_playwright_storage_state`, `security/f3-rls-platform-admins` |
| Branches distantes | 155, en majorité des rapports d'audit automatiques (`*qa-deep-audit-report*`, `jules-*`, `audit-*`) |

**Évolution depuis le 18/11** (comparaison avec `CURRENT_STATE.md` §2) : de 156 à 172 fichiers modifiés, de 76 à 150 fichiers non suivis. Cette croissance vient des missions 08 et 09.

## 2. Worktrees

| Chemin | Branche | HEAD | Contenu absent de `main` |
|---|---|---|---|
| `C:/Users/LENOVO/Downloads/fintech-invoicing-app` | `main` | `cabf247` | — (copie principale) |
| `C:/Users/LENOVO/Downloads/facturier-sec-f3` | `security/f3-rls-platform-admins` | `a153637` | **Oui** : voir le §3 |
| `C:/Users/LENOVO/.gemini/antigravity/worktrees/fintech-invoicing-app/fix_nextjs_playwright_sync` | `fix_nextjs_playwright_sync` | `f78d767` | **Non** : `git diff --stat main...fix_nextjs_playwright_sync` est vide (déjà intégré) |
| `C:/Users/LENOVO/.gemini/antigravity/worktrees/fintech-invoicing-app/fix_playwright_storage_state` | `fix_playwright_storage_state` | `33dda08` | **Non** : même constat |

## 3. Branche `security/f3-rls-platform-admins` : implémentation alternative, non intégrée

**Un commit** : `a153637`, « fix(security): lock down profiles, platform admins and attach_member (F3, E1) ». 12 fichiers, 2 364 insertions et 89 suppressions par rapport à la base commune avec `main`.

| Fichier (branche F3) | Nature |
|---|---|
| `supabase/migrations/20261117120000_f3_platform_admins_profiles_lockdown.sql` (230 l.) | Nouvelle table d'autorité `private.platform_admins` ; verrouillage de `profiles` |
| `supabase/migrations/…_f3_member_guards_platform_active_legacy.sql` (301 l.) | Gardes sur les membres |
| `supabase/migrations/20261117140000_f3_attach_member_target_lock.sql` (195 l.) | Verrouillage de `attach_member` |
| `supabase/tests/database/tenant_isolation_rls.test.sql` (+810 l.) | Tests pgTAP |
| `supabase/tests/concurrency/attach_member_race.sh` (376 l.) | Test de concurrence |
| `apps/web-hub/src/lib/auth/dal.ts` | `requireSuperadmin` fondée sur la RPC `platform_admin_status()` ; **AAL2 obligatoire** ; fin des droits accordés par e-mail ou par claim |
| `apps/web-hub/src/utils/supabase/admin.ts`, `middleware.ts`, `app/forbidden/page.tsx` | Durcissement du Hub |
| `apps/web-hub/tests/auth-security.test.ts`, `middleware-auth.test.ts` | Tests du Hub |
| `docs/decisions/0087-platform-admins-profiles-lockdown-f3.md` | ADR-0087, **absente de `main`** |

**État**
- **Non intégrée** à `main`. Aucune pull request trouvée ; `gh` n'est pas installé d'après `CURRENT_STATE.md`.
- **Non déployée.**
- **Résultats historiques** : 151/151 pgTAP, 260/260 en concurrence, 76/76 pour le Hub, le 17/11, sur un **labo local** ([11](11-TESTING-QUALITY-AUDIT.md)).

Ces éléments **ne sont pas** pris en compte comme des faits de `main` dans les autres documents.

## 4. Grandes étapes

Elles sont déduites des messages de commit et des dates d'ajout des fichiers.

| Période | Étape | Indices |
|---|---|---|
| 15/05/2026 | Premier commit ; backend SQLite et devis avec fiscalité gabonaise | `34948b5`, `10f5fe9` |
| Mai 2026 | Projet nommé « L'Étoile », puis renommé « Facturier » | `5bcbb84`, `e305508` (« L'Étoile v5.0 ») ; branche `chore/rebrand-facturier-…` |
| Juin à août 2026 | Développement de l'application desktop (185 commits) | — |
| 08/09/2026 | Tag `v1.0.2` (correctif de CI) | `0c473cb` |
| Septembre 2026 | Pic d'activité : 204 commits, nombreuses fusions de rapports d'audit automatiques | Branches `qa-*` et `jules-*` |
| 23/10/2026 | Architecture Hub & Spoke complète : synchronisation, paquet, cloud. Création de `apps/web-hub` | `acd121e` |
| 28-29/10/2026 | Migrations Supabase de durcissement ; ADR-0038 (retrait de PowerSync), ajoutée par `cac2d66` | Migrations `20261028_*` |
| 31/10 au 03/11/2026 | Stock, livre des comptes | `5a96de7`, `804cae2` |
| 09/11/2026 | Dernier commit sur `main` (PR #202) | `cabf247` |
| 17/11/2026 | Correction F3 sur sa branche | `a153637` |
| 17/11 au 30/11/2026 | Missions 05, 06, 08 et 09 : audit, corrections, **non commitées** | Copie de travail |

**Le Copilot IA et PowerSync n'apparaissent dans aucun message de commit.** Le Copilot (`ai-copilot.actions.ts`, `components/ai/`) est **entièrement non suivi**.

## 5. ADR et documentation

| Élément | Constat |
|---|---|
| ADR suivies | 69 fiches numérotées, de 0001 à 0069 |
| ADR non suivies | 27 : 0070 à 0086, et 0088 à 0097 |
| ADR-0087 | Uniquement sur la branche F3 |
| Modèle | `docs/decisions/TEMPLATE.md` |
| Contrôle | `npm run quality:decisions`, non exécuté dans cet audit |
| TODO, FIXME, HACK dans le code applicatif | 6, dont 4 qui sont en réalité des motifs de détection de valeurs factices (`useSetupWizard.ts`) |

## 6. Conventions

- **Messages de commit** : style Conventional Commits majoritaire (`fix` 98, `feat` 94, `docs` 40, `chore` 34, `refactor` 21, `test` 20, `perf` 7), plus 170 fusions de PR.
- **Contributeurs** : deux auteurs (360 et 208 commits). Les noms ne sont pas repris ici.
- **Organisation des branches** : branches de fonctionnalité et d'audit fusionnées par PR dans `main`. De nombreuses branches distantes n'ont pas été supprimées.

## 6 bis. Synthèse du risque Git

1. **Plus de trois semaines de travail ne sont versionnées nulle part** : 172 fichiers modifiés, 150 non suivis, dont 4 migrations, 27 ADR, 67 tests et tout le Copilot. Une panne de disque ou une opération Git destructive les ferait perdre ([GIT-01](21-EVIDENCE-REGISTER.md)).
2. Dans une même copie de travail se **mêlent** :
   - les modifications des missions ;
   - les modifications antérieures d'autres agents ou de l'utilisateur (par exemple `sessionTimeout min(0)` dans `lib/validations.ts`).

   Git ne peut pas séparer automatiquement ces deux origines.
3. La correction de sécurité F3 attend son intégration depuis le 17/11.
