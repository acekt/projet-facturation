# Mission 08 — Audit des workflows

> Ce rapport est rempli lot par lot. Les identifiants (I, W, F, R) renvoient à [`00-inventory.md`](00-inventory.md). Les anomalies portent un identifiant `M08-NNN`, stable d'un rapport à l'autre.

---

## 0. Lot 0 : environnement de preuve

**Date** : 18 novembre 2026, de 21 h 57 à 22 h 53 (heure locale). **Autorisation** : « vas-y », donnée sur les quatre points demandés à la fin de la phase 0. **Base** : `main` à `cabf247`, avec l'arbre de travail non commité.

La décision D3 (le Supabase de dev est-il la production ?) n'a pas été tranchée. **Aucun appel n'a donc été fait vers un cloud réel** : le harnais coupe le réseau, et l'application lancée pointe vers une adresse locale injoignable.

### 0.1 Résultat d'ensemble

| Étape | Résultat | Niveau |
|---|---|---|
| Suite unitaire de référence | 531 tests : 502 réussis, 29 échecs connus. Résultat **identique test par test** à celui de la mission 06B | VALIDÉ, avec une réserve sur l'environnement (§0.2) |
| Harnais d'audit (Server Actions sur base temporaire) | 8 contrôles sur 8 réussis | VALIDÉ |
| Contrôle des types (`npm run typecheck`) | 0 erreur, fichiers d'audit compris | VALIDÉ |
| Lancement réel de l'application sur base temporaire | Le serveur démarre et migre la base, mais **toutes les pages répondent 500** | **ÉCHOUÉ : anomalie M08-001**, puis **corrigée** avec votre autorisation : après correction, la sonde répond 200 et l'assistant d'installation s'affiche (§0.11) |
| Absence d'effet sur le dépôt et sur la base réelle | Index, fichiers suivis, base réelle et sauvegardes inchangés. **Un fichier non suivi a été créé par `next dev`** (§0.6) | VALIDÉ, avec un effet de bord signalé |

### 0.2 Suite unitaire de référence

**Commande** : `npx vitest run`, depuis PowerShell, dans `apps/desktop`, avec un rapport JSON dans le dossier temporaire de la session.

**Première exécution** (2 499 s, soit environ 42 min) :

- seuls 48 fichiers sur 80 se sont exécutés, avec 291 tests, tous réussis ;
- **les 32 autres fichiers n'ont jamais démarré**. Vitest signale « Failed to start forks worker… Timeout waiting for worker to respond » ;
- **cause** : saturation de la mémoire. La machine a 7,7 Go de mémoire physique ; il restait **126 Mo libres** après l'exécution, avec 2,4 Go compressés. D'autres applications étaient ouvertes. Je n'y ai pas touché.

**Seconde exécution**, limitée aux 32 fichiers manquants (326 s) : 240 tests, 211 réussis, 29 échoués.

**Fusion des deux exécutions** : 80 fichiers, 531 tests, 502 réussis, 29 échoués. La comparaison test par test avec le résultat de la mission 06B (`unit-after.json`, dans le dossier temporaire de la session précédente) donne **0 test disparu, 0 changement de statut et 0 ajout**.

Les 29 échecs sont ceux déjà connus :

| Fichier | Échecs | Nature |
|---|---|---|
| `tests/unit/security/tenant-isolation-hardening.test.ts` | 26 | Rouges volontaires, failles F1, F2, F4, F5 et F6 |
| `tests/unit/continuous-audit-ui-rbac-security.test.ts` | 1 | Déjà connu |
| `tests/unit/generic-placeholders.test.ts` | 1 | Déjà connu |
| `tests/unit/settings-validation.test.ts` | 1 | Déjà connu |

**Réserve** : sur cette machine, une exécution complète en une seule fois n'est pas fiable tant que la mémoire libre reste aussi basse. Ce n'est pas un défaut du produit, mais cela conditionne les phases suivantes, notamment la phase 4 (performances), dont les mesures seraient faussées.

### 0.3 Harnais d'audit

Le harnais est dans `apps/desktop/tests/audit-08/`. Il est exclu de `npm test`, qui se limite à `tests/unit/**`.

| Fichier | Rôle |
|---|---|
| `vitest.audit-08.config.ts` | Configuration dédiée : environnement Node, un processus par fichier, secrets factices, Supabase vers `127.0.0.1:9`, clés IA et SMTP vides |
| `harness/setup.ts` | Base temporaire neuve pour chaque fichier, avec marqueur `.cree-par-mission-08` ; refus de tout chemin dans `apps/desktop/data` ; session signée par le vrai code ; `fetch` coupé et consigné ; relevé de l'état de la base réelle sans l'ouvrir |
| `harness/fixtures.ts` | Jeu synthétique : organisations A et B, un `admin` et un `user` chacune, un client et une écriture IN par organisation ; `actAs()` pour changer de session ; `recordEvidence()` pour consigner les preuves |
| `lot-0/00-harness-smoke.audit.test.ts` | 8 contrôles du harnais |
| `playwright.audit-08.config.ts` | Configuration Playwright sans serveur intégré ; toutes les sorties dans `AUDIT08_DIR` |
| `lot-0/01-app-launch-smoke.audit.spec.ts` | Contrôle du lancement réel (2 tests) |
| `tools/launch-app.mjs` | Lance `next dev` sur une base temporaire, avec un environnement neutralisé ; s'arrête par un fichier `STOP` |
| `tools/net-guard.cjs` | Garde-fou préchargé dans le serveur : refuse et consigne toute connexion vers une autre machine |

**Contrôles du harnais** (`AUDIT08_DIR` = dossier temporaire de la session, preuves dans `evidence/lot-0.jsonl`) :

| ID | Contrôle | Observé |
|---|---|---|
| H0.1 | Base temporaire, migrée par le vrai code | Chemin dans le dossier d'audit ; `user_version` = 12, la dernière migration ; mode WAL ; table `sync_conflicts` présente |
| H0.2 | Jeu de données | 4 utilisateurs, 2 clients, 1 ligne de paramètres, 2 écritures |
| H0.3 | Session signée reconnue | `getSession` renvoie l'utilisateur, son rôle et son organisation |
| H0.4 | Contrôle positif d'isolation | `getClients` renvoie uniquement le client de A pour l'admin A, et uniquement celui de B pour l'admin B |
| H0.5 | Refus sans session | `{ success: false, error: 'Unauthorized' }` |
| H0.6 | Écriture | `createClient` par le `user` A écrit le client dans l'organisation A, avec son auteur, et une ligne dans le journal d'audit |
| H0.7 | Réseau coupé | Une requête de sonde est refusée et consignée. Le code applicatif n'a tenté **aucun** appel réseau |
| H0.8 | Base réelle intacte | Taille et date de `database.sqlite`, empreinte de la liste des 137 sauvegardes : identiques avant et après |

**Limites connues du harnais** :

- Sous Vitest, `lib/db.ts` ne parvient pas à charger `./api/logo-storage` ni `./db/migrateLegacy` : ce sont des `require` relatifs que seul webpack résout. Les erreurs sont interceptées et journalisées. Sur une base neuve, ces deux étapes sont sans objet ; elles ne sont donc pas couvertes par le harnais.
- La session est simulée : le cookie est réellement signé, mais `next/headers` est remplacé. Le `proxy.ts` et le cycle requête-réponse de Next ne sont pas exercés par le harnais.
- Le cloud n'est pas simulé : le réseau est coupé, ce qui équivaut à un poste hors ligne. Pour la synchronisation, les lots suivants utiliseront `tests/helpers/fake-supabase.ts`.

**Relance** :

```powershell
cd C:\Users\LENOVO\Downloads\fintech-invoicing-app\apps\desktop
$env:AUDIT08_DIR = "<dossier temporaire hors du dépôt>"
npx vitest run --config tests/audit-08/vitest.audit-08.config.ts
```

### 0.4 Contrôle des types

- **Premier passage** : 1 erreur, dans mon propre fichier (`playwright.audit-08.config.ts`, `viewport` écrasé par un préréglage). Je l'ai corrigée.
- **Second passage** : **0 erreur** en 13 s.

Le projet ne contient aucune autre erreur de type.

### 0.5 Lancement réel de l'application

**Conditions** :

- `next dev --webpack`, port 3108 ;
- base neuve dans le dossier d'audit (`TEST_DB_PATH`) ;
- secrets factices, Supabase vers `127.0.0.1:9`, clés IA et SMTP vides.

Les valeurs vides passent par le lanceur Node, et non par PowerShell, car **PowerShell supprime une variable qu'on met à vide** ; la valeur de `.env.local` reprendrait alors le dessus.

Ce choix s'appuie sur deux sources :

- la documentation Next 16.4, `02-guides/environment-variables.md`, § « Load Order » : `process.env` est prioritaire sur `.env.local` ;
- le code de `@next/env` 16.4.3 : une valeur de fichier ne s'applique que si la variable vaut `undefined`.

**Observé** :

| Point | Résultat | Niveau |
|---|---|---|
| Démarrage | « Ready in 11.2s ». Next indique « Environments: .env.local » ; les valeurs neutralisées restent prioritaires | TESTÉ |
| Garde-fou réseau | Installé dans les 4 processus Node. 2 tentatives bloquées, vers `registry.npmjs.org:443` : c'est la vérification de version de Next. Aucune autre tentative | TESTÉ |
| Migrations sur base neuve | 0 → 12 appliquées. Chaque migration est précédée de sa sauvegarde `VACUUM INTO` (`*.pre-mig-v1` à `v12`) | TESTÉ en conditions réelles, sur base temporaire |
| Sauvegarde quotidienne | « Sauvegarde quotidienne vérifiée » : `backup_daily_…sqlite` créée à côté de la base temporaire, environ 5 s après le démarrage | TESTÉ en conditions réelles, sur base temporaire |
| `/` sans session | 307 vers `/login` | TESTÉ |
| `/api/health` (5 appels) et `/login` (2 appels) | **500**, à chaque fois | **ÉCHOUÉ (M08-001)** |
| Contrôle Playwright | A0.1 échoue (500) ; A0.2 se termine sur `/login`, qui affiche « Build Error » | ÉCHOUÉ (M08-001) |
| Requêtes du navigateur vers l'extérieur | Aucune | TESTÉ |
| Arrêt | Par le fichier `STOP`. Le port est libéré, aucun processus résiduel | TESTÉ |

