# ADR-0107: Publication et mises à jour du poste — construction reproductible, brouillon avant diffusion, base fermée avant l'installateur

## Status

Accepted

## Scope

- Area: Desktop (Electron, empaquetage, mises à jour), GitHub Actions
- Library or platform: Electron 42.11.2, electron-builder 25.1.8, electron-updater 6.8.9, Next.js 16.4.3, better-sqlite3, NSIS
- Installed version: voir ci-dessus (versions du dépôt au 29/12/2026)
- Related files:
  - `.github/workflows/release.yml`
  - `apps/desktop/package.json` (version, section `build`), `apps/desktop/electron-builder.yml` (non utilisé)
  - `apps/desktop/main/updater.js`, `apps/desktop/preload.js`, `apps/desktop/lib/app-update.ts`
  - `apps/desktop/components/layout/update-button.tsx`, `apps/desktop/components/update-restart-prompt.tsx`, `apps/desktop/components/features/settings/UpdateManager.tsx`
  - `apps/desktop/lib/db.ts`, `apps/desktop/next.config.mjs`, `apps/desktop/scripts/verify-standalone.js`
  - `apps/desktop/tests/unit/mises-a-jour-2026-12-29.test.ts`, `apps/desktop/tests/unit/components/update-button.test.tsx`

## Documentation Source

