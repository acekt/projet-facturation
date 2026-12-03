# 12 — Passation pour la prochaine session Claude Code

> À lire en premier par la session qui reprendra le projet. Ce document ne remplace ni [08](08-PROPOSED-COMMIT-PLAN.md), ni [10](10-USER-DECISIONS.md).

## 1. Où en est-on (01/12/2026)

- La **mission 10** (préparation du versionnement) est **terminée en lecture seule** :
  - aucune opération Git modificatrice, aucune correction de code, aucun test, aucune construction et aucun accès réseau ;
  - seuls les 13 documents de `docs/mission-10-preparation/` ont été ajoutés.
- **Rien n'est encore versionné.**
  - Copie de travail de `main` : HEAD `cabf247` (09/11), **172 fichiers suivis modifiés et 174 non suivis**, auxquels s'ajoutent les 13 documents de cette mission.
  - La branche `security/f3-rls-platform-admins` (`a153637`) est poussée mais pas fusionnée.
- **L'utilisateur doit d'abord répondre aux décisions D-01 à D-17** ([10](10-USER-DECISIONS.md)). La plus urgente, **D-13**, ne concerne pas Git : changer le mot de passe Supabase exposé dans un journal de session.

## 2. Faits établis, à ne pas re-dériver

| Fait | Preuve |
|---|---|
| **151** fichiers viennent entièrement de Claude Code ; **57** sont mixtes ; **137** sont préexistants (auteur non déterminé) ; **1** est généré (`apps/desktop/AGENTS.md`) | [03](03-CHANGE-PROVENANCE.md), registre [02](02-MODIFIED-FILES-INVENTORY.md) |
| L'état du **17/11 à 02:46** est la frontière exacte entre le travail préexistant et celui de Claude ; il est intégralement archivé | `Downloads\facturier-backups\2026-11-17\work\` : `MANIFEST.sha256` vérifié ; 151 pré-images = HEAD, 151 post-images = archive |
| Seuls 2 fichiers de Claude sont antérieurs à cette photographie : les 2 tests de sécurité de M03 | Journaux du 17/11, 00:56 et 01:01 UTC |
| Le Copilot (préexistant, défaut F6) est **importé** par les éditeurs et le cadre : on ne peut pas l'écarter | [04](04-INTEGRATION-GROUPS.md) §4 |
| Les migrations 0011 (préexistante) et 0012 à 0014 (Claude), avec `index.ts`, forment un bloc | [05](05-MIGRATIONS-AND-TESTS-MAPPING.md) §1 |
| La migration 0010, déjà publiée, a été modifiée localement (2 index) | `git diff HEAD` de ce fichier |
| `tenant_isolation_rls.test.sql` existe en deux versions : locale (229 lignes) et F3 (810 lignes) | [06](06-WORKTREE-AND-BRANCH-ANALYSIS.md) §1.4 |
| F1, F2, F4, F5, F6, l'exposition de `smtpPass` et l'absence de révocation sont **présents** dans le code ; seul F3 est corrigé, sur sa branche | [04](04-INTEGRATION-GROUPS.md) §3, groupe E |
| Les 155 fichiers sensibles du dépôt sont tous ignorés ; aucun secret n'a été trouvé dans les 346 fichiers candidats | [07](07-VERSIONING-RISKS.md) |

## 3. Comment reprendre (mission d'intégration, après autorisation)

1. Relire les réponses de l'utilisateur aux décisions D-01 à D-17.
2. **Refaire une empreinte** (même méthode que [11](11-PRESERVATION-REPORT.md)) et la comparer à celle de la mission 10. En cas d'écart : s'arrêter et le signaler.
3. Faire exécuter les préalables P3 et P4 de [08](08-PROPOSED-COMMIT-PLAN.md) §2 : sauvegarde complète hors du dépôt, puis extraction vérifiée des archives du 17/11.
4. Suivre [08](08-PROPOSED-COMMIT-PLAN.md) groupe par groupe :
   - uniquement des listes explicites, jamais `git add .` ;
   - le contenu de la série S vient de l'**archive**, et non de la copie de travail ;
   - aucun push avant le contrôle final et la décision D-12.
5. Pour les points de contrôle : utiliser un **worktree de vérification séparé**. `npm ci` y demande un accès réseau à autoriser. Un seul `next dev` à la fois (voir la mémoire « harnais de test »).

## 4. Pièges connus

- `next dev` **recrée** `apps/desktop/AGENTS.md`. Ne pas lancer `next dev` pendant l'intégration.
- `core.autocrlf=true`, sans `.gitattributes` : utiliser `git hash-object -w --path=<chemin>` pour la série S.
- La règle `.gitignore` `data/` ignore tout dossier nommé `data`, y compris les résultats d'audit référencés par les rapports.
- Les sessions du 17/11 (`889abcb2`, `bbf264f1`, `07167552`) contiennent les **mêmes événements**, parce qu'il s'agit de sessions reprises. Pour toute analyse, dédoublonner par identifiant d'outil.
- L'un de ces journaux contient des identifiants de base en clair. **Ne jamais les citer.**
- Les bases Antigravity et Codex (`.db`, `.sqlite`) ne doivent pas être ouvertes (règle de l'utilisateur).

## 5. Outils de cette mission (hors dépôt, dans le dossier temporaire de session)

Dossier `scratchpad\m10-travail\scripts\` :

| Script | Rôle |
|---|---|
| `claude_writes.py`, `replay.py`, `reverse.py` | Extraction et rejeu des écritures de Claude |
| `near.py`, `mtimecheck.py` | Recoupement des dates |
| `deps.py`, `groupes.py` | Dépendances et groupes |
| `registre.py`, `gen02.py`, `gen08.py` | Génération des livrables |
| `secrets.py` | Recherche de secrets, sans valeurs |

Le script d'empreinte est `scratchpad\m10-empreinte.sh`.

Le dossier temporaire peut être effacé par un redémarrage. **Les livrables de `docs/mission-10-preparation/` contiennent tous les résultats utiles.**
