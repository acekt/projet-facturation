# 12 — Infrastructure, configuration et DevOps

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).
>
> **Aucune construction, aucun paquet ni aucune publication n'a été lancé pendant cet audit.** On distingue trois niveaux pour chaque mécanisme : **configuré**, **testé** (historique) et **réellement utilisé**.

## 1. Cycle réel, de la conception à l'exploitation

```mermaid
flowchart LR
  DEV["Développement<br/>next dev --webpack + electron ."] --> CHK["Vérifications<br/>vitest (unit), tsc, quality:decisions<br/>à la main, sous PowerShell"]
  CHK --> BLD["Construction<br/>npm run build:electron"]
  BLD --> PKG["Paquet<br/>electron-builder NSIS x64"]
  PKG --> DIST["Distribution<br/>configuré : GitHub Releases<br/>observé : fichier .exe copié à la main"]
  DIST --> INST["Installation<br/>%LOCALAPPDATA%/Programs + %APPDATA%/Facturier"]
  INST --> UPD["Mise à jour<br/>electron-updater (GitHub)"]
  UPD --> RUN["Exploitation<br/>main.log, sauvegardes quotidiennes"]
```

| Étape | Configuré | Testé (historique) | Réellement utilisé |
|---|---|---|---|
| Vérifications | Scripts `test`, `typecheck`, `quality:decisions` | Oui, à la main, en dernier le 24/11 ([11](11-TESTING-QUALITY-AUDIT.md)) | Oui, à la main |
| CI | `.github/workflows/release.yml`, déclenchée par un tag `v*` ou à la main | Pas de trace d'exécution dans le dépôt | **NON VÉRIFIÉ.** Un seul tag, `v1.0.2`, dont l'exécution est inconnue |
| Construction | `build:electron`, qui enchaîne : `rebuild:node`, `next build --webpack`, `rebuild:electron`, `sync-sqlite`, `patch-standalone`, `prepare-standalone`, `generate-icons` | Missions 08 et 09 : constructions réussies **dans une copie isolée** du dépôt (`Downloads\facturier-build`), avec un script hors dépôt | Oui, hors CI |
| Paquet | `electron-builder.yml` **et** bloc `build` de `apps/desktop/package.json` | Installeur produit le 24/11 (rapports des missions 08 et 09) | Oui |
| Distribution | `publish: github` (dépôt GitHub du projet, nom masqué ici) dans `package.json` ; `# publish: null` dans le yml | — | Installeur copié manuellement dans un dossier de livraison (historique) |
| Mise à jour automatique | `main/updater.js` : vérification au démarrage, téléchargement à la demande | Tests statiques `phase3-packaging-autoupdater` | **NON VÉRIFIÉ** : aucune version publiée constatée |

## 2. Construction et paquet

**Next.js** (`apps/desktop/next.config.mjs` [LOCAL-MODIFIÉ]) :
- `output: 'standalone'`, `cacheComponents: true`, `partialPrefetching`.
- `serverExternalPackages: ['better-sqlite3', '@react-pdf/renderer', 'nodemailer']`.
- `outputFileTracingExcludes` à motifs ancrés (correctif M08-020). **Le dossier `data/` n'y est pas exclu.**
  - Un ancien build (`release/win-unpacked/.../standalone/data/`) contient justement des bases SQLite ([DAT-08](21-EVIDENCE-REGISTER.md)).
  - Qu'un build actuel embarque `apps/desktop/data` est une **SUPPOSITION** : le traçage de Next inclut les fichiers référencés par le code, et `lib/db.ts` référence `data/`. À vérifier en inspectant un paquet.

