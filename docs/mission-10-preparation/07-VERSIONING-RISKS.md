# 07 — Risques de versionnement, secrets et fichiers à exclure

> **Préparation documentaire, en lecture seule.** Aucune valeur de secret n'est reproduite. Les recherches ont relevé le fichier, la ligne et le **type** de motif ; pour les e-mails, seul le domaine a été affiché. `.gitignore` n'a pas été modifié et aucun fichier n'a été supprimé.

## 1. Secret détecté hors du dépôt : à traiter en priorité

| Élément | Constat | Risque | Action recommandée |
|---|---|---|---|
| Identifiants de connexion à une base PostgreSQL Supabase (hôte du pooler, utilisateur, **mot de passe**) | Transmis **en clair** dans une consigne de session Claude Code le 17/11 vers 02:33 UTC. Ils figurent donc dans le journal local de cette session (`~/.claude/projects/…/07167552-….jsonl`, et dans les sessions reprises qui en contiennent une copie) | Quiconque lit ce profil Windows ou ces journaux peut se connecter à la base de l'environnement concerné. Si c'est la production, l'accès porte sur les données réelles | **Changer le mot de passe de la base** dans la console Supabase (décision **D-13**), puis ne plus transmettre d'identifiants en clair dans une session. **Ce fichier n'est pas dans le dépôt** : il n'y a aucun risque de commit, mais le risque d'accès existe déjà |

**Ce qui n'a pas été trouvé.** Dans les 346 fichiers candidats, la recherche n'a trouvé :
- aucune clé Google, OpenAI ou Supabase réelle ;
- aucun jeton JWT, ni aucune chaîne de connexion avec mot de passe ;
- aucune clé privée ni aucune URL de projet Supabase.

## 2. Fichiers sensibles : à exclure du versionnement

Tous sont **déjà ignorés** par Git. Aucun ne figure dans `git status`, et aucun n'est suivi (vérifié par `git check-ignore` et `git ls-files`).

| Fichiers | Nombre | Pourquoi les exclure | Couverture actuelle |
|---|---:|---|---|
| `apps/desktop/.env.local`, `apps/web-hub/.env.local` | 2 | Secrets réels de configuration (valeurs non lues) | `.env*.local` ; `apps/web-hub/.gitignore` : `.env*` |
| Bases `*.sqlite`, `-wal` et `-shm` et sauvegardes sous `apps/desktop/data/`, `data/` | 146 | Données métier réelles ou de test, et non du code | `data/` |
| `apps/desktop/facturier.db` | 1 | Base locale | `*.db` |
| `release/**` | 6 | Paquets construits (artefacts) | `release/` |
| Résultats bruts d'audit `docs/audits/integrity/data/`, `docs/audits/performance/data/` | Plusieurs fichiers JSON | Sorties d'exécution, régénérables. Les rapports y renvoient par des liens qui resteront morts dans le dépôt | `data/`, effet de bord de la règle générique |
| `%APPDATA%\Facturier\**` (base installée, `secrets.json`, journaux, sauvegardes) | 5 136 | Données réelles de l'utilisateur | Hors dépôt |

**Attention à la règle `data/`.** Elle ignore **tout dossier nommé `data`**, à n'importe quel niveau. Si un futur dossier de code s'appelait `data/`, il serait ignoré sans avertissement. Ce n'est pas le cas aujourd'hui. À garder en tête lors des revues ; aucune modification de `.gitignore` dans cette mission.

## 3. Fichiers générés : aucun dans l'inventaire, sauf un

| Élément | Présent dans l'inventaire ? | Rôle réel | Recommandation |
|---|---|---|---|
| `node_modules`, `.next`, `dist`, `build`, `out` | Non (ignorés) | Artefacts | Exclure (déjà fait) |
| `apps/desktop/AGENTS.md` | **Oui** (non suivi) | Bloc d'instructions écrit et **recréé** par `next dev`. Next recommande de le commiter pour garder un arbre propre | Décision D-09 : le commiter (recommandé) ou l'accepter comme fichier non suivi récurrent |
| `apps/desktop/lib/constants/company-logo.ts` (530 Ko) | Oui | **N'est pas un artefact à exclure** : c'est un logo en base64 produit par `scripts/generate-logo-constant.js`, mais **importé par le code** (`A4Header.tsx`, `electron-print.ts`). Indispensable à la construction | Intégrer (V01). Taille notable |
| `tests/audit-08/**`, `tests/performance/audit-05/**` | Oui | Harnais et bancs **sources**, et non des sorties de test | Décision D-11 |

## 4. Données personnelles et données d'entreprises réelles dans des fichiers candidats