**Conséquence pour la mission 06** : la sauvegarde pré-migration et la sauvegarde quotidienne, jamais déclenchées jusqu'ici, **fonctionnent sous `next dev`**, sur une base temporaire. L'arrêt propre ne l'est toujours pas : il passe par Electron, qui n'a pas été lancé.

### 0.6 Absence d'effet sur le dépôt et sur la base réelle

L'état a été relevé avant le lancement, puis après l'arrêt, par `git --no-optional-locks`. Cette option évite que `git status` réécrive le cache de l'index.

| Élément | Avant → après |
|---|---|
| Fichiers indexés | 0 → 0 |
| FP2, modifications des fichiers suivis | `161c9e5ff99bc5a2` → identique |
| `tsconfig.json`, `next-env.d.ts`, `package.json` (×2), `next.config.mjs`, `AGENTS.md` et `CLAUDE.md` à la racine | Identiques |
| Base réelle `apps/desktop/data/database.sqlite`, avec son `-wal` | Taille et date identiques |
| `apps/desktop/data/backups` (137 fichiers) | Empreinte de la liste identique |
| FP1 et FP3, hors fichiers de la mission 08 | **Changées, à cause d'un seul nouveau fichier non suivi** : `apps/desktop/AGENTS.md` (679 octets), écrit par `next dev` au démarrage (« Generated AGENTS.md for AI agents ») |

`apps/desktop/AGENTS.md` contient le bloc standard « This is NOT the Next.js you know ». **Chaque `next dev` le recréera** tant que l'option `agentRules: false` n'est pas posée dans `next.config`. La mission interdisant toute suppression, je l'ai laissé en place : la décision vous revient.

**Incident de procédure, déjà signalé en séance** : pendant la phase 0, une commande a lancé `git update-index --really-refresh`. Elle a réécrit le cache de `.git/index`, sans rien indexer : l'arbre de l'index est resté identique à `HEAD`, et FP1 et FP2 sont restés inchangés.

### 0.7 Anomalies

#### M08-001 — Toutes les pages de l'application répondent 500 sous `next dev`

| Champ | Contenu |
|---|---|
| Module | M25 Persistance et M26 Socle (démarrage) ; touche toute l'application |
| Interface | Toutes : I01 à I59 sont servies par le même serveur |
| Workflow | W56 (démarrage), donc tous les workflows qui passent par l'interface |
| Étapes pour reproduire | 1. `node tests/audit-08/tools/launch-app.mjs --dir <dossier temporaire> --port 3108`. 2. Attendre « Ready ». 3. `GET http://localhost:3108/api/health`, puis ouvrir `http://localhost:3108/` |
| Résultat attendu | 200 sur `/api/health` ; écran de connexion ou d'installation |
| Résultat observé | 500 sur chaque requête. Page « Build Error — Module not found: Can't resolve 'fs' » (aussi `path`, `crypto`, `os` et `node:fs`), avec la chaîne d'import `instrumentation.ts` → `lib/backup.ts` → `lib/db.ts` → `lib/api/logo-storage.ts` |
| Preuves | `next-dev.log` et `run2.log` ; `health-500.html`, qui contient le message d'erreur ; capture `playwright/screenshots/A0.2-racine.png` ; `playwright/report.json` — tous dans le dossier d'audit du lot 0 |
| Cause probable | `instrumentation.ts` est compilé **aussi pour l'environnement Edge**, comme pour tout `register`. Le retour anticipé `if (process.env.NEXT_RUNTIME !== 'nodejs') return;`, suivi d'un `import('./lib/backup')` dans un `setTimeout`, n'empêche pas webpack d'embarquer l'import dans le bundle Edge, où les modules Node n'existent pas. La documentation Next 16.4 (`02-guides/instrumentation.md`, § « Importing runtime-specific code ») demande d'importer le code propre à Node **dans** un bloc `if (process.env.NEXT_RUNTIME === 'nodejs') { await import('./instrumentation-node') }` |
| Origine | `instrumentation.ts` a été créé par la mission 06B (ADR-0089). Il n'avait jamais tourné dans un vrai serveur : les tests Vitest ne compilent pas de bundle Edge. C'est donc une **régression non commitée** de l'arbre de travail actuel |
| Impact utilisateur | **Bloquant** : l'application de développement est inutilisable. Le build de production (`next build --webpack`), donc le poste packagé, est **probablement** touché aussi : À CONFIRMER, le build n'a pas été lancé |
| Gravité | **Critique** |
| Priorité | **P0** : à corriger avant toute validation fonctionnelle, et avant tout commit des corrections de la mission 06 |
| Fichiers concernés | `apps/desktop/instrumentation.ts` ; à revoir avec lui, `docs/decisions/0089-…` et `docs/audits/integrity/06-corrections.md` |
| Correction | **Faite le 18/11, sur votre autorisation (« vas-y corrige le »), hors du cadre de l'audit.** Détail au §0.11 |
| Statut | **CORRIGÉE** et TESTÉE sous `next dev`. `next build` : À CONFIRMER |

### 0.8 Autres observations du lot 0

| ID | Observation | Niveau | Suite |
|---|---|---|---|
| O-01 | Sur une base neuve, `/` redirige vers `/login`, et non directement vers `/setup`. **Levée après correction** : `/login` renvoie ensuite vers `/setup` (test A0.2 réussi) | TESTÉ | — |
| O-02 | La configuration Playwright officielle (`playwright.config.ts`) **réécrit des fichiers suivis** (`tests/e2e/.auth/*.json`, `tests/artifacts/report/`). Elle construit aussi un serveur standalone, et elle n'a jamais été exécutée. La configuration d'audit évite ces deux effets | ANALYSÉ | Phase 5, et à signaler pour tout passage en CI |
| O-03 | Au démarrage, `next dev` contacte `registry.npmjs.org` pour vérifier sa version. Sans conséquence hors ligne | TESTÉ | — |
| O-04 | `next dev` génère `apps/desktop/AGENTS.md` à chaque démarrage (§0.6) | TESTÉ | Votre décision |
| O-05 | Mémoire de la machine : 7,7 Go, avec 0,1 à 0,9 Go libres pendant la session. Une suite complète ne démarre pas tous ses processus ; une requête système simple a dépassé 2 min | TESTÉ | À traiter avant la phase 4 |
| O-06 | Playwright installé : **1.63.0**, alors que `PROJECT_BRIEF.md` §3 indique 1.61. Navigateurs Chromium déjà présents : aucune installation n'a été nécessaire | TESTÉ | Mise à jour du brief à la prochaine passation |
| O-07 | Sur la capture de l'assistant d'installation, prise une fois le réseau inactif, la zone sous les onglets de l'étape « Identité » apparaît vide, alors que l'indicateur affiche « 50 % complété ». Ce peut être une animation pas encore terminée au moment de la capture | À CONFIRMER | Lot 1E (W01) |

### 0.9 Conséquences pour la phase 1

Mise à jour après la correction de M08-001.

1. **Les deux voies de preuve sont disponibles** :
   - le harnais, qui appelle les vraies Server Actions sur une base temporaire ;
   - l'interface réelle, avec `next dev` sur une base temporaire et Playwright, par le lanceur et la configuration d'audit.
2. **Electron n'a pas encore été lancé.** L'arrêt propre et les canaux IPC restent NON TESTÉS.
3. **La mémoire de la machine (O-05)** rend les exécutions longues : 62 s pour deux tests Playwright. Elle limite le nombre de parcours d'interface par session.

### 0.10 Passation du lot 0

