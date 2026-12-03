# 11 — Rapport de préservation : comparaison des empreintes initiale et finale

> **Contrôle de clôture de la mission 10 (étape D).** Toutes les commandes de contrôle sont en lecture seule (`GIT_OPTIONAL_LOCKS=0`). Aucune réparation n'a été tentée ; aucune n'était nécessaire.

## 1. Empreintes

| Empreinte | Date (UTC+1) | Emplacement (hors du dépôt, vérifié avant écriture) |
|---|---|---|
| Initiale | 01/12/2026, 00:35:44, **avant toute autre opération** | `scratchpad\m10-empreinte-initiale\`, scellée par `m10-empreinte-initiale.manifest.sha256` |
| Clôture | Après la rédaction de 12 des 13 livrables | `scratchpad\m10-empreinte-cloture\` |
| Contrôle final | Après la rédaction de ce document | Commandes rejouées (§3) |

Le dossier temporaire est celui de la session Claude Code : `C:\Users\LENOVO\AppData\Local\Temp\claude\…\scratchpad\`. Son chemin ne commence pas par la racine du dépôt.

**Contenu de chaque empreinte** :
- `git status --porcelain=v2 --untracked-files=all` ;
- `git rev-parse HEAD`, `git stash list`, `git worktree list --porcelain`, `git branch -a -vv`, `git for-each-ref`, `git tag -l` ;
- l'état de chaque worktree (HEAD et nombre de modifications) ;
- le SHA-256 des 346 fichiers modifiés ou non suivis ;
- l'existence, la taille et la date des fichiers sensibles du dépôt (155) et de `%APPDATA%\Facturier` (5 136), **sans lecture ni hash**.

## 2. Résultats

| # | Vérification | Méthode | Résultat |
|---:|---|---|---|
| 1 | Intégrité de l'empreinte initiale | `sha256sum -c` du manifeste | **Intacte** |
| 2 | HEAD | Comparaison de `01-head.txt` | **Identique** (`cabf247e9fb1…`) |
| 3 | Stashes | `03-stash.txt` | **Identiques** (2) |
| 4 | Worktrees (liste) | `04-worktrees.txt` | **Identiques** (4) |
| 5 | Branches locales et distantes | `05-branches.txt` | **Identiques** |
| 6 | Références | `06-refs.txt` | **Identiques** |
| 7 | Tags | `07-tags.txt` | **Identiques** (`v1.0.2`) |
| 8 | État des worktrees | `08-worktrees-etat.txt` | F3 : 0 modification, inchangé ; `.gemini` : 0 et 9, inchangés. Worktree principal : 346 → 358 à la clôture, soit **+12**, les seuls documents de la mission |
| 9 | `git status` hors `docs/mission-10-preparation/` | Comparaison ligne à ligne | **Identique** |
| 10 | Nouveaux fichiers | Comparaison des listes de chemins | **Uniquement des fichiers de `docs/mission-10-preparation/`** (§3) |
| 11 | Fichiers ordinaires préexistants | `sha256sum -c` des 346 empreintes initiales | **346 sur 346 identiques**, 0 échec |
| 12 | Fichiers sensibles du dépôt | Existence, taille et date (tri `LC_ALL=C`) | **155 sur 155 identiques** |
| 13 | `%APPDATA%\Facturier` | idem | **5 136 sur 5 136 identiques** |
| 14 | Archives du 17/11 (`facturier-backups\2026-11-17`), lues pendant la mission | `sha256sum -c` du manifeste, hors archive des secrets | **11 sur 11 intactes** |

## 3. Nouveaux fichiers autorisés

À la clôture, les 12 documents suivants avaient été créés :

```text
docs/mission-10-preparation/00-EXECUTIVE-SUMMARY.md
docs/mission-10-preparation/01-INITIAL-STATE.md
docs/mission-10-preparation/02-MODIFIED-FILES-INVENTORY.md
docs/mission-10-preparation/03-CHANGE-PROVENANCE.md
docs/mission-10-preparation/04-INTEGRATION-GROUPS.md
docs/mission-10-preparation/05-MIGRATIONS-AND-TESTS-MAPPING.md
docs/mission-10-preparation/06-WORKTREE-AND-BRANCH-ANALYSIS.md
docs/mission-10-preparation/07-VERSIONING-RISKS.md
docs/mission-10-preparation/08-PROPOSED-COMMIT-PLAN.md
docs/mission-10-preparation/09-RESTART-ROADMAP.md
docs/mission-10-preparation/10-USER-DECISIONS.md
docs/mission-10-preparation/12-SESSION-HANDOFF.md
```

Le **contrôle final**, rejoué après l'écriture de ce rapport, doit trouver en plus **ce seul fichier** : `docs/mission-10-preparation/11-PRESERVATION-REPORT.md`, soit 13 documents au total.

Les documents de `docs/audit-360/` n'ont pas été modifiés : leurs SHA-256 font partie des 346 fichiers contrôlés.

## 4. Écritures faites hors du dépôt pendant la mission

| Emplacement | Contenu | Remarque |
|---|---|---|
| `scratchpad\m10-empreinte-initiale\`, `m10-empreinte-cloture\`, manifeste | Empreintes | Dossier temporaire de session |
| `scratchpad\m10-travail\` | Tableaux de travail, scripts d'analyse, extraction des **archives du 17/11** (`etat-1711\`) | Contenus de code source uniquement, sans l'archive des secrets. Une ligne de consigne contenant des identifiants y a été **masquée** |
| Mémoire de Claude Code (`~/.claude/projects/…/memory/`) | Une note de mission | Hors dépôt |

**Aucune écriture** n'a eu lieu dans `facturier-backups`, dans les worktrees, dans `%APPDATA%\Facturier` ni dans une base de données.

## 5. Incidents de méthode (sans effet sur le dépôt)

1. **Ordre de tri.** La première comparaison des métadonnées sensibles avec l'empreinte de l'audit 360 a signalé des écarts. Ils venaient d'un ordre de tri différent selon la locale. Après tri `LC_ALL=C`, les listes sont identiques.
2. **Fins de ligne CRLF.** Le premier croisement entre les écritures de Claude et l'inventaire a donné 0 résultat : les fichiers produits par Python sous Windows avaient des fins de ligne CRLF. Après normalisation : 184 chemins en commun.
3. **Contenu non chargé.** Le premier rejeu des écritures de Claude laissait 26 cas indéterminés : le contenu initial n'est pas conservé quand le fichier n'a pas été chargé en entier. Ces cas ont été tranchés par la méthode du rejeu inverse, puis par la photographie du 17/11.

## 6. Conclusion

**Aucun fichier applicatif, aucune configuration, aucun test, aucune migration, aucun ADR, aucune base de données, aucun élément Git (HEAD, index, références, branches, worktrees, stashes) n'a été modifié par la mission 10.** Les seuls ajouts au dépôt sont les 13 documents de `docs/mission-10-preparation/`.
