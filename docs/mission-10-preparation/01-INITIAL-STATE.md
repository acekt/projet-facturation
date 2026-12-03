# 01 — État initial du dépôt (mission 10)

> **Préparation documentaire, en lecture seule.** Aucune opération Git modificatrice, aucun test, aucune construction et aucun accès réseau n'ont été réalisés. Toutes les commandes Git ont été lancées avec `GIT_OPTIONAL_LOCKS=0`.

## 1. Photographie au début de la mission

L'empreinte initiale a été relevée le **01/12/2026 à 00:35:44 (UTC+1)**, avant toute autre opération. Elle est conservée hors du dépôt, dans le dossier temporaire de la session (`scratchpad\m10-empreinte-initiale\`) et scellée par un manifeste SHA-256 (`m10-empreinte-initiale.manifest.sha256`). Le contrôle a vérifié que ce chemin ne se trouve pas sous la racine Git avant toute écriture.

| Élément | Valeur |
|---|---|
| Racine du monorepo | `C:/Users/LENOVO/Downloads/fintech-invoicing-app` |
| Branche courante | `main` |
| HEAD | `cabf247e9fb14f5a0bb3ec0743dc0a066f2cb983`, fusion de la PR #202 du **09/11/2026 à 22:03** |
| Fichiers suivis modifiés (non indexés) | **172** |
| Fichiers suivis supprimés localement | **0** |
| Fichiers indexés (`git add` déjà fait) | **0** |
| Fichiers non suivis | **174** |
| Total des entrées à traiter | **346** |
| Fichiers sensibles présents dans `git status` | **0** : tous sont ignorés par `.gitignore` |
| Configuration des fins de ligne | `core.autocrlf=true`, pas de `.gitattributes` |

Les 174 fichiers non suivis comprennent les **24 documents de l'audit 360** (`docs/audit-360/`), créés le 30/11. Ils n'existaient pas lors de l'empreinte de l'audit 360.

## 2. Comparaison avec la clôture de l'audit 360 (30/11)

| Contrôle | Résultat |
|---|---|
| `git status` hors `docs/audit-360/` | Identique, ligne à ligne |
| SHA-256 des 322 fichiers ordinaires de l'audit 360 | **322 sur 322 identiques** |
| HEAD, stashes, worktrees, branches, références, tags | Identiques |
| Métadonnées des 155 fichiers sensibles du dépôt | Identiques. L'ordre de tri différait selon la locale ; la comparaison a été refaite avec `LC_ALL=C` |
| Métadonnées des 5 136 fichiers de `%APPDATA%\Facturier` | Identiques |

**Conclusion.** Depuis la fin de l'audit 360, seuls ses 24 documents se sont ajoutés. Aucun fichier préexistant n'a changé.

## 3. Worktrees

| Worktree | Branche | HEAD | Modifications non commitées | Statut |
|---|---|---|---|---|
| `fintech-invoicing-app` (principal) | `main` | `cabf247` | 346 | Copie de travail à protéger |
| `C:/Users/LENOVO/Downloads/facturier-sec-f3` | `security/f3-rls-platform-admins` | `a153637` (17/11, 19:29) | 0 | Implémentation alternative **non intégrée** à `main` (voir [06](06-WORKTREE-AND-BRANCH-ANALYSIS.md)) |
| `.gemini/antigravity/worktrees/.../fix_nextjs_playwright_sync` | idem | `f78d767` (21/08) | 0 | Aucun commit propre |
| `.gemini/antigravity/worktrees/.../fix_playwright_storage_state` | idem | `33dda08` (24/08) | **9** tests E2E modifiés | Aucun commit propre ; modifications d'origine inconnue, d'août |

## 4. Branches, stashes et tags

- **Branches locales** : `main`, `security/f3-rls-platform-admins`, les deux branches `.gemini`, et trois branches anciennes (`chore/rebrand-facturier-…`, `feat/sqlite-quotes-workflow-…`, `feature/qa-deep-audit-report-…`).
- **Branches distantes** : 155 références `origin/*`, surtout des rapports automatiques `*-audit-report-*` et `jules-*`. La référence locale `origin/security/f3-rls-platform-admins` pointe sur `a153637`. **La branche F3 a donc été poussée** (le 17/11, à la demande « vas-y, pousse »), mais elle n'est **pas fusionnée**.
- **Stashes** : 2, anciens et étrangers à la période étudiée.
  - `stash@{0}` : « WIP: credit-notes and PDF features », sur `feat/sqlite-quotes-workflow-…`.
  - `stash@{1}` : « WIP on main: c5002ad ».
- **Tag** : `v1.0.2`, le seul.
- **Accès réseau** : aucun. L'état réel du dépôt distant n'a pas été consulté ; seules les références locales ont été lues.

## 5. Fichiers sensibles : existence seulement

Aucun de ces fichiers n'a été lu, copié ni haché.

| Ensemble | Nombre | Règle `.gitignore` qui les couvre | Suivis par Git ? |
|---|---:|---|---|
| Bases SQLite et sauvegardes sous `data/` (dont `apps/desktop/data/`) | 146 | `.gitignore` : `data/` | Non |
| Paquets construits sous `release/` | 6 | `.gitignore` : `release/` | Non |
| `apps/desktop/.env.local` | 1 | `.gitignore` : `.env*.local` | Non |
| `apps/web-hub/.env.local` | 1 | `apps/web-hub/.gitignore` : `.env*` | Non |
| `apps/desktop/facturier.db` | 1 | `.gitignore` : `*.db` | Non |
| **Total dans le dépôt** | **155** | — | **0** |
| `%APPDATA%\Facturier` (base installée, sauvegardes, `secrets.json`, journaux) | 5 136 | Hors dépôt | — |

## 6. Sources de preuve hors dépôt, consultées en lecture seule

| Source | Usage | Remarque |
|---|---|---|
| Journaux de session Claude Code (`~/.claude/projects/…`, 4 sessions du 17/11 au 01/12 et 1 sous-agent) | Seuls les chemins et les horodatages des écritures, ainsi que les consignes datées, ont été extraits | L'un de ces journaux contient des identifiants de base Supabase transmis en clair le 17/11 : voir [07](07-VERSIONING-RISKS.md) §1 |
| `Downloads\facturier-backups\2026-11-17\` | État Git complet **au 17/11, 02:46**, avant la quasi-totalité des interventions de Claude | 11 archives vérifiées contre `MANIFEST.sha256`. L'archive `ignored-local-SECRETS` n'a pas été ouverte |
| `Downloads\facturier-backups\2026-11-*-avant\` | Copies « avant lot » faites par Claude | Utilisées comme indices de chronologie |
| `.gemini\antigravity\conversations\*.db`, `.codex\*.sqlite` | Métadonnées seulement (dates) | Bases : non ouvertes, conformément à la règle 4.3 |