- Context7 source: `/electron-userland/electron-builder` (autoDownload, vérification SHA-512 et signature, release GitHub en brouillon, `stagingPercentage`, retrait d'une version défectueuse, motifs `files`)
- Official fallback source: code installé, `node_modules/app-builder-lib/out/util/config/load.js` (choix du fichier de configuration), `node_modules/electron-updater/out/BaseUpdater.js` et `NsisUpdater.js` (ordre installation puis fermeture), `node_modules/app-builder-lib/templates/nsis/include/allowOnlyOneInstallerInstance.nsh` (arrêt forcé de l'application)
- Date checked: 2026-12-29

## Context

Une version `v1.0.2` est publiée sur GitHub depuis septembre 2026, avec un installateur numéroté 1.0.0, donc aucune mise à jour n'a jamais été proposée. Avant la première vraie publication, la chaîne a été exécutée en entier dans une copie propre du dépôt. Défauts trouvés :

1. **Construction impossible sur une machine neuve.** Sans dossier `data/`, les processus de `next build` créaient et migraient la même base en même temps (« database is locked »).
2. **Empaquetage impossible avec les liens npm.** Les paquets `@workspace/*` sont des liens vers `packages/` ; electron-builder refuse un fichier hors du dossier de l'application (« must be under »).
3. **Application sans cloud.** Le workflow ne fournissait pas l'adresse Supabase, figée dans le code à la construction.
4. **Données embarquées.** L'installateur public de septembre contient des bases SQLite du poste de développement (données fictives).
5. **Message faux.** La boîte « Mise à jour disponible » annonçait un téléchargement qui ne démarrait pas (`autoDownload` désactivé, ADR-0020).
6. **Base interrompue.** `quitAndInstall()` lance l'installateur avant de fermer l'application, et celui-ci force l'arrêt après quelques secondes.
7. **Mauvais fichier de configuration.** L'ADR-0103 (D11) indiquait que `electron-builder.yml` prime. C'est l'inverse : il n'est lu que si `package.json` n'a pas de section `build`.

## Decision

- **Une seule configuration** : la section `build` de `package.json`. `electron-builder.yml` porte un avertissement.
- **Construction reproductible** : pendant `next build`, `lib/db.ts` ouvre une base en mémoire propre à chaque processus. `packages/**` est exclu du paquet, son code étant déjà compilé dans le serveur embarqué.
- **Contrôle avant empaquetage** : `verify-standalone.js` arrête la construction si une base ou un `.env` est présent, si un fichier indispensable manque ou, en publication, si l'adresse Supabase est absente.
- **Publication en deux temps** : le tag `vX.Y.Z` doit égaler la version de `package.json` ; le workflow dépose un **brouillon** ; seul le clic « Publish release » propose la mise à jour aux postes.
- **Un bouton visible, un seul clic** : « Mettre à jour » apparaît dans la barre du haut et sur l'écran de connexion dès qu'une version existe (vérification au démarrage, puis toutes les 6 heures). Le clic vaut accord (ADR-0020) : téléchargement, compte à rebours de 10 secondes, redémarrage et installation. Il remplace les boîtes de dialogue natives.
- **Aucune saisie perdue** : si un formulaire est modifié ou une fenêtre ouverte, rien ne redémarre tout seul. « Plus tard » laisse le bouton affiché.
- **Pas d'installation à la fermeture** (`autoInstallOnAppQuit` à `false`) : l'installateur efface l'ancien programme avant de copier le nouveau. Lors de l'essai, l'application est restée absente plusieurs minutes ; un ordinateur éteint juste après la fermeture se serait retrouvé sans Facturier. Seul le clic installe, avec un message demandant de ne pas éteindre.
- **État tenu par le processus principal** : la vérification du démarrage se termine avant le chargement de l'écran, et celui-ci est rechargé à chaque connexion. L'écran relit l'état par `updater:state`. Un échec de vérification en arrière-plan n'affiche rien.
- **Base fermée d'abord** : le serveur local est arrêté proprement (point de contrôle WAL) avant le lancement de l'installateur. Si l'installateur téléchargé a disparu, l'application continue et demande un nouveau téléchargement.
- **Numérotation** : la prochaine version est 1.1.0, supérieure au tag 1.0.2 et aux postes installés en 1.0.0.

## Alternatives Considered

- Supprimer `electron-builder.yml` : à faire plus tard ; l'avertissement suffit et ne retire rien.
- Téléchargement automatique : écarté par l'ADR-0020 (connexions lentes en journée de facturation).
- Déplacer les dépendances compilées par Next vers `devDependencies` pour alléger l'installateur : utile, mais modifie la recompilation de better-sqlite3 ; à traiter séparément.

## Risks

- **Installateur non signé** : Windows SmartScreen avertit à la première installation, et l'application vérifie l'empreinte SHA-512 mais pas l'éditeur. Un accès au compte GitHub permettrait de diffuser une fausse version : double authentification indispensable, certificat de signature à prévoir.
- **Pas de retour arrière automatique** : une version défectueuse se corrige par une version au numéro supérieur, jamais en remettant l'ancienne.
- **Dépôt public obligatoire** : si le dépôt devient privé, les postes ne trouvent plus les mises à jour.
- **Ordre de déploiement** : migrations Supabase, puis Hub, puis poste. Une migration Supabase doit rester compatible avec les postes pas encore à jour.

## Verification

- Command: `npm run quality:decisions`
- Test: `npx vitest run tests/unit/mises-a-jour-2026-12-29.test.ts tests/unit/phase3-packaging-autoupdater.test.ts tests/unit/packaging-main-process-files.test.ts tests/unit/packaging-standalone-tracing.test.ts`
- Manual check: essai complet le 29/12/2026 avec une application de test séparée (autre identifiant, autre dossier de données, serveur de mises à jour local), construite dans une copie propre par le script de publication :
  - base du schéma 0 (installateur de septembre) migrée au schéma 15 au premier démarrage : mêmes nombres de factures, clients et paiements, mêmes totaux ;
  - serveur de mises à jour éteint : l'application démarre et fonctionne, message lisible dans Paramètres ;
  - installateur altéré de six octets : refusé, rien n'est installé ;
  - 1.1.0 vers 1.2.0 depuis Paramètres : base refermée proprement avant l'installateur, relance automatique environ 80 s après le clic, données identiques ;
  - désinstallation : les données restent dans le dossier du profil Windows.
- Manual check (bouton) : même application de test, 1.1.0 vers 1.2.0 par un seul clic, lancée hors de l'outil de pilotage : compte à rebours, base refermée, installation, réouverture automatique, données identiques. Environ 80 s le matin, plus de 4 minutes l'après-midi sur un disque très sollicité. Avec un devis en cours de saisie, rien ne redémarre. Après « Plus tard » puis fermeture, rien ne s'installe ; à la réouverture, le fichier déjà téléchargé est réutilisé en une seconde et l'application se rouvre en 1.2.0 au bout de 74 s.
- Non vérifié : exécution sur GitHub Actions (compte bloqué pour un motif de facturation en septembre 2026), téléchargement depuis une vraie release GitHub, installateur compressé, relance si Windows bloque l'installateur.
