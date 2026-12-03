# ADR-0091: Colonne settings.tenant_id par migration (M08-018) et base de démonstration générée par les actions serveur

## Status

Accepted

## Scope

- Area: schéma SQLite (migrations versionnées), configuration initiale d'un poste neuf, données de démonstration, construction de l'installeur Windows
- Library or platform: better-sqlite3 12, Vitest 4 (outil de génération), electron-builder (NSIS), Next.js 16.4.3
- Installed version: Next.js 16.4.3, Electron 42.11.2, better-sqlite3 12.x
- Related files:
  - `apps/desktop/lib/db/migrations/0013_settings_tenant_id.ts`, `apps/desktop/lib/db/migrations/index.ts`
  - `apps/desktop/tests/unit/m08-018-settings-tenant.test.ts`
  - `apps/desktop/scripts/demo-seed/` (`vitest.demo-seed.config.ts`, `setup.ts`, `global-maintenance.seed.ts`, `README.md`, `assets/logo-global-maintenance.png`)
  - Amendement 3 : `apps/desktop/app/login/page.tsx`, `apps/desktop/app/setup/page.tsx`, `tests/unit/pages-no-db-at-prerender.test.ts`
  - Amendements 1 et 2 : `apps/desktop/package.json` (`build.files`), `apps/desktop/next.config.mjs` (`outputFileTracingExcludes`), `apps/desktop/main.js`, `apps/desktop/main/server.js`, `tests/unit/packaging-main-process-files.test.ts`, `tests/unit/packaging-standalone-tracing.test.ts`, `tests/unit/main-server-own-health.test.ts`

## Documentation Source

- Context7 source: non disponible dans la session
- Official fallback source: comportement de `PRAGMA user_version` et de `ALTER TABLE … ADD COLUMN` dans la documentation SQLite (ajout de colonne sans réécriture des lignes) ; mécanisme des migrations du projet (`lib/db/migrations/index.ts`, ADR-0040) ; electron-builder, option `--publish never` et variable `CSC_IDENTITY_AUTO_DISCOVERY=false` (aucune signature ni publication).
- Date checked: 2026-11-20

## Context

- **M08-018**. En générant une base de démonstration sur un fichier neuf, la configuration initiale a échoué avec « table settings has no column named tenant_id ».
  - Aucune migration ne crée cette colonne. Seule `migrateLegacyDatabase` l'ajoute, et seulement sur une base ancienne : sur une base neuve, elle s'arrête avant.
  - Or `SettingsRepository.upsertInitialSettings` écrit `tenant_id`.
  - Un poste neuf ne peut donc pas terminer l'assistant de première configuration. Les postes existants fonctionnent, parce que leurs bases ont reçu la colonne par la migration des données anciennes.
  - Constat confirmé en lecture seule sur une base neuve, migrée en version 12.
- **Données de démonstration**. Les scripts existants ne conviennent pas :
  - `npm run seed` et `npm run seed:4years` écrivent dans `apps/desktop/data` (la base réelle) ;
  - `seed_multiyear.ts` efface les données commerciales, puis copie la base dans `%APPDATA%\Facturier`.

  L'utilisateur a demandé une base fondée sur les activités de Global Maintenance, sous l'identité de l'entreprise, sans mode démonstration séparé dans l'application.

## Decision

1. **Migration 0013, additive et idempotente.**
   - Elle ajoute `settings.tenant_id` si la colonne manque.
   - Si la ligne de paramètres existe sans organisation, elle lui rattache celle du premier administrateur, comme `migrateLegacyDatabase`.
   - Aucune autre donnée n'est modifiée.
   - Les bases existantes la reçoivent au prochain lancement, après la sauvegarde pré-migration automatique.