| Fichier | Contenu (type seulement) | Origine | Risque si versionné | Décision |
|---|---|---|---|---|
| `apps/desktop/components/dashboard/admin.tsx` (l. 75) | **Adresse e-mail personnelle et nom complet du développeur**, codés en dur dans une règle d'affichage | Préexistant (absent de HEAD) | Donnée personnelle dans le code ; logique propre à une personne | D-04 |
| `docs/decisions/0072-…md` (l. 36, 51) | Adresse e-mail `gmail.com` d'une tierce personne | Préexistant | Donnée personnelle d'un tiers dans un document | D-04 |
| `apps/desktop/scripts/seed-history-4years.ts` (112 Ko) | 24 adresses e-mail (dont 2 `gmail.com` et des domaines d'entreprises gabonaises existantes), 23 numéros au format gabonais, 1 IBAN | Préexistant | Données d'apparence réelle, non vérifiables statiquement. Si elles sont réelles, il s'agit de données personnelles ou confidentielles | D-05 |
| `apps/desktop/scripts/demo-seed/global-maintenance.seed.ts`, `assets/logo-global-maintenance.png` (195 Ko), `README.md` | Nom et logo d'une entreprise réelle (l'entreprise d'accueil du stage) ; 7 numéros de téléphone | Claude (M08) | Usage d'une marque réelle ; numéros de téléphone d'apparence réelle (DET-07) | D-04 |
| Tests unitaires (`tests/unit/*.test.ts`, `tests/audit-08/**`) | Domaines `.test`, `.local`, `example.com` ; numéros `+241` fictifs ; mots de passe de test de quelques caractères | Mixte | Faible : données de test manifestement fictives | Intégrer |
| `apps/desktop/.env.example` | 15 clés dont `SESSION_SECRET`, `SMTP_PASS`, `GEMINI_API_KEY` : **valeurs factices** (espaces réservés ou valeurs tronquées par « … ») | Préexistant | Faible. La clé `NEXT_PUBLIC_POWERSYNC_URL` est obsolète (SYN-01) | Intégrer |
| `apps/desktop/package.json` (l. 5) | Champ `author` contenant une adresse e-mail | **Déjà dans HEAD** | Aucun nouveau risque | — |

**Rappel de l'audit 360.** `apps/web-hub/.env.example`, **déjà suivi dans HEAD**, contient un `SESSION_SECRET` non générique (SEC-20). Ce n'est pas un nouveau fichier, mais la question D-15 reste ouverte.

## 5. Changements potentiellement dangereux à intégrer

| # | Changement | Pourquoi c'est dangereux | Atténuation proposée |
|---|---|---|---|
| R1 | **Migration 0010 modifiée après publication** (V01) | Les bases déjà en version 10 ne reçoivent pas les 2 index : le schéma diverge selon l'historique d'installation | D-06 : conserver telle quelle, puis créer plus tard une migration 0015 idempotente (`CREATE INDEX IF NOT EXISTS`) |
| R2 | **Migrations 0012 à 0014** (V07), dont 0014 qui **réécrit des statuts** de documents | Irréversible sur une base réelle ; le code antérieur au lot 2 attend d'autres valeurs | Ne jamais construire ni livrer un commit intermédiaire entre V07 et V12. La base installée est vraisemblablement déjà en version 14 (NON VÉRIFIÉ) |
| R3 | **Copilot** (V02) avec le défaut F6 et l'envoi de données métier à un tiers | Versionner du code vulnérable ; risque de construction et de livraison avant correction | D-03 : versionner sur une branche non publiée et corriger F6 (R-03) avant toute construction destinée à un utilisateur |
| R4 | **Suite de sécurité volontairement rouge** (V15) dans `tests/unit/**` | `npm test` échoue, et la CI de publication aussi (DEV-01) | D-08 |
| R5 | **`tenant_isolation_rls.test.sql` local** contre la version F3 | Bloque ou fait échouer la fusion de F3 | D-07 |
| R6 | **Scripts qui écrivent en base** (`clean-db-anomalies.js`, `deduplicate-database.js`, V06) | Exécutés par erreur sur la base réelle, ils modifient des données | D-05 : n'intégrer qu'avec un avertissement en tête de fichier (évolution future) ou garder hors du dépôt |
| R7 | **Processus Electron et paquet** (V09 : `main.js`, `main/server.js`, `next.config.mjs`, `package.json` → `build.files`) | Une erreur empêche l'application de démarrer une fois installée. La configuration electron-builder reste en double (DEV-02) | Construire un installeur depuis le **code commité**, dans une copie isolée, avant toute livraison |
| R8 | **Mélange d'origines dans les 57 fichiers mixtes** | Un commit unique attribuerait à Claude du travail qui ne vient pas de lui, ou l'inverse | Plan en deux séries (S puis C), voir [08](08-PROPOSED-COMMIT-PLAN.md) |
| R9 | **Fins de ligne** : `core.autocrlf=true`, sans `.gitattributes` ; certains fichiers ont des fins de ligne LF, d'autres CRLF (les remplacements PowerShell de Claude ont conservé la convention de chaque fichier) | Avertissements « LF will be replaced by CRLF ». Git normalise le contenu en LF dans les objets ; aucune perte, mais du bruit de diff possible | Pour la série S, utiliser `git hash-object -w --path=<chemin>` afin d'appliquer la même normalisation qu'un `git add` |
| R10 | **Commit global** (`git add .` ou `-A`) | Mélange des origines ; risque d'embarquer un fichier non voulu | **Interdit** dans le plan : uniquement des listes explicites |

## 6. Ce qui n'est pas exclu, malgré les apparences

- `tests/audit-08/tools/*.seed.ts` et `tests/performance/audit-05/seed.ts` : ce sont des **scripts de génération de jeux de test**, et non des données.
- `docs/audits/integrity/experiments/*` : il s'agit de **code d'expérience** de la mission 06, qui travaille sur des **bases temporaires** créées pour l'occasion. Il est cité par l'ADR-0089 ; ce ne sont pas des résultats.
- `apps/desktop/scripts/diagnose-invoices-without-lines.ts` : un outil de diagnostic qui ouvre la base en **lecture seule** (`readonly: true, fileMustExist: true`, l. 47).