**`scripts/prepare-standalone.js`** [HEAD] copie `public/` et `.next/` (static, server) dans le standalone. **`patch-standalone`** réécrit `process.chdir(__dirname)` dans `server.js` (modification d'un fichier généré).

**Deux configurations electron-builder contradictoires ([DEV-02](21-EVIDENCE-REGISTER.md)) :**

| Clé | `electron-builder.yml` [HEAD] | `package.json` → `build` [LOCAL-MODIFIÉ] |
|---|---|---|
| `nsis.oneClick` | `false` (choix du dossier d'installation) | `true` |
| `publish` | `null`, en commentaire | `github` |
| `extraResources` | `.next/standalone` → `standalone` | 1 entrée |
| Signature | aucune | aucune |

Laquelle s'applique dépend de la règle de priorité d'electron-builder : statut CONTRADICTOIRE, à trancher.

**Signature de code.** Aucune n'est configurée ([SEC-22](21-EVIDENCE-REGISTER.md)).

**Version.** `apps/desktop/package.json` indique **1.0.0** ; le seul tag Git est **v1.0.2** ([DEV-04](21-EVIDENCE-REGISTER.md)). Statut : CONTRADICTOIRE.

## 3. CI/CD : `.github/workflows/release.yml` [HEAD]

| Job | Étapes | Remarques |
|---|---|---|
| `verify` (windows-latest, Node 24) | `npm ci`, `npm run typecheck`, `npm test` (turbo : desktop **et** Hub), `npm run quality:decisions` | `npm test` exécute `tests/unit/**`, **dont la suite d'isolation volontairement rouge**. Le job échouerait tant que F1 à F6 ne sont pas corrigées. Ce blocage des publications est une INTERPRÉTATION ([DEV-01](21-EVIDENCE-REGISTER.md)) |
| `release` (dépend de `verify`) | `npm ci`, `npm run build:electron`, `npx electron-builder --win --publish always` avec `GH_TOKEN` | Pas de signature ; pas d'E2E ; pas de mise en cache des binaires natifs |

**Absents** : CI sur les pull requests, lint, tests du Hub sur les PR, déploiement du Hub, déploiement des migrations Supabase. Statut : ABSENT (aucun autre workflow).

## 4. Configuration et environnements

- **Variables d'environnement** : voir [05](05-TECHNOLOGY-INVENTORY.md) §6. Les fichiers `.env.local` sont ignorés par Git (`.gitignore:10`, `apps/web-hub/.gitignore:34`) ; leur contenu n'a pas été lu.
- **En production, le desktop n'utilise pas de `.env`** pour ses secrets de session : ils sont générés dans `secrets.json`.
  - Les clés Supabase `NEXT_PUBLIC_*` sont intégrées **au moment de la construction**.
  - L'installeur hérite donc des valeurs du `.env.local` présent sur la machine de construction. Statut : SUPPOSITION fondée sur le fonctionnement de Next.
- **Fichiers de réglage du poste**, dans `%APPDATA%\Facturier` (constatés par leurs métadonnées seulement) :
  - `secrets.json` (193 octets) ;
  - `main.log` (environ 300 Ko) ;
  - `data/database.sqlite` (environ 3,3 Mo) ;
  - pas de `cloud-sync.json`, donc Cloud désactivé.
- **Dossier `standalone/`** dans `%APPDATA%\Facturier` (plusieurs milliers de fichiers d'un serveur Next). Le code actuel (`resolveStandaloneServer`, `main/server.js:94-121`) cherche le serveur dans `resources/` ou `.next/`, **pas dans `userData`**. Ce dossier vient probablement d'une version antérieure. Statut : NON VÉRIFIÉ ([DEV-07](21-EVIDENCE-REGISTER.md)).

## 5. Hébergement et services cloud

| Élément | Constat | Statut |
|---|---|---|
| Hub web | Aucun fichier de déploiement (`vercel.json`, Dockerfile…). `docs/ARCHITECTURE.md` parle de Vercel | NON VÉRIFIÉ |
| Supabase | Projet référencé par les variables d'environnement ; URL codée en dur en repli dans `web-hub/src/utils/supabase/admin.ts` ; nature (dev ou production) indéterminée (D3) | NON VÉRIFIÉ |
| Docker | Absent | ABSENT |
| Monitoring et alertes | Côté métier : moteur d'alertes du Hub (`hub_evaluate_alerts`, `alert_rules`) et télémétrie des postes. Aucun monitoring technique (APM, alertes d'erreurs) | PARTIELLEMENT CONFIRMÉ |
| Journaux | `main.log` (Electron et sortie de Next), sans rotation ; `lib/logger.ts` | CONFIRMÉ |

## 6. Gestion des versions et publication

- **Versions** : un tag (`v1.0.2`), version 1.0.0 dans `package.json`. Aucun `CHANGELOG`.
- **Branches** : `main` est la branche de référence. Les 155 branches distantes sont surtout des rapports d'audit automatiques (`*-audit-report-*`, `jules-*`). Voir [16](16-GIT-PROJECT-HISTORY.md).
- **Code non commité** : tout le travail depuis le 09/11 est local. Une construction depuis la CI ne contiendrait **aucune** des corrections des missions 06, 08 et 09.