2. **Générateur de base de démonstration** (`scripts/demo-seed/`) :
   - **Exécution** : Vitest, avec une configuration dédiée. Il appelle les **actions serveur réelles** (configuration initiale, utilisateurs, clients, catalogue, devis, conversion, factures, paiements, avoirs, annulation, livre des comptes, stock), avec une session simulée par un cookie signé et le réseau coupé.
   - **Chemin de sortie** : `DEMO_DB_PATH` est obligatoire et doit désigner un fichier neuf. Les dossiers de données réels sont refusés (`apps/desktop/data`, `%APPDATA%\Facturier`, `~/.facturier-invoicing`).
   - **Identité** : Global Maintenance (nom, logo, Libreville, taux, code `GM`). Le NIF et le RCCM portent « À compléter ».
   - **Données** : clients, prix et documents fictifs. Les mentions légales indiquent qu'il s'agit d'une base de démonstration.
   - **Comptes** : `admin.demo` et `operateur.demo`, en empreintes bcrypt standard, valables sur n'importe quel poste.
   - **Fin de génération** : contrôle d'intégrité, puis report du journal WAL dans le fichier.
   - **Traçabilité chronologique** (demande de l'utilisateur, 2026-11-20). La première version datait toutes les traces du jour de la génération : 38 écarts, dont des factures de septembre dont la trace d'audit et la déduction de stock étaient du 20/11. Le scénario est désormais une suite d'événements datés, rejoués dans l'ordre :
     - l'horloge du processus est simulée (`vi.setSystemTime`, sur la seule classe `Date`) à la date et à l'heure de chaque opération ;
     - les horodatages posés par SQLite (`CURRENT_TIMESTAMP`, `datetime('now')`) sont recalés sur l'heure de l'événement, au même format ;
     - un contrôle final exige zéro écart entre chaque trace et son opération, la numérotation dans l'ordre des dates, et aucun horodatage postérieur à la dernière opération.
   - **Migration du logo vers le disque** : elle n'est pas exécutée par le générateur. L'application la fait elle-même au premier lancement, dans son propre dossier de données.
3. **Construction de l'installeur dans une copie isolée** (`Downloads\facturier-build`, sans `.git`, `.next`, `dist`, `data` ni fichier SQLite) :
   - la base de construction est temporaire, imposée par `TEST_DB_PATH` et migrée à l'avance ;
   - sans signature ni publication ;
   - le dépôt, son `.next` et ses modules natifs ne sont pas touchés.

   Next.js 16.4.3 interrompt `next build` **après** l'écriture complète de sa sortie, avec une alerte de sécurité (« known security vulnerability »). La chaîne `build:electron` est donc poursuivie étape par étape, après vérification de la sortie (`BUILD_ID` récent, serveur autonome présent). La mise à jour de Next.js reste une décision de l'utilisateur.

### Amendement 1 (2026-11-20) : M08-019, le dossier main/ absent de l'installeur

- **Symptôme** : installée par l'utilisateur, l'application a planté dès son lancement : « A JavaScript error occurred in the main process — Cannot find module './main/logging' ».
- **Cause** : quand `main.js` a été découpé en modules dans le dossier `main/` (logging, server, ipc, backup, secrets, updater, window), la liste `build.files` de `apps/desktop/package.json` n'a pas été mise à jour. Le défaut est présent au commit `cabf247` : tout installeur construit depuis ce découpage plante au démarrage. Les dépendances de production (dont celles d'`electron-updater`) sont, elles, embarquées automatiquement.
- **Correction** : ajout de `main/**/*` à `build.files`, avec le test de non-régression `tests/unit/packaging-main-process-files.test.ts`. Ce test suit tous les `require()` relatifs depuis `main.js` et `preload.js`, et vérifie qu'ils sont couverts par `build.files`.
- **Vérification de l'installeur reconstruit**, faite sur l'archive extraite sans lancer l'application, qui ouvrirait des données existantes :
  - les 7 fichiers de `main/` sont présents ;
  - les 9 fichiers du processus principal ont une syntaxe valide ;
  - tous leurs `require()` se résolvent dans l'archive.