- **Fichiers créés dans le dépôt** : `apps/desktop/tests/audit-08/` (8 fichiers, §0.3) et ce rapport.
- **Effet de bord** : `apps/desktop/AGENTS.md`, créé par `next dev`.
- **Aucun fichier applicatif modifié.**
- **Dossier d'audit hors dépôt**, volatil : `…\scratchpad\m08\lot0\`, dans le dossier temporaire de la session Claude Code. Il contient :
  - `unit-baseline.*`, `unit-rerun32.*`, `unit-combined.json` (suite de référence) ;
  - `typecheck*.log` ;
  - `harness\` (bases et preuves du harnais) ;
  - `app\` (base, sauvegardes, journaux, garde-fou, captures et rapport Playwright) ;
  - `state-before-app.txt` et `state-after-app.txt`.
- **À copier ailleurs** pour conserver ces preuves au-delà de la session.

### 0.11 Correction de M08-001

**Autorisation** : « vas-y corrige le », le 18/11. C'est une correction ciblée, **hors du cadre de l'audit**. Aucun autre fichier applicatif n'a été touché.

| Fichier | Action |
|---|---|
| `apps/desktop/instrumentation.ts` | Réécrit : `register` n'importe `./instrumentation-node` que dans le bloc `if (process.env.NEXT_RUNTIME === 'nodejs')`, forme recommandée par la documentation Next 16.4 (`02-guides/instrumentation.md`). Les gardes build et Vitest sont conservées. Le fichier, non suivi, était celui de la mission 06B (empreinte `0a74a7b83681d811` avant correction) |
| `apps/desktop/instrumentation-node.ts` | Créé : `registerNode()` contient, **sans changement de comportement**, l'arrêt propre (`facturier:shutdown` → point de contrôle WAL → fermeture → `exit(0)`) et la sauvegarde quotidienne à 5 s (`unref`) |
| `apps/desktop/tests/unit/integrity/instrumentation-runtime.test.ts` | Créé : 6 tests (aiguillage Edge, Node.js, build et Vitest ; forme du fichier ; sauvegarde quotidienne ; arrêt propre). Le code déplacé n'avait jusqu'ici aucun test |
| `docs/decisions/0089-integrite-synchronisation-et-sauvegardes.md` | Amendement 1, avec les fichiers liés, la source et la vérification |

**Vérifications** :

| Contrôle | Résultat | Niveau |
|---|---|---|
| Tests ciblés : `tests/unit/integrity`, `cloud-sync`, `backup` | **33 sur 33**, soit les 27 existants et les 6 nouveaux | TESTÉ |
| Le test de forme rejette-t-il l'ancienne version ? | Oui : appliqué à une reconstitution de l'ancien fichier, il répond « NON CONFORME » (retour anticipé `!==`, import de `./lib/backup`). **Réserve** : la reconstitution n'est pas identique à l'octet près (empreinte `c446…` au lieu de `0a74…`). Seule la logique, lue avant correction, est reproduite | TESTÉ, avec réserve |
| `npm run typecheck` | 0 erreur | TESTÉ |
| `npm run quality:decisions` | 88 fiches valides | TESTÉ |
| `next dev --webpack` sur base neuve, environnement neutralisé, garde-fou réseau (dossier `…\scratchpad\m08\fix-m08-001\app\`) | Prêt en 2,7 s ; **0 « Module not found »** ; migrations 0 → 12 ; sauvegarde quotidienne vérifiée, désormais depuis `instrumentation-node.ts` ; `/api/health` **200** (`{"status":"ok"}`) ; seules sorties bloquées : 2 vers `registry.npmjs.org` | TESTÉ |
| Playwright (configuration d'audit) | **2 sur 2** : la sonde répond 200 ; la racine mène à `/setup` ; 0 erreur dans la console ; 0 requête externe | TESTÉ |
| Arrêt du serveur | Par le fichier `STOP` ; port libéré, aucun processus résiduel | TESTÉ |
| Absence d'effet sur le dépôt et la base réelle | Index 0 ; FP2 identique ; `tsconfig.json`, `next-env.d.ts`, `package.json` et `next.config.mjs` identiques ; base réelle et 137 sauvegardes identiques. FP1 ne change que par les deux nouveaux fichiers de la correction : recalculée sans eux, elle redonne la valeur de fin de lot 0, `154027dc70ecf5ff` | TESTÉ |

**Non vérifié** :

- **`next build --webpack`** : non lancé. `.next` contient votre build de production du 13/11 (BUILD_ID `eXqNAmKA4Zd7_2gBj6lY3`), qu'il aurait écrasé, avec en plus des valeurs factices compilées dedans. Le dossier de sortie ne se change que par `next.config` (fichier applicatif). Enfin, sans `TEST_DB_PATH`, la collecte des données de pages ouvrirait la vraie base de dev. **À CONFIRMER**, avec votre accord, sur le modèle de `build:electron`.
- **Suite unitaire complète** : non relancée, environ 45 min sur cette machine. Le changement ne touche qu'`instrumentation.ts`, qu'aucun autre test n'importe. Les 6 nouveaux tests portent le total attendu à 537, avec les mêmes 29 échecs connus.
- **Arrêt propre dans Electron** : non testé, car Electron n'a pas été lancé.

### 0.12 Décisions après revue du lot 0 (19/11)

- **M08-001** : correction acceptée, **corrigée et validée sous `next dev`**. Elle reste ouverte pour le build de production et Electron, et pour l'arrêt propre dans Electron. La correction n'est plus touchée.
- **`apps/desktop/AGENTS.md`** : conservé en l'état.
- **Mémoire** : les exécutions lourdes sont fractionnées. Avant la phase 4, je signalerai les conditions de mémoire et j'attendrai un environnement stable.
- **D3** : toujours ouverte. Aucun appel vers un Supabase réel ; seul le cloud simulé est utilisé.
- **Preuves du lot 0** : archivées le 19/11 à 08 h 12 dans `C:\Users\LENOVO\Downloads\facturier-backups\2026-11-19-mission-08-preuves\` (106 fichiers, 17 Mo, manifeste `MANIFEST.sha256`, marqueur `.cree-par-mission-08`). Données exclusivement synthétiques.

---

## 1. Vérification du build de production : inspection en lecture seule

Rien n'a été exécuté. Vous avez refusé l'écrasement du `.next` actuel (build du 13/11, BUILD_ID `eXqNAmKA4Zd7_2gBj6lY3`).

### 1.1 Effets précis de `npm run build:electron` lancé normalement

La commande s'exécute dans `apps/desktop`. Elle enchaîne 8 étapes par `&&`.

| # | Étape | Effet | Source |
|---|---|---|---|
| 1 | `cross-env NEXT_TELEMETRY_DISABLED=1 NEXT_BUILD=1 npm run rebuild:node` | `npm rebuild better-sqlite3` reconstruit le binaire natif dans le `node_modules` **racine**. Il peut télécharger un binaire précompilé (réseau) ou compiler localement. **`cross-env` ne s'applique qu'à cette commande** : `NEXT_BUILD` et `NEXT_TELEMETRY_DISABLED` ne sont **pas** transmis aux étapes suivantes | `package.json` |
| 2 | `next build --webpack` | Réécrit `.next` (écrase le build du 13/11) et produit `.next/standalone` (`output: 'standalone'`). Lit `.env.production.local`, `.env.local`, `.env.production` et `.env`, et compile **les vraies valeurs `NEXT_PUBLIC_*`** (URL et clé anonyme Supabase) dans le code client. Vérifie les types (`tsconfig.json` inclut `tests/**`). Peut réécrire `next-env.d.ts`, fichier suivi : À CONFIRMER | `next.config.mjs` ; documentation `environment-variables.md` |
| 2 bis | Pendant l'étape 2 | **Risque R17** : `app/page.tsx` importe `@/lib/db` au niveau du module, et `lib/db.ts` ouvre **et migre** la base dès l'import. La garde `NEXT_BUILD` (`lib/db.ts:203`) ne change qu'un message de journal, et n'est de toute façon pas transmise (étape 1). Sans `TEST_DB_PATH`, la base ouverte serait `apps/desktop/data/database.sqlite`, **la base réelle de dev**. ANALYSÉ, non exécuté : il reste à confirmer que la collecte des données de pages évalue bien ce module | `app/page.tsx:5`, `lib/db.ts` |
| 3 | `npm run rebuild:electron` | **Supprime** `node_modules/better-sqlite3/build`, puis `electron-builder install-app-deps` reconstruit le binaire **pour Electron** (téléchargement probable des en-têtes Electron). Ensuite, **Vitest, le harnais et `next dev` ne peuvent plus charger SQLite** sous Node tant que `rebuild:node` n'a pas été relancé | `package.json` |
| 4 | `sync-sqlite` | Copie le binaire Electron dans `.next/standalone/node_modules/better-sqlite3/…` | `package.json` |
| 5 | `patch-standalone` | Réécrit `.next/standalone/server.js`, en remplaçant `process.chdir(__dirname)` | `package.json` |
| 6 | `prepare-standalone` | Copie `public/` et les artefacts de `.next` dans `.next/standalone` | `scripts/prepare-standalone.js` |
| 7 | `node scripts/generate-icons.js` | Réécrit `build/icon.ico`, **fichier suivi par Git** | `scripts/generate-icons.js:59` |

**Conclusion** : la commande, lancée telle quelle, viole les six conditions que vous avez posées. Elle écrit dans `.next`, dans `node_modules`, dans un fichier suivi, et probablement dans la base réelle ; elle compile des valeurs réelles et peut accéder au réseau. **Elle ne doit pas être lancée en l'état dans l'arbre de travail.**

### 1.2 Méthode isolée proposée (non exécutée, à valider)

Elle se fait en deux étapes, car elles n'exigent pas le même isolement.

**Étape A — compilation de production d'`instrumentation.ts`, cœur du point ouvert de M08-001**

1. Copier l'état exact de l'arbre de travail, fichiers modifiés et non suivis compris, vers un dossier hors du dépôt, par exemple `C:\Users\LENOVO\Downloads\facturier-build-isole-<date>\`. On prend la liste `git ls-files` plus les fichiers non suivis et non ignorés, sans `.git`, `node_modules`, `.next` ni `data`. On vérifie ensuite que les empreintes SHA-256 des fichiers copiés sont identiques à celles de l'arbre.
2. Faire pointer `node_modules` vers celui du dépôt par une jonction, en lecture. `next build` n'écrit pas dans `node_modules`, et on **n'exécute pas** les étapes 1 et 3 à 7.
3. Lancer `next build --webpack` dans la copie avec :
   - `TEST_DB_PATH` vers une base neuve dans la copie ;
   - `NEXT_BUILD=1` ;
   - les secrets factices et `NEXT_PUBLIC_*` neutralisés du lanceur d'audit ;
   - le garde-fou réseau `tests/audit-08/tools/net-guard.cjs`.

   La copie ne contient pas de `.env.local` : on ne copie pas les fichiers ignorés.
4. Démarrer le `server.js` standalone produit, sur un autre port et une base neuve. Vérifier `/api/health`, le journal (« Module not found » absent, sauvegarde quotidienne) et l'assistant d'installation par Playwright.
5. Contrôler ensuite : BUILD_ID du `.next` réel inchangé, empreintes Git FP1, FP2 et FP3 inchangées, base réelle et sauvegardes inchangées.

**Garanties et limites** : les cinq conditions sont tenues pour ce qui concerne le **build Next**. Seule réserve : le `node_modules` est partagé en lecture. Si vous exigez une isolation totale, il faut copier `node_modules`, ce qui coûte du temps et de l'espace disque.

**Étape B — packaging Electron et arrêt propre dans Electron**

Elle exige le binaire SQLite compilé pour Electron, donc **un `node_modules` distinct**, et probablement le réseau pour les en-têtes Electron, sauf s'ils sont déjà en cache.

Méthode proposée :
- copie complète de `node_modules` dans le dossier isolé ;
- `electron-builder install-app-deps` dans la copie, si le cache local suffit, réseau bloqué ;
- lancement d'Electron avec `ELECTRON_USERDATA_PATH` vers un dossier temporaire ;
- vérification de « Serveur Next.js arrêté proprement » dans `main.log`.

**À valider séparément**, car le réseau peut être indispensable. À défaut, il faut vous demander un essai manuel guidé sur votre poste.

---

## 2. Lot 1A — Référentiels : clients, services, listes personnalisables, stock

**Date** : 19 novembre 2026, de 08 h 12 à 08 h 35. **Base** : `main` à `cabf247` avec l'arbre de travail non commité, plus la correction de M08-001.

**Attendus** tirés des règles documentées :
- AGENTS.md : isolation par `tenant_id`, suppression logique ;
- ADR-0029 : clients créés et modifiés par `admin` et `user`, supprimés par `admin` seul, suppression bloquée par des factures impayées ; prix entier en XAF ;
- PROJECT_BRIEF §6 : `superadmin` refusé sur le desktop ;
- journal d'audit des opérations métier : ADR-0031 à 0033, 0063.

Là où aucune règle n'est écrite, le scénario est marqué « constat » et ne conclut pas.

### 2.1 Résultat d'ensemble

| Étape demandée | Fichier | Résultat |
|---|---|---|
| 1. Scénarios du harnais sur base temporaire | `lot-1a/10`, `20`, `30` et `40-*.audit.test.ts` | **43 scénarios : 34 conformes, 9 en échec**, soit 9 anomalies (§2.3) |
| 2. Règles métier et isolation entre organisations | Mêmes fichiers (C-09, S-08, O-03, K-07) | **Isolation conforme partout** : lecture, modification, suppression, historique et alertes. Aucune fuite de l'organisation B vers A |
| 3. Parcours Playwright ciblés | `lot-1a/60-ui-referentiels.audit.spec.ts` (U-01 à U-04) | D'abord bloqués par votre `next dev`, que je n'ai pas arrêté. **Exécutés à 08 h 31, sur votre demande, une fois votre serveur arrêté : 3 conformes, 1 en échec, soit l'anomalie M08-011** (§2.10). Deux passages préalables ont été invalidés à cause de défauts de **mes** tests, détectés et corrigés |
| 4. Scénarios limites et erreurs | Inclus dans 1 et 2 | Champs manquants, données invalides, doublons, double soumission, sessions anonymes, expirées et `superadmin`, objets d'une autre organisation ou supprimés, types inconnus, sorties simultanées |
| 5. Premières observations de performance | `lot-1a/50-perf-observations.audit.test.ts` | 4 mesures réalisées (§2.5). Ce ne sont pas les mesures finales |

### 2.2 Détail des scénarios

Légende : **C** = conforme (TESTÉ, conforme à l'attendu) ; **É** = ÉCHOUÉ (anomalie) ; **Ct** = constat sans règle écrite.

| ID | Scénario | Résultat |
|---|---|---|
| C-01 | Création par un admin : bonne organisation, auteur, NIF et RCCM, trace d'audit | C |
| C-02 | Création par un user (ADR-0029) | C |
| C-03 | Nom vide, téléphone vide ou invalide, e-mail invalide, nom de 256 caractères : refus, aucune écriture | C |
| C-04 | Doublons de nom (casse, espaces) et d'e-mail dans la même organisation : refus | C |
| C-05 | Même nom et même e-mail dans l'autre organisation : autorisés | C |
| C-06 | Double soumission simultanée : un seul client | C |
| C-07 | Modification par un user | C |
| C-08 | Renommer un client avec le nom d'un autre client de la même organisation | **É → M08-008** |
| C-09 | Client de l'organisation B : lecture, modification et suppression impossibles depuis A ; aucune fuite dans la liste | C |
| C-10 | Suppression par un user : refus | C |
| C-11 | Suppression bloquée par une facture `UNPAID` ou `PARTIALLY_PAID`, permise si la facture est `paid` | C |
| C-12 | Suppression logique : ligne conservée, `inactive`, absente des listes, tracée ; modification ensuite refusée ; nom de nouveau disponible | C |
| C-13 | Session anonyme, expirée ou `superadmin` : refus | C |
| C-14 | Client désactivé : toujours renvoyé par `getClients`, avec le statut `inactive` | Ct (effet sur la facturation à voir au lot 1B) |
| C-15 | Nom contenant du HTML (`<img onerror>`) stocké tel quel | Ct (rendu dans l'interface, le PDF, l'impression et l'e-mail à vérifier aux lots 1D et 5) |
| C-16 | Modification partielle (nom seul) : les autres champs sont-ils conservés ? | **É → M08-007** |
| S-01 | Création d'un service par un admin : organisation, auteur, prix entier, trace d'audit | C |
| S-02 | Un user ne peut ni créer, ni modifier, ni supprimer un service (côté serveur) | C (la parité avec l'interface est dans U-03, non exécuté) |
| S-03 | Prix décimal et prix négatif refusés ; prix nul accepté | C |
| S-04 | Doublon dans l'organisation refusé ; même nom ailleurs autorisé | C |
| S-05 | Stock initial et seuil d'alerte négatifs | **É → M08-005** |
| S-06 | Le stock initial apparaît-il dans l'historique des mouvements ? | **É → M08-004** |
| S-07 | Modifier la quantité en stock par la fiche service laisse-t-il une trace de mouvement ? | **É → M08-003** |
| S-08 | Service de l'organisation B : inaccessible depuis A | C |
| S-09 | Suppression logique ; un service utilisé par une facture impayée peut être supprimé, et la facture reste lisible | C, plus un constat |
| O-01 | Ajout d'une option par un user, visible dans son organisation | C |
| O-02 | Option en double (casse différente) : pas de doublon | C ; constat : la casse de l'option existante est réécrite (« Carton » devient « CARTON ») |
| O-03 | Isolation des options entre organisations | C |
| O-04 | Retrait d'une option : masquée, non supprimée | C |
| O-05 | Session anonyme, valeur vide, valeur trop longue : refus | C |
| O-06 | Groupe arbitraire accepté ; aucune trace d'audit | Ct |
| K-01 | Entrée puis sortie par un admin : stock et historique cohérents (stock avant et après, auteur) | C |
| K-02 | Sortie supérieure au stock, quantité nulle ou négative : refus, rien n'est écrit | C |
| K-03 | Quantité décimale 2,6 : acceptée et **arrondie en silence à 3** (stock 12 → 15) | Ct (à rapprocher de la saisie dans l'interface) |
| K-04 | Un user ne peut faire ni entrée ni sortie manuelle (côté serveur) | C |
| K-05 | Un user saisit seul une « déduction facture » et une « réintégration avoir » | **É → M08-002** |
| K-06 | Type de mouvement inconnu | **É → M08-009** |
| K-07 | Article de l'organisation B : mouvement, historique, catalogue et alertes inaccessibles depuis A | C |
| K-08 | Mouvement sur un article supprimé (accepté) ; sur un article non suivi (refusé) | **É → M08-010** |
| K-09 | Alerte de stock bas | C |
| K-10 | Deux sorties simultanées de 7 sur un stock de 10 : une seule acceptée, stock final 3 | C |
| K-11 | Un mouvement manuel est-il tracé dans le journal d'audit ? | **É → M08-006** |
| K-12 | Session anonyme : refus | C |

### 2.3 Anomalies du lot 1A

Aucune n'a été corrigée. Les gravités et priorités sont proposées ; c'est à vous de les arrêter.

| ID | Gravité | Priorité | Module, interface et workflow | Résultat attendu | Résultat observé (preuve) | Impact utilisateur | Fichiers concernés |
|---|---|---|---|---|---|---|---|
| **M08-002** | **Majeure** | **P1** | M08 Stock, I40 et I41, W32 et W33 | Une « déduction facture » ou une « réintégration avoir » ne vient que d'une facture ou d'un avoir réels | Un `user` enregistre seul, par l'action serveur, une déduction de 2 et une réintégration de 50 avec des références de documents inexistants : **stock 15 → 63** (K-05). Le risque R04 est confirmé | Un opérateur peut falsifier le stock sans document, avec une trace qui ressemble à une opération normale | `app/actions/stock.actions.ts:46`, `lib/repositories/StockRepository.ts` |
| **M08-003** | **Majeure** | **P1** | M07 et M08, I37, W16 et W32 | Toute variation de stock laisse un mouvement dans l'historique | La fiche service modifie `stockQuantity` de 10 à 50 **sans aucun mouvement** (S-07) | L'historique ne permet plus d'expliquer le stock, et la valorisation n'est plus traçable | `app/actions/service.actions.ts:128` |
| **M08-005** | **Majeure** | P2 | M07 et M08, I37, W15 | Stock jamais négatif (invariant appliqué par le dépôt de stock) | Service créé avec un stock de −5 et un seuil de −2 (S-05). `serviceSchema` n'a pas de `min(0)` sur ces champs | Stock négatif à l'affichage, alertes incohérentes, sorties ensuite toujours refusées | `lib/validations.ts:264` à `285` (et `serviceUpdateSchema`) |
| **M08-006** | **Majeure** | P2 | M08 et M20, W32 et W45 | Opération métier tracée dans le journal d'audit | Mouvement manuel accepté : `audit_logs` passe de 7 à 7 lignes (K-11). Risque R12 confirmé pour le stock ; idem pour les listes personnalisables (O-06) | L'administrateur ne voit pas qui a modifié le stock, ni quand | `app/actions/stock.actions.ts`, `lib/repositories/StockRepository.ts` |
| **M08-007** | Majeure (latente) | P2 | M06, W11 | Une modification ne touche que les champs fournis | Modification avec le seul nom : téléphone, e-mail, adresse, NIF et RCCM **effacés** (`null`) (C-16). **Non déclenché par l'interface actuelle**, qui envoie toujours l'objet complet (`clients.tsx:262` et `309`) | Perte de données dès qu'un futur appelant enverra une modification partielle | `app/actions/client.actions.ts` (`updateClient`, `UPDATE clients SET …` sur toutes les colonnes) |
| **M08-004** | Mineure | P3 | M07 et M08, W15 | Le stock initial apparaît dans l'historique | Article créé avec 10 en stock : 0 mouvement (S-06) | Historique incomplet dès la création | `app/actions/service.actions.ts:86` |
| **M08-008** | Mineure | P3 | M06, I33, W11 | Même règle d'unicité du nom qu'à la création | Un client peut prendre le nom d'un autre client de la même organisation par modification (C-08). La création le refuse (C-04) | Homonymes dans la liste et les sélecteurs ; risque d'erreur de facturation | `app/actions/client.actions.ts` (`updateClient` : contrôle sur l'e-mail seulement) |
| **M08-009** | Mineure | P3 | M08, W32 | Type de mouvement inconnu refusé | Type `TYPE_INCONNU` accepté pour un admin, par appel direct : mouvement enregistré, stock inchangé (K-06) | Historique pollué | `lib/repositories/StockRepository.ts` (aucune branche par défaut) |
| **M08-010** | Mineure | P3 | M08, W32 | Aucun mouvement sur un article supprimé | Entrée acceptée sur un article supprimé, stock 10 → 11 (K-08) | Stock fantôme sur des articles supprimés | `lib/repositories/StockRepository.ts:55` (pas de `deletedAt IS NULL`) |
| **M08-011** | Mineure | P2 | M08, I40 et I41, W32 | L'interface ne propose pas une action que le serveur refuse ; les messages sont en français, sans jargon (ADR-0083 et 0084) | Un `user` voit « Sortie » et « Entrée » sur la page Stock. La fenêtre s'ouvre, puis l'envoi est refusé, avec le message brut **« Forbidden »**. La fenêtre reste ouverte et le stock reste à 20 (U-04, capture) | Opérateur dérouté, message incompréhensible. Pas de risque pour les données : le serveur refuse | `components/pages/stock.tsx:343` et `363` (aucune garde de rôle) ; message issu de `app/actions/stock.actions.ts:47` |

**Pour reproduire** :

```powershell
cd C:\Users\LENOVO\Downloads\fintech-invoicing-app\apps\desktop
$env:AUDIT08_DIR = "<dossier hors du dépôt>"
$env:AUDIT08_INCLUDE = "tests/audit-08/lot-1a/**/*.audit.test.ts"
npx vitest run --config tests/audit-08/vitest.audit-08.config.ts
```

Les preuves détaillées sont dans `<AUDIT08_DIR>\evidence\lot-1a-*.jsonl`, une ligne par scénario.

### 2.4 Constats sans anomalie arrêtée

- **Parité des droits entre interface et serveur** :
  - clients : `canEdit` = admin ou user, `canDelete` = admin, conforme (ANALYSÉ) ;
  - services : création réservée à l'admin, **conforme à l'écran** (U-03, TESTÉ) ;
  - **stock : non conforme**. Les boutons « Entrée » et « Sortie » sont proposés à un `user`, que le serveur refuse (U-04, TESTÉ) : anomalie M08-011.
- **C-14** : un client désactivé reste dans `getClients`. Il faut vérifier au lot 1B s'il peut encore être facturé (`InvoiceService.ts:40` lit son statut).
- **C-15** : du HTML dans un nom est stocké tel quel. React échappe l'affichage, mais l'impression et l'e-mail passent par des chaînes HTML (`electron-print.ts`, `ShareService.ts`) : à vérifier aux lots 1D et 5.
- **K-03** : une quantité décimale est arrondie sans avertissement.

### 2.5 Premières observations de performance

**Conditions** : Windows 11 (10.0.26300), i5-13420H (12 cœurs), 7 916 Mo de mémoire dont **764 Mo libres** au départ, Node 24.12.0, SQLite en WAL. Base temporaire, harnais Vitest, actions serveur appelées directement (sans réseau, sans rendu React). Médiane de 5 exécutions.

| Action | Palier M : 2 000 clients, 500 services, 5 000 mouvements | Palier L : 20 000 clients, 2 000 services, 50 000 mouvements |
|---|---|---|
| `getClients` | 4,9 ms ; **0,73 Mo** renvoyés | 50,5 ms ; **7,37 Mo** renvoyés |
| `createClient` (contrôle des doublons compris) | 1,9 ms | 7,4 ms |
| `getServices` | 0,9 ms | 5,0 ms |
| `getStockCatalog` / `getLowStockAlerts` | 0,4 / 0,4 ms | 4,0 / 3,2 ms |
| `getStockMovements`, article à 5 000 puis 50 000 mouvements | 10,8 ms | **161 ms** (max 240 ms) |
| `recordStockMovement` | 1,0 ms | 1,0 ms (max 25,7 ms) |

**Plans d'exécution (P-03)** : les contrôles de doublon de nom et d'e-mail et la liste des clients utilisent l'index `idx_clients_tenant`, puis comparent toutes les lignes de l'organisation (`lower(trim(…))`). La liste et l'historique de stock trient en mémoire (« USE TEMP B-TREE FOR ORDER BY ») : le tri sur `datetime(replace(createdAt,…))` empêche l'usage de l'index.

**Lecture provisoire** :
- le temps serveur reste faible ;
- le point d'attention est le **volume renvoyé sans pagination** : 7,4 Mo pour 20 000 clients, et l'historique complet d'un article. Le coût réel pour l'utilisateur (transfert, hydratation, rendu) n'a pas été mesuré ici ; c'est l'objet de la phase 4, sur une machine stable.

### 2.6 Commandes exécutées et non exécutées

**Exécutées**, toutes en lecture seule ou sur des bases temporaires :

- archivage des preuves du lot 0 (copie et manifeste) ;
- inspection du build (lecture de `package.json`, `next.config.mjs` et des scripts) ;
- `npm run typecheck` (×2 : 3 erreurs dans mes tests corrigées, puis 0 erreur) ;
- `npx vitest run --config tests/audit-08/vitest.audit-08.config.ts` sur le lot 1A (×2 : 42 puis 47 tests ; le second passage ajoute C-16 et les 4 mesures de performance) ;
- une vérification du chemin de base (`10-clients`, lancé seul) ;
- préparation de la base de l'application (`tools/seed-app-db.seed.ts`) ;
- relevés d'état Git et de la base réelle, avec `--no-optional-locks` ;
- liste des processus et des ports.

**Lancée mais refusée par Next** (08 h 21) : `tools/launch-app.mjs`, « Another next dev server is already running ». Rien n'a été démarré.

**Exécutées ensuite, sur votre demande** (08 h 31 à 08 h 37), après avoir vérifié qu'aucun processus du projet ne tournait plus :

- `tools/launch-app.mjs --dir …\lot1a\app --port 3108 --db app-1a.sqlite` ;
- `npx playwright test tests/audit-08/lot-1a/60-ui-referentiels.audit.spec.ts --config tests/audit-08/playwright.audit-08.config.ts`, avec `AUDIT08_DIR` et `AUDIT08_APP_DB` (×3, §2.10) ;
- `npm run typecheck` : 0 erreur ;
- arrêt par le fichier `STOP` ;
- relevés d'état avant et après.

**Non exécutées** :

- `next build` et `build:electron` ;
- la suite unitaire complète ;
- tout appel vers un cloud.

### 2.7 Base réelle : changements constatés, non causés par l'audit

| Heure (19/11) | Fait | Origine |
|---|---|---|
| 07 h 53 min 47 s | Lancement de `npm run dev` puis de `npm run electron` (PID 5404, 19900, 12916, 21288…) | Vous |
| 07 h 54 min 15 s | Dans `apps/desktop/data/backups` : `database.pre-mig-v12-2026-11-19T06-54-15-759Z.sqlite` et `backup_daily_2026-11-19T06-54-15-946Z.sqlite`. **La migration 0012 a donc été appliquée à la base réelle** par votre serveur, avec ses sauvegardes | Votre `next dev`, sur la base réelle (vu aux noms de fichiers ; base non ouverte) |
| 08 h 12 min 22 s | Première action de cette session : l'archivage | Audit |
| 08 h 17 et 08 h 18 | Harnais du lot 1A, sur des bases temporaires uniquement | Audit |
| 08 h 19 min 58 s | Écriture dans `database.sqlite-wal` réel (144 232 octets) | **Pas l'audit** : plus de 80 s après la fin de mes exécutions. Le harnais annonce « [db] Niveau 0 (Test/E2E) » vers le scratchpad, et une exécution de contrôle laisse le `-wal` réel identique avant et après. Origine probable : votre serveur actif |
| Vers 08 h 30 | Nouvelle écriture dans le `-wal` réel (168 952 octets, relevé de 08 h 31), avant l'arrêt de votre serveur | Votre serveur |
| 08 h 31 à 08 h 37 | Parcours d'interface sur la base synthétique `app-1a.sqlite` | Audit. **Aucune différence avant/après** sur le dépôt, la base réelle et ses sauvegardes |

FP3 a changé entre la fin de la correction de M08-001 et ce matin. **Ce changement vient de l'audit** : c'est l'amendement de l'ADR-0089 (18/11, 23 h 10), seul fichier non suivi modifié après le relevé du 18/11 à 23 h 09. Ce n'est pas un mouvement de votre côté.

**Conséquence pour `CURRENT_STATE.md`** : « migration 0012 non appliquée » et « aucune sauvegarde `pre-mig-v12` ni `backup_daily` » ne sont plus exacts. La base réelle a désormais 139 fichiers de sauvegarde.

### 2.8 Fichiers créés ou modifiés pendant le lot 1A

| Fichier | Action |
|---|---|
| `apps/desktop/tests/audit-08/lot-1a/10-clients.audit.test.ts` | Créé (16 scénarios) |
| `apps/desktop/tests/audit-08/lot-1a/20-services.audit.test.ts` | Créé (9) |
| `apps/desktop/tests/audit-08/lot-1a/30-options.audit.test.ts` | Créé (6) |
| `apps/desktop/tests/audit-08/lot-1a/40-stock.audit.test.ts` | Créé (12) |
| `apps/desktop/tests/audit-08/lot-1a/50-perf-observations.audit.test.ts` | Créé (4 mesures) |
| `apps/desktop/tests/audit-08/lot-1a/60-ui-referentiels.audit.spec.ts` | Créé (4 parcours Playwright), puis corrigé deux fois après détection de défauts du test (§2.10) |
| `apps/desktop/tests/audit-08/tools/seed-app-db.seed.ts` | Créé (préparation d'une base pour l'application) |
| `apps/desktop/tests/audit-08/harness/fixtures.ts` | Modifié : `count`, `timeIt`, `insertInvoiceFixture` |
| `apps/desktop/tests/audit-08/harness/setup.ts` | Modifié : option `AUDIT08_DB_PATH`, limitée au dossier d'audit |
| `docs/audits/mission-08/02-workflow-audit.md` | Modifié : §0.12, §1 et §2 |

Aucun fichier applicatif n'a été modifié pendant le lot 1A.

**Hors du dépôt** :
- archive `C:\Users\LENOVO\Downloads\facturier-backups\2026-11-19-mission-08-preuves\` ;
- preuves du lot 1A dans `…\scratchpad\m08\lot1a\`, recopiées dans l'archive (sous-dossier `lot1a\`).

### 2.9 Passation pour le lot suivant

1. **Reliquat du lot 1A : fait.** U-01 à U-04 ont été exécutés le 19/11 (§2.10). Règle retenue pour les tests d'interface :
   - tout test d'absence attend le chargement effectif du module et un texte témoin ;
   - toute donnée créée porte un identifiant unique à chaque passage.

   Pour relancer : `tools/launch-app.mjs` sur une base préparée, puis Playwright, puis arrêt par `STOP`. **Un seul `next dev` peut tourner par projet** : vérifier d'abord que le vôtre est arrêté.
2. **Lot 1B (cycle commercial)** : devis, conversion, facture, paiements total et partiel, annulation, avoir, avec leurs effets sur le stock (W33, à rapprocher de M08-002) et sur le statut des clients désactivés (C-14).
3. **Build** : attendre votre validation de la méthode du §1.2 (étape A, puis éventuellement B).
4. **Rappels** : aucun appel cloud réel (D3) ; exécutions fractionnées ; aucune correction sans autorisation séparée.

### 2.10 Parcours d'interface U-01 à U-04 (19/11, 08 h 31 à 08 h 37)

**Conditions** :
- `next dev --webpack` lancé par `tools/launch-app.mjs` sur le port 3108 ;
- base synthétique `app-1a.sqlite`, préparée par `tools/seed-app-db.seed.ts` (organisations A et B, 4 utilisateurs, un article suivi en stock à 20, une prestation) ;
- environnement neutralisé, garde-fou réseau ;
- Playwright 1.63, Chromium, configuration d'audit.

Au démarrage, le serveur annonce « [db] Niveau 0 (Test/E2E) » vers la base synthétique. La migration héritée V1 → V2 s'exécute : 0 ligne rattachée à l'organisation A, sauvegarde créée dans le dossier d'audit. La sauvegarde quotidienne est vérifiée.

**Passages successifs** (preuves conservées séparément dans `…\lot1a\app\playwright\`) :

| Passage | Résultat brut | Validité |
|---|---|---|
| 1 (`lot-1a-passage1-faux-succes-U03-U04`) | 4 sur 4 « réussis » | **Invalide pour U-03 et U-04** : les captures montrent encore « Chargement du module… ». Les boutons ont été comptés avant l'affichage de la page, et 0 ne prouvait rien. Défaut de **mon** test, corrigé : attente de la fin du chargement et d'un texte témoin. U-01 et U-02 de ce passage restent valides (client créé et vérifié en base) |
| 2 (`lot-1a-passage2-email-fixe`) | U-02 en échec, U-03 et U-04 non joués | **Invalide** : mon test réutilisait l'e-mail du passage 1, et le serveur a refusé le doublon, comme il le doit (règle C-04). Défaut de **mon** test, corrigé : nom et e-mail uniques à chaque passage |
| **3 (`lot-1a`, valide)** | **U-01, U-02 et U-03 conformes ; U-04 en échec** | Valide : chaque contrôle d'absence est fait sur la page affichée |

**Résultats valides (passage 3)** :

| ID | Parcours | Résultat | Preuve |
|---|---|---|---|
| U-01 | Connexion d'un admin : l'application s'ouvre sur `/` | Conforme. Aucune requête vers l'extérieur ; une seule erreur console, « ERR_UNSAFE_PORT », qui vient de l'audit (Supabase factice sur le port 9, que Chromium bloque d'office) | `U-01.json`, `U-01-accueil-admin.png` |
| U-02 | Création d'un client par l'interface : visible dans la liste ; en base, organisation A, auteur admin A, téléphone correct | Conforme | `U-02.json`, `U-02-client-cree.png` |
| U-03 | Un `user`, liste des services affichée : aucun bouton « Nouveau service » | Conforme (parité avec S-02) | `U-03.json`, `U-03-services-user.png` |
| U-04 | Un `user`, liste du stock affichée : boutons « Sortie » et « Entrée » présents ; l'envoi d'une sortie de 1 est refusé avec « Forbidden » ; la fenêtre reste ouverte ; stock 20 → 20 | **Échec → M08-011** | `U-04.json`, capture `results\…de-sortie-de-stock-manuelle\test-failed-1.png` |

**Observations d'interface**, à reprendre en phase 5 sans conclure ici :
- la tuile « Stock faible » de la page Stock s'affiche **sans valeur**, alors que la tuile « Ruptures » affiche 0 ;
- au passage 2, après le refus du doublon d'e-mail, la capture prise 30 s plus tard ne montre aucun message d'erreur et le panneau reste ouvert. La notification a pu disparaître entre-temps. À vérifier.

**Absence d'effet** : relevés avant (08 h 31) et après (08 h 37) **identiques** pour FP1, FP2, FP3, l'index, les fichiers sensibles, la base réelle et ses sauvegardes. Le garde-fou réseau a bloqué 3 tentatives, toutes vers `registry.npmjs.org` (vérification de version de Next). Le port est libéré et aucun processus ne reste.

**Bilan du lot 1A** : 43 scénarios du harnais et 4 parcours d'interface. **11 anomalies au total** : M08-001 (lot 0, corrigée sous `next dev`) et M08-002 à M08-011 (ouvertes, non corrigées).

---

## 3. Lot 1B — Cycle commercial : devis, factures, paiements, avoirs

**Date** : 19 novembre 2026, de 08 h 45 à 09 h 08.

**Autorisation** : « vas-y », compris comme le lancement du lot 1B. Les priorités des anomalies restent celles que j'ai proposées, sans arbitrage de votre part. **Le build n'a pas été lancé** : il attend une validation explicite de la méthode du §1.2.

**Attendus** :
- ADR-0032 : devis converti verrouillé ;
- ADR-0033 et 0065 : facture émise immuable ;
- ADR-0089 : aucun document comptable perdu, supprimé physiquement ou renuméroté ;
- ADR-0036 et 0057 : avoirs plafonnés au montant de la facture ;
- ADR-0029 : annulation réservée à l'admin ;
- isolation par organisation.

Les points sans règle écrite sont des constats.

### 3.1 Résultat d'ensemble

| Étape | Fichiers | Résultat |
|---|---|---|
| Scénarios du harnais | `lot-1b/10-devis`, `20-factures`, `30-paiements-avoirs` (`.audit.test.ts`) | **30 scénarios : 27 conformes, 3 en échec**. Les preuves révèlent en plus 2 anomalies latentes (§3.3) |
| Isolation entre organisations | Q-08, F-03, F-10, P-07, A-04 | **Conforme partout** |
| Parcours d'interface | `lot-1b/60-ui-cycle.audit.spec.ts`, base `tools/seed-app-db-1b.seed.ts` | **U-05 (annulation) : échec valide, qui confirme M08-012 et M08-013 à l'écran. U-06 (règlement partiel) : conforme** |
| Premières mesures de performance | `lot-1b/50-perf-observations.audit.test.ts` | §3.5 |

### 3.2 Scénarios conformes

- **Devis (8 sur 8)** :
  - numéro `DEV-NNN/AU/2026`, séquence sans trou ;
  - données invalides refusées (aucune ligne, quantité nulle, prix négatif, client d'une autre organisation) ;
  - transition de statut inconnue refusée ;
  - conversion unique, y compris lors de deux conversions simultanées ;
  - devis converti non modifiable, non reconvertible, non supprimable ;
  - suppression logique ;
  - isolation.
- **Factures** :
  - numéro `FAC-NNN/AU/2026`, statut `UNPAID` ;
  - stock déduit avec un mouvement `INVOICE_DEDUCTION` (W33) ;
  - stock insuffisant refusé sans aucune écriture ;
  - client inactif et client d'une autre organisation refusés ;
  - facture émise immuable, brouillon modifiable ;
  - annulation refusée à un `user` ;
  - à l'annulation par un admin : numéro conservé, avoir du montant total, trace d'audit ;
  - isolation.
- **Paiements** :
  - le partiel passe la facture en `PARTIALLY_PAID`, le solde en `PAID`, chaque paiement crée une écriture IN au livre ;
  - trop-perçu, montant nul ou négatif refusés ;
  - deux paiements simultanés au-delà du total : un seul accepté ;
  - suppression d'un paiement réservée à l'admin, avec statut recalculé et écriture du livre retirée ;
  - isolation.
- **Avoirs** :
  - numéro `AVR-NNN/AU/2026`, plafond cumulé respecté ;
  - stock réintégré (`CREDIT_NOTE_RESTOCK`) quand l'avoir porte l'article ;
  - remboursement unique, avec écriture OUT au livre (`RMB-AVR-…`) ;
  - aucun avoir sur une facture annulée ;
  - isolation.
- **Interface (U-06)** : règlement partiel de 30 000 par un `user` (« Acompte / Partiel »), statut `PARTIALLY_PAID`, écriture au livre, message « Paiement enregistré ».

### 3.3 Anomalies du lot 1B

Aucune n'a été corrigée. Gravités et priorités proposées, à arbitrer.

| ID | Gravité | Priorité | Workflow | Résultat attendu | Résultat observé (preuve) | Impact | Fichiers concernés |
|---|---|---|---|---|---|---|---|
| **M08-012** | **Majeure** | **P1** | W25 et W33 | L'annulation d'une facture réintègre le stock qu'elle avait déduit, comme le fait un avoir portant l'article (A-02) | Stock 10 → 6 à la facturation, puis **6 après annulation**, dans le harnais (F-08) **et à l'écran** (U-05). L'avoir automatique d'annulation est créé **sans `serviceId`**, donc sans réintégration | Stock faux après chaque annulation d'une facture d'articles | `app/actions/invoice.actions.ts` (`deleteInvoice` : lignes de l'avoir sans `serviceId`) ; `lib/services/CreditNoteService.ts` (réintégration subordonnée au `serviceId`) |
| **M08-013** | **Majeure** | **P1** | W25 et W37 | Une facture annulée reste consultable, avec son numéro et son statut « annulée ». L'interface propose d'ailleurs un filtre « Annulées » et un badge | L'annulation pose `deletedAt` en plus du statut `cancelled`, et `InvoiceRepository.findAll` filtre `deletedAt IS NULL`. **La facture disparaît de toutes les listes**, y compris du filtre « Toutes » : capture U-06, « Toutes (1) » sans FAC-001. L'avoir créé référence une facture devenue invisible (F-07, U-05) | Trou apparent dans la séquence des numéros pour l'utilisateur ; facture introuvable alors qu'un avoir la cite. À rapprocher d'ADR-0089 (aucun document perdu) | `lib/repositories/InvoiceRepository.ts:81` (`softDelete` lors d'une annulation) et `:19` (`findAll`) |
| **M08-014** | Majeure | P2 | W25 et W29 | Une facture annulée est entièrement neutralisée par avoir | Après un avoir partiel de 12 878, l'annulation n'en crée pas d'autre : facture « annulée » à 128 775, **avoirs à 12 878 seulement** (F-09). L'interface ne propose « Annuler » que si rien n'a été payé, et peut-être pas après un avoir (`isProtected`) : À CONFIRMER à l'écran | Écart comptable de 115 897 XAF dans le cas testé | `app/actions/invoice.actions.ts` (`deleteInvoice` : avoir créé seulement s'il n'en existe aucun) |
| **M08-015** | Majeure (latente) | P2 | W27 | Pas d'encaissement sur un brouillon | Paiement accepté sur un brouillon par l'action serveur, et le brouillon passe en `PARTIALLY_PAID` (P-04). L'interface masque le bouton pour les brouillons (`InvoiceViews.tsx:171`), d'où le caractère latent | Un brouillon modifiable porte un encaissement | `app/actions/payment.actions.ts` (aucun contrôle du statut) |
| **M08-016** | Mineure (latente) | P3 | W31 | Supprimer un avoir annule ses effets sur le stock | `deleteCreditNote` (sans écran) laisse le stock réintégré (10 → 10) (A-05) | Stock surévalué si l'action est un jour exposée | `app/actions/credit-note.actions.ts` (`deleteCreditNote`) |

### 3.4 Constats sans anomalie arrêtée

- **F-05, double soumission** : deux créations simultanées de la même facture donnent **2 factures**. Le serveur n'a aucune protection contre les doubles envois. Il faut vérifier à l'écran si le bouton est désactivé pendant l'envoi (phase 5).
- **P-05** : un `user` ne peut encaisser que les factures qu'il a créées lui-même (« Forbidden: You can only record payments for your own invoices »). C'est une règle du code, absente des ADR. Elle peut gêner un caissier qui encaisse les factures d'un collègue : **décision métier à confirmer**.
- **Les brouillons consomment des numéros officiels** : le brouillon de F-04 a reçu `FAC-003/AU/2026`. Supprimer un brouillon laisse donc un trou dans la séquence. À traiter en phase 2 (numérotation, décision D1).
- **Messages techniques en anglais** dans plusieurs actions : « Quote already converted », « Invoice not found », « Forbidden » (suppression d'un devis converti), « Forbidden: … ». C'est un constat transversal, dans la lignée de M08-011, à traiter en phase 5.
- Le tableau de bord est cohérent sur la base de test : créances de 180 285 = 51 510 + 128 775.

### 3.5 Premières observations de performance

Mémoire libre au départ : 886 Mo sur 7 916. Médianes de 5 exécutions.

| Action | 2 000 factures (2 lignes et 1 paiement chacune) | 10 000 factures |
|---|---|---|
| `getInvoices` | 35 ms ; **1,77 Mo** renvoyés | **385 ms** ; **8,86 Mo** renvoyés |
| `getInvoiceById` | 0,7 ms | 1,4 ms |
| `createInvoice` (numérotation comprise) | 2,7 ms | 4,6 ms |
| `createInvoice` + `createPayment` | 5,9 ms | 4,2 ms |

**Lecture provisoire** : la liste complète des factures, sans pagination, croît **plus vite que le volume** : volume × 5, temps × 11. Elle est aussi chargée au démarrage (`data-sync.tsx`). C'est cohérent avec la connexion lente relevée par la mission 05. Les mesures définitives relèvent de la phase 4.

**Environnement** : sur cette machine, la première compilation de `/` par `next dev` a pris **107 s**. Cela a provoqué un dépassement de délai dans un passage Playwright (§3.6).

### 3.6 Passages Playwright

| Passage | Résultat | Validité |
|---|---|---|
| 1 | Délai de 120 s dépassé : première compilation de `/` en 107 s | Invalide (environnement) |
| 2 | Lien « Factures » introuvable : il porte un badge, d'où le nom accessible « Factures 2 » | Invalide : défaut de **mon** sélecteur, corrigé |
| 3 | **U-05 exécuté jusqu'au bout** : annulation réussie, facture disparue de la liste, avoir de 51 510, **stock resté à 6** | **Valide** (échec qui constitue une preuve) |
| 4 (U-06 seul) | Formulaire différent de celui que supposait le test (type de règlement, bouton « Valider l'encaissement ») | Invalide : défaut de **mon** test, corrigé |
| 5 (U-06 seul) | **Conforme** | **Valide** |

Toutes les preuves sont conservées par passage dans `…\scratchpad\m08\lot1b\app\playwright\`.

**Absence d'effet** : relevés avant et après **identiques** (FP1, FP2, FP3, index, fichiers sensibles, base réelle, sauvegardes). Le garde-fou a bloqué 2 tentatives, toutes vers `registry.npmjs.org`. Port libéré, aucun processus résiduel.

### 3.7 Commandes exécutées et non exécutées

**Exécutées**, toutes sur des bases temporaires ou en lecture :

- `npm run typecheck` : 0 erreur ;
- `vitest` sur `lot-1b/**` : scénarios, puis mesures de performance ;
- préparation de la base de l'application (`tools/seed-app-db-1b.seed.ts`) ;
- `tools/launch-app.mjs` ;
- Playwright `lot-1b/60-ui-cycle.audit.spec.ts` : 5 passages, dont 2 limités à U-06 ;
- lecture seule d'une base temporaire (`inspect-ledger.cjs`, dans le scratchpad) ;
- relevés d'état et liste des processus.

**Non exécutées** : `next build` et `build:electron` ; la suite unitaire complète ; tout appel vers un cloud.

### 3.8 Fichiers créés ou modifiés pendant le lot 1B

| Fichier | Action |
|---|---|
| `apps/desktop/tests/audit-08/lot-1b/_helpers.ts` | Créé (aides communes) |
| `apps/desktop/tests/audit-08/lot-1b/10-devis.audit.test.ts` | Créé (8 scénarios) |
| `apps/desktop/tests/audit-08/lot-1b/20-factures.audit.test.ts` | Créé (10) |
| `apps/desktop/tests/audit-08/lot-1b/30-paiements-avoirs.audit.test.ts` | Créé (12) |
| `apps/desktop/tests/audit-08/lot-1b/50-perf-observations.audit.test.ts` | Créé (3) |
| `apps/desktop/tests/audit-08/lot-1b/60-ui-cycle.audit.spec.ts` | Créé (2 parcours), corrigé après chaque défaut de test |
| `apps/desktop/tests/audit-08/tools/seed-app-db-1b.seed.ts` | Créé |
| `docs/audits/mission-08/02-workflow-audit.md` | §3 ajouté |

**Aucun fichier applicatif modifié.**

### 3.9 Passation pour la suite

1. **Lot 1C (pilotage)** : tableau de bord, livre des comptes (y compris l'erreur « ambiguous column name: date » connue depuis la mission 03), journal d'audit, notifications, listes et filtres (W09, W34 à W37, W45, W46).
2. **À confirmer à l'écran** :
   - M08-014 : « Annuler » est-il proposé après un avoir partiel ?
   - F-05 : le bouton est-il désactivé pendant l'envoi ?
3. **Décisions en attente** :
   - priorités de M08-002 à M08-016 ;
   - règle P-05 (encaissement limité au créateur de la facture) ;
   - méthode du build (§1.2) ;
   - D1 (numérotation) et D3 (Supabase).

---

## 4. Corrections des anomalies prioritaires (2026-11-20)

Les corrections ont été autorisées le 2026-11-20, lots A (stock) et B (annulation), ainsi que M08-017. La décision est consignée dans l'ADR-0090. Aucun commit n'a été fait, et la base réelle n'a pas été touchée.

### 4.1 État des anomalies

| ID | Priorité | État | Correctif |
|---|---|---|---|
| M08-002 | P1 | **Corrigée** | Action serveur limitée aux entrées et sorties manuelles, réservées à l'administrateur |
| M08-003 | P1 | **Corrigée** | Modification de quantité dans la fiche : mouvement d'ajustement et trace d'audit |
| M08-004 | P3 | **Corrigée** | Stock initial enregistré comme mouvement d'entrée |
| M08-005 | P2 | **Corrigée** | Stock et seuil négatifs refusés |
| M08-006 | P2 | **Corrigée** (stock) | Mouvements manuels inscrits au journal d'audit. Les listes personnalisables (O-06) ne sont pas traitées |
| M08-009 | P3 | **Corrigée** | Type de mouvement inconnu refusé |
| M08-010 | P3 | **Corrigée** | Mouvement manuel refusé sur un article supprimé (les mouvements documentaires restent possibles) |
| M08-011 | P2 | **Corrigée** | Boutons « Entrée » et « Sortie » masqués pour l'opérateur ; messages en français |
| M08-012 | P1 | **Corrigée** | L'avoir d'annulation porte l'article pour les quantités réellement déduites |
| M08-013 | P1 | **Corrigée** | Annulation par statut seul : la facture reste visible, avec le badge « Annulée (Avoir) » |
| M08-014 | P2 | **Corrigée** | L'avoir d'annulation couvre le solde exact, y compris après un avoir partiel ou une remise |
| M08-015 | P2 | **Corrigée** | Paiement refusé sur un brouillon (et sur une facture annulée) |
| M08-017 | P1 | **Corrigée** | Nouvelle anomalie, régression de la copie de travail par rapport à `cabf247` : une prestation du catalogue non suivie en stock bloquait la facture. Elle est désormais ignorée par la déduction de stock |
| M08-018 | P1 | **Corrigée** | Découverte le 2026-11-20 en générant une base neuve : aucune migration ne créait `settings.tenant_id`, si bien que la configuration initiale d'un **poste neuf** échouait. Migration 0013, additive (ADR-0091) |
| M08-019 | P1 | **Corrigée** | Découverte le 2026-11-20 à l'installation : le dossier `main/` n'était pas déclaré dans `build.files`, si bien que l'application installée plantait au démarrage (« Cannot find module './main/logging' »). Défaut présent depuis le découpage de `main.js`. Ajout de `main/**/*` et d'un test de non-régression (ADR-0091, amendement 1) |
| M08-020 | P1 | **Corrigée** | Découverte le 2026-11-20 dans le journal de l'application installée : le serveur Next embarqué plantait au démarrage (« Cannot find module 'next' »). Cause : le motif nu `dist/**` de `outputFileTracingExcludes` est appliqué par Next n'importe où dans le chemin, si bien qu'il retirait `node_modules/next/dist` et tout dossier `dist/` des dépendances (8 fichiers sur 1 242 embarqués). Le `.next/standalone` du dépôt (13/11) avait le même défaut : aucun installeur n'a pu démarrer seul. Motifs ancrés sur l'application et test de non-régression (ADR-0091, amendement 2) |
| M08-021 | P1 | **Corrigée** | Conséquence de M08-020 : le contrôle de santé de l'application installée acceptait tout serveur qui répondait sur le port choisi. Avec `next dev` lancé, la fenêtre installée affichait donc le serveur de développement **et sa base**. Le démarrage échoue désormais si le serveur embarqué s'arrête avant d'être prêt, avec un message à l'utilisateur, sans ouvrir aucune donnée (ADR-0091, amendement 2) |
| M08-023 | P1 | **Corrigée** | Signalée par l'utilisateur le 2026-11-20 : l'application installée affichait l'assistant de configuration au lieu de la connexion, alors que sa base locale (`%APPDATA%\Facturier\data\database.sqlite`, version 13) contient 5 comptes actifs et toutes les données. Cause : `/login` et `/setup` lisaient la base (better-sqlite3, synchrone) pendant le pré-rendu de `next build`, sur la base de construction vide. `/login` était figée en redirection 307 vers `/setup`, et `/setup` en formulaire. Ajout de `await connection()` avant la lecture (documentation Next `connection.md`, « Synchronous database drivers ») et du test `tests/unit/pages-no-db-at-prerender.test.ts` (ADR-0091, amendement 3). Constat annexe : `tests/integration/setup-onboarding.test.ts` est périmé (il importe `app/api/setup/route`, qui n'existe plus) |
| M08-024 | P2 | **Corrigée** | Signalée par l'utilisateur le 2026-11-23 : « lorsque je crée un client, un service… ça ne s'affiche pas ». Les créations étaient bien enregistrées (base et journal d'audit). Reproduit dans l'application construite, sur une copie de la base : le compteur passe de 24 à 25, mais le nouvel élément était ajouté en **fin** de liste, donc sur la dernière page, alors que la page 1 restait affichée. Après rechargement, le serveur triant par nom, l'élément réapparaissait. Corrections : insertion à la place alphabétique dans le magasin (`lib/store/insertByName.ts`, `addClient`, `addService`), et affichage automatique de la page du nouvel élément, en levant la recherche ou le filtre qui le masquerait, avec défilement jusqu'à l'élément et brève mise en évidence (`hooks/use-reveal-created.ts`, attribut `data-entity-id` dans `ClientViews` et `ServiceViews`, pages Clients et Services). Les factures, devis et avoirs, triés du plus récent au plus ancien, n'étaient pas concernés. Test `tests/unit/m08-024-creation-visible.test.ts` |
| M08-022 | P2 | **Corrigée** | Signalée par l'utilisateur le 2026-11-20 : l'historique du stock d'un article pouvait montrer les mouvements d'un autre article. Les données ont été contrôlées sur une copie de la base : 224 mouvements, aucune incohérence. La cause était la fenêtre d'historique : état conservé d'un article à l'autre, réponse tardive du chargement précédent affichée, ancien historique laissé en cas d'échec. La fenêtre repart de zéro pour chaque article, ignore les réponses périmées, affiche une erreur explicite en cas d'échec et écarte tout mouvement d'un autre article (`tests/unit/components/stock-history-isolation.test.tsx`) |
| M08-001 | — | Partiellement levée | Le build de production a été réalisé le 2026-11-20 dans une copie isolée et l'installeur a été produit (ADR-0091). L'arrêt propre d'Electron sur un poste installé reste à vérifier |
| M08-007 | P2 | **Corrigée** (2026-11-24) | `updateClient` ne modifie que les champs transmis : un champ absent garde sa valeur, un champ transmis vide est effacé comme avant (l'interface envoie toujours la fiche complète) |
| M08-008 | P3 | **Corrigée** (2026-11-24) | La modification applique la même règle d'unicité du nom que la création (casse et espaces ignorés, le client lui-même excepté) |
| M08-016 | P3 | **Corrigée** (2026-11-24) | La suppression d'un avoir retire du stock les quantités qu'il avait réintégrées, par un mouvement de sortie tracé « Annulation de l'avoir … ». Elle est refusée si ce stock a déjà été revendu, ou si l'article a été supprimé |

**Constat corrigé au passage** : la suppression d'un brouillon émettait un avoir et consommait un numéro d'avoir. C'est désormais une suppression logique, sans avoir.

**Amendement du 2026-11-20 (décision de l'utilisateur, ADR-0090 amendement 1)** : l'opérateur gère le stock et le livre des comptes, à condition que la traçabilité soit assurée.

- **Stock** : l'opérateur saisit désormais des entrées et des sorties manuelles. M08-002 reste corrigée : les mouvements documentaires sont refusés à tous les rôles.
- **Livre des comptes** : l'opérateur ne peut supprimer que ses propres écritures manuelles. Le serveur refuse toute suppression d'une écriture liée à une facture ou à un paiement.
- **Traçabilité visible** : colonne « Par » dans l'historique du stock, colonne « Saisi par » et mention « Saisie par … le … » dans le livre des comptes, journal d'audit au nom de l'auteur.
- **Scénario K-04** : réécrit selon cette règle (l'opérateur peut agir, et l'action est tracée à son nom).

### 4.2 Vérifications

| Vérification | Résultat |
|---|---|
| `npm run typecheck` | 0 erreur |
| `tests/unit/m08-correctifs-stock-annulation.test.ts` (base en mémoire) | 13 sur 13 |
| 26 suites unitaires qui utilisent les modules modifiés | 25 suites conformes. Les échecs restants sont les tests rouges volontaires de `security/tenant-isolation-hardening` (26, aucun sur un module modifié ; les tests liés aux factures D4c et D5 réussissent) et l'échec préexistant de `continuous-audit-ui-rbac-security` |
| Harnais de la mission 08, lots 1A et 1B (`AUDIT08_DIR` hors du dépôt) | 71 sur 73 au 2026-11-20 (C-08 et C-16 = M08-008 et M08-007). **80 sur 80 au 2026-11-24**, après leur correction |
| `npm run quality:decisions` | 89 fiches conformes |

**Non rejoués** : les parcours d'interface U-04 et U-05 (Playwright), qui demandent de lancer l'application sur une base fictive.

### 4.2 bis Installeur et base de démonstration (2026-11-20, ADR-0091)

- **Installeur** `Facturier-Setup-1.0.0.exe` (170 Mo, NSIS, x64, non signé, non publié) :
  - **Construction** : dans une copie isolée du dépôt (`Downloads\facturier-build`), avec une base de construction temporaire. Le dépôt, son `.next`, ses modules natifs et les bases réelles n'ont pas été touchés.
  - **Contenu vérifié** : aucune base de données, aucun fichier `.env`, binaire SQLite compilé pour Electron, migration 0013 incluse.
  - **Livraison** : dans le dossier de soutenance (`Installeur\`).
- **Next.js 16.4.3** signale une vulnérabilité de sécurité connue. Au premier passage, l'alerte a interrompu `next build` après l'écriture de sa sortie ; au dernier, elle n'a fait qu'avertir. La mise à jour de Next.js reste à décider.
- **Base de démonstration** :
  - **Générateur** : `scripts/demo-seed/`, qui passe par les actions serveur réelles et refuse les dossiers de données réels.
  - **Contenu** : identité de Global Maintenance (NIF et RCCM « À compléter »), données fictives.
  - **Contrôle** : vérifiée en lecture seule.
  - **Livraison** : dans le dossier de soutenance (`Base_demonstration\`), avec les identifiants.
- **Incident de vérification (2026-11-23)** : lors de la reproduction de M08-024, le premier essai de connexion du compte de test local a échoué. Le sel de test passé au serveur faisait 15 caractères, alors que l'application en exige au moins 16. L'écran de connexion a alors tenté une connexion au **Supabase réel**, dont l'adresse est intégrée au code client, avec les identifiants fictifs `qa.repro@local.test`. Supabase a répondu 400 (« Invalid login credentials ») : aucune donnée n'a été lue ni écrite. Depuis, le navigateur de test bloque toute requête hors de `127.0.0.1`. **Constat traité le 2026-11-23 (ADR-0092)** : même après une connexion locale réussie, l'écran de connexion tentait aussi une connexion Supabase en arrière-plan. Sur décision de l'utilisateur, la synchronisation Cloud devient un réglage du poste, **désactivé par défaut** (Paramètres > Système). Désactivée, l'application ne contacte jamais Supabase.
- **Instance unique, traitée le 2026-11-23 (ADR-0092)** : l'application ne demandait pas de verrou d'instance unique, et le 23/11, deux instances ont tourné en même temps sur la même base (ports 3000 et 3001). Elle le demande désormais : un second lancement remet au premier plan la fenêtre déjà ouverte.
- **Splash, traité le 2026-11-23 (ADR-0092)** : il n'était ouvert qu'en développement. En production, rien ne s'affichait pendant le démarrage du serveur (environ 10 s), ce qui explique le double lancement. Il est maintenant ouvert dès le lancement, et fermé à l'affichage de l'application ou avant un message d'erreur.
- **Anciens scripts de données** : `npm run seed` et `seed:4years` visent la base réelle, et `seed_multiyear.ts` l'efface partiellement. Ne pas les utiliser pour une démonstration.

### 4.3 Points d'attention

- **Factures annulées avant la correction** : elles restent masquées dans les bases existantes. Leur `deletedAt` est conservé et aucune migration de données n'a été faite. C'est une décision à prendre séparément.
- **Fichiers modifiés** : leurs versions antérieures (copie de travail du 2026-11-20) sont sauvegardées hors du dépôt, dans `C:\Users\LENOVO\Downloads\facturier-backups\2026-11-20-mission-08-corrections-avant\`.
