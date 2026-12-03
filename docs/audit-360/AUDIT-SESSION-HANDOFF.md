# Document de reprise de l'audit 360°

> **Audit statique du monorepo Facturier, 30/11/2026.** Ce n'est ni une recette, ni un audit opérationnel de production. Ce document permet de reprendre l'audit sans refaire l'investigation.

## 1. État de l'audit

| Phase | État |
|---|---|
| 0. Empreinte initiale | **Terminée** le 30/11 à 22:34 (heure locale), hors du dépôt. Contenu détaillé au §3. |
| 1. Reconnaissance | Terminée |
| 2. Cartographie fonctionnelle | Terminée : [02](02-FUNCTIONAL-ANALYSIS.md) et [18](18-IMPLEMENTATION-STATUS.md) |
| 3. Cartographie technique | Terminée : [03](03-TECHNICAL-ARCHITECTURE.md) à [16](16-GIT-PROJECT-HISTORY.md) |
| 4. Vérification | Terminée pour les constats du [registre 21](21-EVIDENCE-REGISTER.md) |
| 5. Synthèse | Terminée : [17](17-TECHNICAL-DEBT-RISKS.md), [19](19-RECOMMENDED-ROADMAP.md), [00](00-EXECUTIVE-SUMMARY.md) |
| 6. Livrables | Les 23 documents existent ; voir le contrôle du [22](22-AUDIT-COVERAGE.md) |
| 7. Clôture | Voir le §5 de [22-AUDIT-COVERAGE.md](22-AUDIT-COVERAGE.md) |

## 2. Règles en vigueur pour une reprise

- **Lecture seule.** Interdits :
  - lancer un test, un typecheck, un build, un serveur, une migration ;
  - tout accès réseau ;
  - toute opération Git qui modifie le dépôt.
- Toutes les commandes Git d'audit passent par `GIT_OPTIONAL_LOCKS=0`.
- **Fichiers sensibles** : `.env.local`, toute base `*.sqlite` ou `*.db`, `%APPDATA%\Facturier`. On n'en lit pas le contenu et on ne les hache pas ; seules leurs métadonnées sont relevées.
- **Écritures autorisées** : uniquement dans `docs/audit-360/`.
- **Origine du code**, à indiquer pour chaque preuve :
  - `[HEAD]` : identique au commit `cabf247` ;
  - `[LOCAL-MODIFIÉ]` : fichier suivi, modifié et non commité ;
  - `[NON-SUIVI]` : fichier jamais commité ;
  - `[AUTRE-WORKTREE:<nom>]` : présent uniquement dans un autre worktree.

## 3. Empreinte initiale (hors du dépôt)

Dossier : `C:\Users\LENOVO\AppData\Local\Temp\claude\4ba3686242c5ac0c\95111dd8-e4b2-40ea-ac5e-104fd2e5d987\scratchpad\audit360-empreinte-initiale\`

| Fichier | Contenu |
|---|---|
| `01-head.txt` | `cabf247e9fb14f5a0bb3ec0743dc0a066f2cb983` |
| `02-status-v2.txt` | `git status --porcelain=v2 -uall` |
| `03-stash.txt`, `04-worktrees.txt`, `05-branches.txt`, `06-refs.txt`, `07-tags.txt` | État des références Git |
| `08-worktrees-etat.txt` | HEAD et nombre de modifications de chaque worktree |
| `10-chemins-modifies-non-suivis.txt` | 322 chemins : 172 modifiés et 150 non suivis |
| `11-sha256-ordinaires.txt` | SHA-256 des 322 fichiers ordinaires |
| `12-sensibles-dans-status.txt` | Vide : aucun fichier sensible n'apparaît dans `git status` |
| `20-sensibles-depot-metadonnees.txt` | 155 fichiers sensibles du dépôt : chemin, taille, date |
| `21-appdata-facturier-metadonnees.txt` | 5 136 fichiers de `%APPDATA%\Facturier` : chemin, taille, date |

Le manifeste de ces fichiers est dans `audit360-empreinte-initiale.manifest.sha256`, à côté du dossier. Les fichiers de travail (inventaire du code) sont dans `audit360-travail/`.

## 4. Fichiers déjà examinés (essentiel)

- **Desktop, Electron** : `main.js`, `main/*.js`, `preload.js`.
- **Desktop, Next.js** : `proxy.ts`, `instrumentation*.ts`, `next.config.mjs`, `electron-builder.yml`, `package.json`.
- **Desktop, logique serveur** : toutes les `app/actions/*` (mesure des accès directs à la base), `lib/api/{auth,tenant,license,hub-cache}.ts`, `lib/sync/*`, `lib/cloud/*`, `lib/db.ts`, `lib/db/migrations/*`, `lib/backup.ts`, `main/secrets.js`, `lib/env.ts`.
- **Desktop, tests** : inventaire complet.
- **Web-hub** : liste des sources, `lib/auth/dal.ts`, `utils/supabase/admin.ts`, gardes des actions serveur.
- **Supabase** : 8 migrations, `deploy_all_migrations.sql`, `tests/`.
- **Autres worktrees** :
  - écart de `security/f3-rls-platform-admins` par rapport à `main` ;
  - les deux worktrees `.gemini` n'ont aucun commit absent de `main`.
- **Documentation** : `.antigravity`, `PROJECT_BRIEF.md`, `CURRENT_STATE.md`, `docs/ARCHITECTURE.md`, `docs/RUNBOOK.md`, ADR 0093 à 0097, catalogue de la mission 09.

## 5. Ce qui n'a pas été examiné en détail

Voir le §3 de [22-AUDIT-COVERAGE.md](22-AUDIT-COVERAGE.md). En résumé :

- les composants d'interface, ligne par ligne ;
- les pages du Hub, une par une ;
- le contenu SQL complet des politiques RLS ;
- les 97 ADR, une par une.

## 6. Prochaines étapes, si l'audit est repris

1. Vérifier l'empreinte (§5 de [22](22-AUDIT-COVERAGE.md)) avant toute nouvelle lecture.
2. Approfondir les politiques RLS une par une, à partir des migrations.
3. Avec une autorisation explicite, exécuter les suites de tests sur une copie, pour faire passer les niveaux de TESTÉE à VALIDÉE.