- **Dossier de données** (rectifié par l'amendement 2) : le programme s'installe sous le nom interne `facturier-desktop` (`%LOCALAPPDATA%\Programs\facturier-desktop`). Ses données, en revanche, vont dans `%APPDATA%\Facturier`, car `main.js` appelle `app.setName('Facturier')` avant de lire `userData` ; le journal `main.log` de l'application installée le confirme. `%APPDATA%\facturier-desktop` est un ancien dossier. Le générateur de démonstration refuse les deux.
- **Incident pendant le diagnostic** : la commande `asar extract-file`, lancée depuis `apps/desktop`, a écrasé `apps/desktop/package.json` avec le fichier embarqué. Il a été restauré aussitôt depuis la sauvegarde prise avant la correction. La différence avec la version de l'utilisateur est vérifiée : seule la ligne `main/**/*` a été ajoutée. Les extractions se font désormais vers un chemin explicite du dossier temporaire.

### Amendement 2 (2026-11-20) : M08-020 et M08-021, serveur embarqué incomplet et contrôle de santé trop permissif

- **Symptôme** : l'utilisateur a signalé un historique de stock mélangé dans la fenêtre de l'application installée. Le journal `%APPDATA%\Facturier\main.log` montre que le serveur embarqué plantait à chaque lancement (« Cannot find module 'next' »), mais que le contrôle de santé était déclaré réussi une seconde plus tard : il recevait la réponse du serveur `next dev` de l'utilisateur, qui écoutait sur le même port. La fenêtre « installée » affichait donc le serveur de développement et la base de développement.
- **M08-020, cause** : Next 16 applique les motifs de `outputFileTracingExcludes` avec l'option `contains` de picomatch (`build/collect-build-traces.js`, `makeIgnoreFn`), c'est-à-dire n'importe où dans le chemin. Le motif nu `dist/**`, sous la clé `'*'`, retirait donc `node_modules/next/dist`, et tout dossier `dist/` d'une dépendance, de la trace du serveur autonome :
  - trace `next-server.js.nft.json` réduite à 11 fichiers ;
  - 8 fichiers de `next/dist` embarqués, et aucun `next/package.json`.

  Le `.next/standalone` du dépôt (13/11) présente le même défaut.
- **M08-020, correction** (`apps/desktop/next.config.mjs`) : les deux usages des exclusions ont des bases différentes, d'où deux clés.
  - **Clé `'next-server'`** : `apps/desktop/dist/**` et `apps/desktop/build/**`, chemins relatifs à la racine du monorepo (`outputFileTracingRoot`).
  - **Clé `'/**'`** (traces des routes) : `./dist/**` et `./build/**`, chemins relatifs au dossier de l'application.

  Test : `tests/unit/packaging-standalone-tracing.test.ts` rejoue la règle de Next. Il a échoué sur l'ancienne configuration (4 fichiers indispensables exclus) et réussit sur la nouvelle.
- **M08-021, correction** (`main/server.js`, `main.js`) :
  - `waitForServer` accepte un contrôle `assertAlive`, appelé avant chaque sonde et après une réponse positive ;
  - `startNextServer` l'utilise pour échouer dès que le processus embarqué s'est arrêté, au lieu d'accepter un autre serveur sur le port ;
  - en production, un échec de démarrage affiche un message (« Aucune donnée n'a été ouverte », chemin du journal), puis ferme l'application, au lieu de laisser un processus sans fenêtre.

  Test : `tests/unit/main-server-own-health.test.ts`, 3 tests avec un serveur « étranger » qui répond comme un Facturier sain.
- **Vérification de l'installeur reconstruit** (2026-11-20 07:14, 191,6 Mo, empreinte SHA-256 `93BC6FF2…3CBD18`) :
  - le serveur embarqué contient `next/package.json`, 1 242 fichiers de `next/dist` et `styled-jsx` ;
  - ni `dist/` ni `build/` de l'application, aucune base, aucun `.env` ;
  - l'archive `app.asar` porte la garde `assertAlive` ;
  - **essai de démarrage isolé**, avec le binaire Electron de l'installeur en mode Node, un port dédié (3107) et un dossier de données temporaire vide : `/api/health` renvoie 200 et la racine redirige (307).

  L'installeur défectueux de 06:05 est archivé dans les sauvegardes.
- **Risque résiduel** : `findAvailablePort` teste le port sur `127.0.0.1` seulement. Sous Windows, un serveur qui écoute sur `[::]` (cas de `next dev`) n'empêche pas cette réservation. Avec M08-021, le pire cas devient un échec de démarrage explicite, et non plus l'ouverture d'une autre base. Il est recommandé de fermer `next dev` avant de lancer l'application installée.

### Amendement 3 (2026-11-20) : M08-023, pages de connexion et de configuration figées à la construction

- **Symptôme** : une fois installée, l'application ouvrait sa base locale (`%APPDATA%\Facturier\data\database.sqlite`, version 13, 5 comptes actifs, 230 factures), mais affichait l'assistant de configuration au lieu de la page de connexion.
- **Cause** : avec `cacheComponents`, Next pré-rend au moment de `next build` toute page qui n'utilise pas d'API de requête. `/login` et `/setup` appelaient `SetupService.isInitialized()`, une requête better-sqlite3 synchrone, donc exécutée pendant le pré-rendu sur la base de construction vide (`TEST_DB_PATH`). Constaté dans la sortie de construction :
  - `login.meta` contenait `status: 307, location: /setup` ;
  - `setup.meta` contenait `status: 200`.

  Sous `next dev`, les pages sont rendues à chaque requête : le défaut n'apparaissait qu'en production.
- **Documentation** : `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/connection.md`, section « Synchronous database drivers ». Il faut appeler `connection()` avant la requête pour l'exclure du pré-rendu. Les deux pages déclarent `instant = false`, ce qui les autorise à attendre la requête.
- **Correction** : `await connection()` en tête de `app/login/page.tsx` et de `app/setup/page.tsx`. Test `tests/unit/pages-no-db-at-prerender.test.ts` :
  - l'API de requête est appelée avant la lecture de la base ;
  - aucun segment de `app/` ne lit la base sans API de requête.

  Il échoue sur l'ancienne version et réussit sur la nouvelle.
- **Vérification de l'installeur reconstruit** (2026-11-20 07:42, SHA-256 `60AD0A1A…CBB4CD`) :
  - `login.meta` et `setup.meta` sont désormais `postponed` (rendu reporté à la requête), sans HTML figé ni redirection ;
  - **essai isolé** du serveur embarqué, sur une **copie** de la base locale (port 3107, dossier temporaire supprimé ensuite) :
    - `/` redirige (307) vers `/login` ;
    - `/login` affiche le formulaire de connexion ;
    - `/setup` renvoie vers `/login`.

  L'installeur de 07:14 est archivé.
- **Base utilisée par l'application installée** : aucun changement. Elle continue d'ouvrir la base locale du poste, dans le dossier de données d'Electron. L'installeur ne contient aucune base.

## Risks

- **Mise à jour de Next.js** : tant que la version 16.4.3 est conservée, la commande `npm run build:electron` du dépôt échoue telle quelle à cause de l'alerte de sécurité. La mise à jour de Next.js reste à décider et à tester séparément.
- **Base de démonstration avec l'application installée** : l'application installée lit toujours `%APPDATA%\Facturier\data`. Utiliser la base de démonstration suppose donc de mettre d'abord à l'abri les données réelles (README du générateur). Aucun mode de démonstration séparé n'a été ajouté, à la demande de l'utilisateur.
- **Installeur non signé** : Windows affiche un avertissement SmartScreen à l'installation.

## Verification

- **Lecture seule d'une base neuve en version 12** : `settings.tenant_id` absente, ce qui confirme le défaut.
- **`tests/unit/m08-018-settings-tenant.test.ts`**, 3 tests réussis :
  - une base neuve reçoit la colonne ;
  - une base en version 12 avec paramètres la reçoit, rattachée à l'administrateur, et la migration est idempotente ;
  - la configuration initiale d'un poste neuf réussit.
- **Suites de migrations, d'intégrité et de restauration** : 39 tests sur 39.
- **Base de démonstration générée**, puis contrôlée en lecture seule :
  - version 13, intégrité OK ;
  - 8 factures `FAC-001/GM/2026` à `FAC-008/GM/2026` (payées, partielles, échue, avoir partiel, annulée, issue d'un devis converti) ;
  - 4 devis, dont un envoyé et prêt à être converti pendant la démonstration ;
  - montants fiscaux exacts (FAC-001 : 258 000 FCFA hors taxes, 332 239 FCFA TTC) ;
  - stock cohérent ;
  - auteurs identifiables dans le livre des comptes et le journal d'audit ;
  - aucune donnée sans organisation ;
  - **après le passage à la chronologie**, vérification indépendante en lecture seule :
    - zéro écart entre chaque trace (création, paiement, écriture, avoir, mouvement de stock, journal d'audit) et la date de son opération ;
    - journal d'audit étalé sur 30 journées ;
    - aucun horodatage du jour de génération, dans aucune table ;
    - chaque client créé avant son premier document ;
    - historique du stock de chaque article cohérent, quantités avant et après comprises.
- **Installeur** : il ne contient aucune base de données ni fichier `.env`, et son binaire SQLite est la version compilée pour Electron (empreinte différente de la version Node.js du dépôt).
