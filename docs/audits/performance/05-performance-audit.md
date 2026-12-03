# Mission 05 — Audit des performances, de la qualité technique et plan d'optimisation

- **Date** : 17 novembre 2026
- **Périmètre** : arbre de travail de `main` (`cabf247` + 153 fichiers modifiés et 47 non suivis, non commités), laboratoire Supabase local
- **Nature** : audit et mesures, **aucune correction** pendant la mission
- **Documents associés** :
  - [05-benchmarks.md](05-benchmarks.md) : toutes les mesures et commandes ;
  - [05-optimization-roadmap.md](05-optimization-roadmap.md) : fiches détaillées des recommandations et ordre des missions.

Chaque chiffre est qualifié : **mesuré** (exécution réelle, résultat archivé dans [`data/`](data/)), **estimé** (calcul à partir du code ou de mesures partielles), **indisponible** (non mesurable dans cet environnement, raison indiquée).

---

## 1. Résumé exécutif

**Verdict : RISQUE ÉLEVÉ** (justification au §21). Le verdict tient surtout à la cohérence des données, plus qu'aux performances brutes.

Constats principaux :

1. **Risque de perte de données comptables (P0).** Le code de synchronisation de l'arbre de travail (non commité) supprime **physiquement** des factures, leurs lignes, **paiements**, **écritures du livre des comptes** et **journaux d'audit**, sans filtre de tenant, et remet la numérotation 2026 à 65.
   - Ces routines s'exécutent à **chaque** synchronisation, toutes les 5 minutes.
   - Deux installations de la même entreprise qui numérotent la même facture hors ligne suffisent pour qu'une vente réelle et ses paiements disparaissent silencieusement (enchaînement démontré par le code, §12).
2. **Sauvegardes incomplètes (P0).**
   - La sauvegarde journalière copie le fichier SQLite **sans son journal WAL**, alors que le serveur est arrêté par `taskkill /F`, qui empêche le point de contrôle WAL. Une sauvegarde peut donc manquer les dernières transactions.
   - En développement, elle sauvegarde une base que l'application n'utilise plus depuis le 10 novembre.
3. **Lecture qui écrit (P0).** Chaque lecture de la liste des factures (`InvoiceRepository.findAll`) parcourt toutes les factures, sans filtre de tenant. Elle **insère des lignes de facture fabriquées** dans les factures qui n'en ont pas (code non commité).
4. **Le chargement de connexion ne passe pas à l'échelle (P1, mesuré).** `getInitialAppBootstrap` charge toutes les données en une seule action serveur :

   | Volume | p50 | Données renvoyées |
   |---|---|---|
   | 300 factures | 78 ms | 0,8 Mo |
   | 5 000 factures | 1,0 à 1,3 s (p95 jusqu'à 8 s) | 12,8 Mo |
   | 25 000 factures | **7,9 à 10,7 s** (max 13 s) | **62,8 Mo** de JSON |

5. **RLS évaluée ligne par ligne côté cloud (P1, mesuré sur le laboratoire).** La requête de synchronisation est **10 à 16 fois plus lente** avec la RLS active :

   | Mesure (50 000 factures du tenant) | Sans RLS | Avec RLS |
   |---|---|---|
   | Page de 1 000 lignes | 25 ms | 413 ms |
   | Comptage sur 100 000 lignes, RLS seule | 15 ms | 10,8 s |

   L'isolation, elle, est correcte.
6. **Écart d'arrondi fiscal de 1 XAF (P1, mesuré).** 377 factures sur 200 000 (0,19 %) ont un total inférieur de 1 XAF au calcul exact.
   - Cause : `Math.round(quantité × prix)` en virgule flottante, sur les quantités décimales.
   - Les taxes (TVA, TPS, CSS) sont exactes : 0 écart sur 6 millions de cas.
7. **Environnement de développement instable (P1, mesuré sur les journaux).** Sur 122 sessions de développement, la fenêtre devient visible en **42 s** au p50 et en **146 s** au p95.
   - On compte **10 pertes du serveur Next** et **13 plantages du renderer par manque de mémoire**.
   - Le serveur de développement atteint **2,2 Go** pour un plafond de 2,56 Go, sur une machine de 7,7 Go de RAM saturée.
   - La cause des pertes du 17 novembre **ne peut pas être établie** avec les éléments disponibles. Un protocole de reproduction est proposé au §8.
8. **Exigences non implémentées.**
   - La limite de **14 jours hors ligne n'est appliquée nulle part** : `last_sync_at` est écrit mais jamais lu.
   - Le **livre des comptes et les stocks ne sont pas synchronisés**, alors qu'une entreprise peut avoir plusieurs installations.
   - **PowerSync n'est plus utilisé** : la synchronisation est un service maison.

Points sains, mesurés :
- lecture d'une facture en 0,5 à 1,8 ms ;
- vérification de session en 0,5 ms ;
- mémoire stable sur 3 000 appels répétés ;
- cache de requêtes SQL borné ;
- seulement 2 petits cycles d'import ;
- Electron correctement cloisonné (`contextIsolation`, `sandbox`) ;
- calcul fiscal très rapide (0,08 ms pour 10 000 lignes) ;
- isolation multi-tenant cloud vérifiée sur le laboratoire.

---

## 2. Architecture observée

```
apps/desktop (Electron 42.11.2 + Next.js 16.4.3 webpack, React 19.2, better-sqlite3 12)
│
├─ Processus principal Electron : main.js + main/{server,window,ipc,backup,updater,secrets,logging}.js
│   ├─ dev  : recherche un `next dev` existant (ports 3000…), sonde /api/health, splash, rechargements (5 tentatives)
│   ├─ prod : lance .next/standalone/server.js (processus enfant), arrêt par taskkill /T /F
│   ├─ sauvegarde journalière : copie synchrone du fichier .sqlite au démarrage
│   └─ 14 canaux IPC (ipcMain.handle), aucun sendSync ; contextIsolation, sandbox, nodeIntegration=false
│
├─ Renderer (Next.js App Router) : 3 routes seulement (/ , /login, /setup)
│   ├─ "/" = ProtectedAppShell : 14 modules chargés par next/dynamic (ssr:false), navigation par état local
│   ├─ store Zustand global (lib/store.ts, importé par 60 fichiers) — reçoit TOUTES les données au login
│   └─ CloudSyncRunner (dans Providers, donc aussi sur /login) : sync 8 s après connexion puis toutes les 5 min
│
├─ Serveur Next (Node) : 71 Server Actions (19 fichiers) + 1 route API (/api/health)
│   ├─ lib/db.ts : UNE connexion SQLite (WAL, synchronous=NORMAL, busy 5 s), cache de requêtes illimité, Proxy
│   ├─ lib/repositories (8), lib/services (9), lib/api (tenant, auth HMAC, licence, numérotation…)
│   ├─ lib/sync/CloudSyncService.ts : push (lots de 200) / pull (pages de 1 000, curseur composite) / LWW
│   └─ app/actions/ai-copilot.actions.ts : contexte SQL + appel Gemini/OpenAI (fetch, 15 s × 4 tentatives × 4 modèles, plafond 30 s)
│
└─ Cloud : Supabase (PostgreSQL 17) — 11 tables synchronisées, RLS « tenant_isolation » sur chacune
apps/web-hub (Next.js 16.4.3) : console d'administration plateforme
packages/database : moteur fiscal (calculateFiscalCascade, computeTotals) + types ; packages/ui : composants
```

Écarts entre la description du projet et le dépôt réel :

| Indication du projet | Réalité observée |
|---|---|
| PowerSync dans la synchronisation | Absent du code : la seule trace est un commentaire dans `lib/auth/supabaseSession.ts`. La synchronisation est `CloudSyncService` (supabase-js). |
| Synchronisation complète local ↔ cloud | 11 tables. `ledger_entries`, `stock_movements`, les quantités de stock (`services.stockQuantity`), `users` et `sequences` **ne sont pas synchronisés**. |
| Hors ligne jusqu'à 14 jours | **Aucune règle trouvée.** `last_sync_at` et `license:last_checked_at` sont écrits mais jamais lus. Seule existe une grâce de 7 jours après l'expiration de la licence. |
| Soft delete obligatoire | Suppressions physiques dans la synchronisation (factures, lignes, paiements, écritures, audit) et dans les tombstones. |
| Schéma SQLite unique | Il diverge entre une installation neuve et une installation mise à jour (§10). |

Structure du code (mesuré) :
- **Volume** : 63 000 lignes TS/TSX/JS environ (hors scripts et tests), dont `components` 28 453, `lib` 12 703, `app` 8 095 et `main` 1 615.
- **Plus gros fichiers** : `ai-copilot.actions.ts` (1 395 lignes), `DataExportModal.tsx` (1 150), `admin.tsx` (893), `CloudSyncService.ts` (884), `MetricsRepository.ts` (879).
- **Graphe d'import** : 211 fichiers et 718 arêtes. On trouve seulement **2 cycles**, chacun de 2 fichiers : `InvoiceRepository` ↔ `InvoiceService` et `CloudSyncService` ↔ `TelemetryReporter`. Aucun couplage circulaire préoccupant.

---

## 3. Méthodologie

1. **Cartographie** : lecture du code, des configurations, des manifestes et de la documentation Next.js installée (`node_modules/next/dist/docs/`, Context7 non disponible dans la session).
2. **Journaux réels** :
   - `%APPDATA%/Facturier/main.log` : 2 418 lignes, 174 sessions du 13 août au 17 novembre, analysées par script ;
   - `.next/dev/logs/next-development.log` : session en cours ;
   - journaux d'événements Windows.
3. **Base réelle de développement** : ouverte en **lecture seule**, pour le schéma, les index et les volumes.
4. **Banc isolé** : vraies Server Actions appelées directement, via le vrai `lib/db.ts` pointé sur une **base temporaire** (`TEST_DB_PATH`), et 3 volumes synthétiques déterministes :

   | Niveau | Clients | Factures | Lignes de facture | Écritures du livre | Taille |
   |---|---|---|---|---|---|
   | S | 50 | 300 | 1 218 | 514 | 2,6 Mo |
   | M | 500 | 5 000 | 25 123 | 8 492 | 41 Mo |
   | L | 3 000 | 25 000 | 124 992 | 42 566 | 202 Mo |

   Pour chaque mesure : percentiles p50, p90, p95 et p99, maximum, débit, CPU, variation de mémoire et taille JSON.
5. **Plans d'exécution** : `EXPLAIN QUERY PLAN` sur **toutes** les requêtes réellement exécutées par le banc (96 à 103 requêtes, collectées depuis le cache de requêtes).
6. **Variante « installation mise à jour »** : même base M sans les 7 index factures absents de la base de développement.
7. **PostgreSQL** :
   - catalogue en lecture seule ;
   - `EXPLAIN ANALYZE` dans **une transaction annulée par ROLLBACK** sur le laboratoire local (2 × 50 000 factures), en comparant `postgres` (RLS contournée) et `authenticated` (RLS active) ;
   - absence de résidus vérifiée.
8. **Moteur fiscal** : comparaison du calcul actuel avec une référence en arithmétique entière exacte (BigInt). Bancs : 6 millions de bases de taxe, 600 000 lignes et 200 000 factures.
9. **Copilot** : coût local mesuré avec un **fournisseur simulé** (`fetch` intercepté), soit zéro appel réseau et zéro coût.
10. **Qualité** :
    - suite unitaire complète ;
    - tests de performance et de synchronisation existants jamais exécutés par `npm test` ;
    - `npm audit`, `npm ls`, métriques de code ;
    - build de production existant du 13 novembre (lecture seule).

---

## 4. Environnement de test

| Élément | Valeur |
|---|---|
| Machine | Intel Core i5-13420H (8 cœurs / 12 threads), **7,7 Go de RAM**, SSD NVMe, Windows 11 Pro 26300, plan « Équilibré », sur batterie (76 %) |
| Pression mémoire | **0,01 à 0,8 Go de RAM libre** pendant l'audit. Environ 17 Go de mémoire privée engagée, dont Firefox 3,6 Go, Antigravity 3,3 Go, Node 3,0 Go, WSL/Docker 2,0 Go, Claude 1,8 Go. **Pagination intense** : les latences mesurées sont pessimistes et instables. |
| Logiciels | Node 24.12.0, npm 11.15.0, Next.js 16.4.3 (webpack), Electron 42.11.2, better-sqlite3 12, Vitest 4.1.11, PostgreSQL 17.11 (laboratoire Docker) |
| Processus actifs | `next dev` (depuis 18:08 UTC) et Electron dev (depuis 21:20 UTC), lancés par l'utilisateur et **laissés intacts** |
| Arbre de travail | `main` à `cabf247` + 153 fichiers modifiés et 47 non suivis. Il inclut les modifications de la session précédente : navigation sans animation de sortie, préchargement des modules, déconnexion bornée à 2 s, ADR-0088. Ces modifications ne touchent que le frontend et ne participent pas aux mesures backend. |
| Production | **Non utilisée.** Aucune connexion à une base distante. |

---

## 5. Résultats des tests (synthèse)

Toutes les mesures sont détaillées dans [05-benchmarks.md](05-benchmarks.md).

**Suite unitaire complète** (mesuré) : **512 tests, 483 réussis, 29 échoués**, en 470 s.
- 26 échecs sont les tests rouges **volontaires** de la mission sécurité : F1, F2, F4, F5 et F6 ne sont pas encore corrigés.
- 3 échecs étaient **déjà présents** : `continuous-audit-ui-rbac-security`, `generic-placeholders` et `settings-validation`.
- Aucun nouvel échec.

**Tests existants hors `npm test`** (mesuré) : 7 sur 7 réussis.
- `sync-two-devices` : 1 500 lignes en 79 ms. **Ce test ne fait pas tourner le code de production** : il réimplémente push et pull et n'importe que `parseCursor`.
- `batch-inserts` et `computeTotals.bench` réussissent aussi.

**Banc backend** (mesuré) : S en 7 sur 7, M en 7 sur 7, L en 3 sur 3 (lectures, recherche et plans seulement, à cause de la pression mémoire). **Aucun échec fonctionnel** sur plus de 7 000 appels.

**Tests non exécutés** :
- **E2E Playwright** : il faut lancer l'application, et la machine est saturée.
- **Build de production neuf** : cela modifierait `.next`, utilisé par le serveur de développement en cours.
- **Synchronisation réelle de bout en bout** : le laboratoire n'expose ni PostgREST ni Kong, et les démarrer modifierait l'infrastructure.
- **Core Web Vitals.**
- **Charge HTTP.**

Voir le §20.

---

## 6. Tableau des métriques de référence (Phase K)

**Confiance** : H = mesuré et répété ; M = mesuré une fois, ou sous forte pression mémoire ; B = estimé.

Les objectifs sont des **propositions** pour une application de gestion sur poste de travail. Ce ne sont pas des normes existantes du projet.

| Indicateur | Valeur observée | Conditions | Conf. | Problème | Objectif proposé | Validation |
|---|---|---|---|---|---|---|
| Connexion → données prêtes (serveur) | S : p50 78 ms<br>M : p50 1,0 à 1,3 s, p95 1,1 à 8,0 s<br>L : p50 7,9 à 10,7 s | Banc, appel direct | M | Tout est chargé d'un coup | M : p95 ≤ 500 ms<br>L : p95 ≤ 1 s | Banc audit-05, niveaux M et L |
| Charge JSON de connexion | 0,76 / 12,8 / **62,8 Mo** (S/M/L) | Banc | H | Croît avec l'historique | ≤ 1 Mo, quel que soit le volume | Banc (taille JSON) |
| Blocage de la boucle Node pendant la connexion | S : 6 ms<br>M : **497 ms** | `monitorEventLoopDelay` | M | Bloque `/api/health` et les autres requêtes | ≤ 50 ms | Banc |
| Liste des factures (`getInvoices`) | S : 19 ms<br>M : 223 à 252 ms, p99 1,0 s<br>L : 2,0 à 6,4 s, 37,7 Mo | Banc | M | Liste complète, lignes et paiements en JSON | Page de 50 : p95 ≤ 50 ms à L | Banc |
| Tableau de bord, une période | S : 8 à 13 ms<br>M : 108 à 176 ms<br>L : 1,3 à 2,8 s | Banc | M | 4 périodes calculées au login | ≤ 200 ms à L, et une seule période au login | Banc + équivalence des KPI |
| Lecture d'une facture | 0,5 / 0,9 / 1,4 à 1,8 ms (p50) | Banc | H | — | Maintenir | Banc |
| Création d'un devis (5 lignes) | S : p50 3,4 ms<br>M : p50 28 ms, p95 301 ms, p99 483 ms | Base temporaire | M | Variance (WAL, pression mémoire) | p95 ≤ 100 ms | Banc |
| Connexion (bcrypt coût 10) | p50 124 à 176 ms | Banc | H | Coût voulu (sécurité) | Maintenir | — |
| Recherche clients (navigateur) | 3 000 clients : filtre p95 5,5 à 8,1 ms, tri complet p95 55 à 83 ms | Prédicat exact de l'écran | H | — | ≤ 16 ms par frappe : vérifier le tri | Banc |
| Livre des comptes, mois courant | 2,5 / 38 à 44 / 315 à 323 ms | Banc | M | Tri temporaire | ≤ 100 ms à L | Banc + plans |
| Journal d'audit, page 1 | 3 / 31 à 35 / 343 à 358 ms | Banc | M | `ORDER BY datetime(replace(...))` | ≤ 50 ms à L | Banc + plans |
| Pull cloud, page de 1 000 | 25 ms sans RLS / **413 ms** avec RLS | Laboratoire, 50 000 factures du tenant | H | RLS appelée ligne par ligne | ≤ 50 ms avec RLS | `EXPLAIN ANALYZE` + pgTAP 151/151 |
| Arrondi des lignes | 1 747 écarts sur 600 000 (0,29 %) | Quantités à 2 décimales | H | Virgule flottante | 0 écart | Test d'équivalence exacte |
| Total des factures | 377 écarts de 1 XAF sur 200 000 | Factures aléatoires | H | Hérité de l'arrondi des lignes | 0 écart | Idem |
| Démarrage dev → fenêtre visible | p50 42 s, p90 73 s, p95 146 s, max 189 s | 122 sessions réelles, `main.log` | H | Compilation à la demande, pression mémoire | p95 ≤ 30 s (dev) | Script `analyze-electron-log.mjs` |
| Démarrage prod → serveur prêt | p50 1,7 s, p90 28,6 s | 52 sessions, Next 15 et 16.3, dernière le 23 octobre | M | Ancien code ; fenêtre visible non journalisée | Fenêtre visible p95 ≤ 5 s | **Indisponible** : instrumenter |
| Pertes du serveur dev / OOM du renderer | 10 abandons ; 13 OOM (dont 0 depuis le 2 novembre) | `main.log` | H | Instabilité | 0 | Protocole §8 |
| Mémoire, serveur dev | 2,0 à 2,2 Go privés, plafond 2,56 Go | Processus en cours | H | Proche du plafond | ≤ 1,5 Go | Échantillonnage |
| Mémoire, renderer Electron | 340 à 360 Mo (+ GPU 137 à 157, main 72 à 75) | Session en cours (petite base) | M | Croîtra avec le store | À mesurer à M et L | Protocole §7 |
| Copilot, temps local | M : p50 138 ms<br>L : p50 1,23 s | Fournisseur simulé | H | Contexte proportionnel au volume | ≤ 300 ms à L | Banc |
| Copilot, requête envoyée | M : 18,6 Ko (≈ 4 800 tokens)<br>L : 45,5 Ko (≈ 11 700 tokens) | Idem | H (taille), B (tokens) | Coût et latence du fournisseur | ≤ 20 Ko | Banc |
| Copilot, attente maximale | ≈ 45 s (30 s de plafond + 1 tentative en vol) | Lecture du code | B | Bloque la file des actions serveur | ≤ 15 s, et sans bloquer l'interface | Test avec `fetch` lent simulé |
| JS client | 4,59 Mo en 65 fichiers ; module principal 733 Ko ; noyau 443 Ko | Build du 13 novembre (ancien) | M | Code ancien de 4 jours | Mesurer après un build neuf | Build + analyse |
| Core Web Vitals (LCP, INP, CLS) | **Indisponible** | — | — | Pas d'instrumentation | LCP ≤ 2,5 s ; INP ≤ 200 ms | Protocole §7 |
| Vulnérabilités | 40 (1 critique, 26 hautes, 13 modérées) | `npm audit` | H | Surtout la chaîne de build | 0 haute à l'exécution | `npm audit --omit=dev` |

---

## 7. Analyse frontend

**Mesuré** :

1. **Chargement initial fondé sur un store global complet.**
   - Au login, `DataSync` appelle `getInitialAppBootstrap`, qui renvoie toutes les listes : clients, services, devis, factures avec lignes et paiements en JSON, paiements, avoirs, stock, 4 périodes de tableau de bord, livre du mois, utilisateurs, audit.
   - Au niveau L, cela représente **62,8 Mo** à sérialiser (Flight), transférer, analyser et conserver dans le store.
   - Le renderer a déjà planté 13 fois par manque de mémoire, alors que les données réelles sont petites. Le comportement aux niveaux M et L côté renderer n'a pas pu être mesuré (indisponible, §20).
2. **Écrans.**
   - Les listes lisent le store : aucun appel au changement de module.
   - Le livre, le stock, les utilisateurs, l'audit et le tableau de bord appellent des actions serveur au montage. Ces actions passent dans la **file séquentielle des Server Actions** de Next (documentation `server-actions.md`) : une synchronisation ou un appel Copilot en cours les retarde.
3. **Recherche clients**, filtrage dans le navigateur avec temporisation et pagination, sur 3 000 clients :
   - filtre : p95 de 5,5 à 8,1 ms ;
   - tri alphabétique `localeCompare('fr')` : p95 de 55 à 83 ms.

   C'est acceptable. Un `Intl.Collator` réutilisé réduirait le tri (P3).
4. **Listes.** Aucune virtualisation, mais 11 écrans paginent côté client. La pagination limite le DOM. **La virtualisation n'est pas recommandée** à ce stade.
5. **Bundle** (build du 13 novembre, ancien, à refaire) :
   - noyau partagé : 443 Ko ;
   - module de la page `/` : 733 Ko (le shell importe statiquement Sidebar, TopBar, CommandMenu, le tiroir Copilot et le tableau de bord) ;
   - morceau recharts : 456 Ko, référencé par `/` ;
   - supabase-js : 180 Ko, dans le lot partagé, puisque `CloudSyncRunner` est monté dans `Providers` et donc aussi sur `/login` ;
   - react-pdf : 640 Ko, chargé à la demande.

   Les manifestes ne permettent pas de distinguer ce qui est réellement chargé au démarrage de ce qui est seulement référencé (**à mesurer**).
6. **React** :
   - 83 `useEffect`, 84 `useMemo`, 23 `useCallback`, aucun `memo` ;
   - 16 `addEventListener` et 16 `removeEventListener` (équilibrés), 3 `setInterval` et 3 `clearInterval` ;
   - React Compiler installé (`babel-plugin-react-compiler`) mais **non activé**.

   Aucun re-rendu excessif n'a été **mesuré** : non instrumenté.

**Core Web Vitals.**
- Dans Electron, LCP mesure l'affichage du shell après chargement local. Il est pertinent au démarrage et à la reconnexion.
- INP mesure la réactivité aux saisies, dans les éditeurs de factures et la recherche. C'est la métrique la plus utile ici.
- CLS est peu pertinent : l'interface est fixe.
- Aucune de ces métriques n'est mesurée aujourd'hui.

**Protocole proposé** :
1. Faire un build de production.
2. Lancer Electron via Playwright (`_electron.launch`).
3. Injecter `web-vitals` (`onLCP`, `onINP`, `onCLS`) et la Performance Timeline (navigation entre les 14 modules, ouverture d'un éditeur, saisie de 20 caractères).
4. Exécuter sur les bases S, M et L, sur une machine sans pression mémoire.
5. Prendre la médiane de 5 exécutions.

---

## 8. Analyse Electron et démarrage

**Démarrages réels** (mesuré, 174 sessions entre le 13 août et le 17 novembre) :

| Mode | Indicateur | n | p50 | p90 | p95 | max |
|---|---|---|---|---|---|---|
| dev | Démarrage → fenêtre visible | 58 | 42,1 s | 72,9 s | 145,6 s | 189,4 s |
| dev | Démarrage → React prêt | 30 | 42,1 s | 143,9 s | 163,0 s | 189,4 s |
| dev | Santé, serveur déjà démarré (« chaud ») | 45 | 0,08 s | 0,34 s | 0,50 s | 0,97 s |
| dev | Santé, serveur en compilation (« froid ») | 56 | 5,4 s | 24,2 s | 38,5 s | 42,4 s |
| prod | Démarrage → serveur prêt | 42 | 1,7 s | 28,6 s | 29,6 s | 53,0 s |

- En production, les marqueurs d'interface (fenêtre visible, React prêt) **ne sont pas journalisés** : le temps jusqu'à l'interface utilisable est **indisponible**.
- La dernière session de production date du 23 octobre (Next 16.3.4). Le code de production actuel n'a **jamais été mesuré** au démarrage.

**Mémoire** (mesuré, session en cours sur une petite base) :
- serveur de développement : de 2 020 à **2 196 Mo** privés, puis stable à 2 182 Mo après 282 min, pour un plafond de 2 560 Mo (`--max-old-space-size`) ;
- renderer : 340 à 360 Mo ;
- GPU : 137 à 157 Mo ;
- processus principal : 72 à 75 Mo.

**Incidents dans les journaux** (mesuré) :
- **13 plantages du renderer par manque de mémoire**, en rafales de relances automatiques : 4 le 30 octobre et 9 le 2 novembre. Aucun depuis la désactivation du cache webpack et l'option `--max-old-space-size=4096` du renderer (commit `5a798c3`).
- **10 abandons après 5 rechargements**. Certains surviennent après 5 h ou 14 h de session, d'autres 1 à 2 min après le démarrage.
- **14 révélations forcées** de la fenêtre.
- **19 « Next.js Exit Code 1 » en production.** 18 sont la conséquence normale du `taskkill /F` à l'arrêt mais sont journalisés en ERROR : c'est du bruit. Le seul vrai plantage (6 octobre, `standalone/server.js` introuvable) est résolu.

**Incident du 17 novembre** (heures UTC, l'heure locale étant UTC+1) :

| Heure UTC | Événement |
|---|---|
| 17:38:53 → 17:39:29 | Serveur prêt (36 s), précompilation à 17:39:32, React prêt à 17:41:03 |
| **17:57:21 → 17:57:42** | Connexion refusée (code −102) × 5, puis abandon. Le serveur a disparu **16 min** après être devenu prêt. |
| 18:02:08 → 18:02:47 | Nouveau serveur prêt, précompilation terminée à 18:02:51 |
| **18:03:28** | Connexion refusée sur `/login` puis `/` : serveur perdu **au plus 37 s** après la précompilation |
| 18:03:30 | Modification de `.next/dev/cache` (date du dossier) |
| 18:08:24 | Démarrage du serveur actuel (PID 27288), qui fonctionne toujours |
| 21:20:38 | Electron relancé ; la sonde de santé expire après 60 s (`/api/health` met environ 69 s à compiler sous pression mémoire, d'après `next-development.log`) ; fenêtre forcée à +68 s, `ready-to-show` à +196 s |

Causes **écartées**, avec preuve :
- **Electron.** `killNextProcess` ne tue que le serveur qu'il a lui-même lancé en production ; en dev, `nextProcess` est nul.
- **Verrou de `next dev`.** Un second `next dev` s'arrête de lui-même ; il ne tue pas le premier.

Causes **étudiées, sans preuve** :
- **Rappel de mise à jour « agent » de Next 16.4.** Le mécanisme existe : `router-server.js` appelle `nudgeUpgrade`. Si `@vercel/detect-agent` détecte un agent (variables `CLAUDECODE`, `ANTIGRAVITY_AGENT`, `CURSOR_TRACE_ID`…), `next dev` **s'arrête** avec le code 1, et seul un relancement dans les 5 min continue. Mais il n'existe **aucun dossier de reçus** `next-agentic-upgrade-retries` dans `apps/desktop`. Il en existe un, daté du 23 octobre, dans `apps/web-hub` : le mécanisme a donc déjà fonctionné sur cette machine, mais pas pour le desktop.
- **Plantage visible par Windows.** Aucun événement Application ou WER (`node.exe`), et aucun épuisement de ressources entre 18:30 et 19:15 (heure locale).

Causes **non exclues** :
- épuisement du tas du serveur de développement, dont le processus actuel est mesuré à 2,2 Go pour 2,56 Go ;
- arrêt manuel (Ctrl+C) ;
- arrêt par un autre outil (Antigravity est actif sur la machine).

**Conclusion : le dépôt et les journaux disponibles ne permettent pas de conclure.** Le journal de `next dev` est remis à zéro à chaque démarrage, et la sortie du terminal n'est pas conservée.

**Protocole de reproduction** :
1. Lancer `npm run dev` avec la sortie copiée dans un fichier horodaté, puis noter `$LASTEXITCODE`.
2. Ajouter à `NODE_OPTIONS` les options `--report-on-fatalerror --report-directory=<dossier>`.
3. Échantillonner toutes les 10 s la mémoire privée du PID serveur.
4. Journaliser la **présence** (pas la valeur) des variables détectées par `@vercel/detect-agent`.
5. Copier `.next/dev/logs/next-development.log` avant chaque redémarrage.
6. Corréler avec `main.log`.
7. Reproduire une session de 4 h avec navigation et rechargements à chaud.

**Autres constats Electron** :
- **Sauvegarde.** `performDailyBackup` copie la base de façon **synchrone dans le processus principal** au démarrage : le coût est proportionnel à la taille (202 Mo au niveau L). Elle ne copie pas le WAL (§10).
- **Arrêt.** `taskkill /T /F` sans arrêt propre préalable : les gestionnaires `exit` de `lib/db.ts` (point de contrôle WAL et fermeture) ne s'exécutent pas.
- **Sécurité.** Correcte : `contextIsolation`, `sandbox`, pas de `nodeIntegration`, 14 canaux `invoke`, aucun appel synchrone.

---

## 9. Analyse backend et API

**Mesuré** (banc, appel direct ; latences p50, puis p95) :

| Action | S (300 factures) | M (5 000) | L (25 000) | JSON L |
|---|---|---|---|---|
| `getSession` (HMAC) | 0,53 / 1,71 ms | 0,43 / 0,94 | 0,50 à 0,64 / 1,2 à 3,2 | 0,2 Ko |
| `getInvoiceById` | 0,52 / 1,30 | 0,91 / 2,06 | 1,37 à 1,77 / 2,6 à 3,0 | 2 Ko |
| `getClients` | 0,54 / 1,00 | 2,5 / 3,8 | 16,5 à 19,6 / 18 à 29 | 1,2 Mo |
| `getQuotes` | 8,4 / 13,2 | 103 / 129 | 539 à 562 / 629 à 1 926 | 17,3 Mo |
| `getInvoices` | 19 / 29 | 252 / 424 (p99 1 002) | **1 978 à 6 420** / 3 255 à 16 985 | **37,7 Mo** |
| `getDashboardMetrics` (une période) | 8 à 13 / 12 à 27 | 129 à 176 / 163 à 255 | **1 266 à 2 782** / 1 491 à 4 763 | 10 Ko |
| `getLedgerViewDataAction` (mois) | 2,5 / 5,1 | 44 / 48 | 315 à 323 / 449 à 465 | 385 Ko |
| `getPaginatedAuditLogs` (page 1) | 3,0 / 3,7 | 35 / 88 | 343 à 358 / 367 à 514 | 4 Ko |
| **`getInitialAppBootstrap`** | **78 / 104** | **1 301 / 7 985** | **7 924 à 10 659 / 11 929 à 13 026** | **62,8 Mo** |

Au niveau L, les deux nombres d'une même cellule sont les deux passes.

Causes identifiées dans le code :
1. **`getInvoices` et `getQuotes`.** Ils renvoient **tout l'historique** avec deux sous-requêtes `json_group_array` par document (lignes et paiements), triées par `createdAt` via un B-tree temporaire. `JSON.parse` est ensuite appelé par ligne côté serveur.
2. **Le bootstrap.** Son `Promise.all` enveloppe des appels `better-sqlite3` **synchrones** : ils s'exécutent en réalité l'un après l'autre et **bloquent la boucle Node** (mesuré : 497 ms au niveau M). Il calcule **4 périodes** de tableau de bord au login.
3. **`repairEmptyInvoicesIfNeeded`.** Appelée à chaque `findAll`, elle balaie toutes les factures **sans filtre de tenant**, avec un `COUNT` corrélé, et **écrit** des lignes fabriquées (P0, §16).
4. **Tableau de bord.** Les prédicats ne peuvent pas utiliser d'index : `strftime('%Y', date) = strftime('%Y','now')`, `UPPER(status) NOT IN (...)`, statuts hétérogènes (`CANCELLED` et `cancelled`, `CONVERTI`, `EN_ATTENTE`, `REFUSE`, `draft`…).
5. **File séquentielle des Server Actions** côté client. Synchronisation (`runCloudSync`), Copilot (jusqu'à environ 45 s), déconnexion et lectures d'écran partagent la même file : une longue opération réseau fige l'interface (estimé, d'après la documentation Next et le code).
6. **Charge simulée** (mesuré, K appelants concurrents dans un seul processus) :
   - le débit plafonne, car SQLite et Node sérialisent : 226 à 283 opérations par seconde au niveau S, et seulement 23 à 27 au niveau M avec le mélange du tableau de bord ;
   - la latence croît linéairement avec K (p95 de 2,19 s à K = 50 au niveau M) ;
   - ce ne sont **pas** des utilisateurs réels : une installation sert un seul utilisateur. La concurrence réelle se joue dans le cloud.
7. **Endurance** (mesuré) : 3 000 appels au niveau S et 1 500 au niveau M, **0 échec**, tas stable entre 29 et 64 Mo, sans dérive. Le cache de requêtes reste stable à **149 requêtes**. Aucune fuite détectée.
8. **Validation et autorisation.** Zod côté serveur, session HMAC vérifiée à chaque action, filtre de tenant explicite. Il y a cependant **59 blocs `catch` vides ou silencieux** et 141 `console.*` : l'observabilité est faible, et des erreurs sont avalées, y compris dans la synchronisation et la réparation.

---

## 10. Analyse SQLite

**Configuration** (lecture du code) :
- une seule connexion partagée (`globalThis`), WAL, `synchronous=NORMAL`, `foreign_keys=ON`, attente de 5 s ;
- cache de requêtes illimité, mais borné en pratique (149 requêtes mesurées) ;
- un Proxy qui crée une fonction liée à chaque accès, au surcoût négligeable.

**Divergence de schéma** (mesuré, `user_version` 11 dans les deux cas) :

| Index | Base mise à jour (dev) | Base neuve |
|---|---|---|
| `invoices` : `clientId`, `quoteId`, `tenant`, `tenant_date`, `tenant_number`, `client_status`, `deletedAt` (7 index) | **absents** | présents |
| `users.idx_users_email` (**UNIQUE**), `users.deletedAt`, `users.tenant`, `audit_logs.tenant` | présents | **absents** |
| Colonne `settings.tenant_id` | présente | **absente**, alors que `updateSettings` et `EnrollmentService` écrivent dedans. Échec probable sur une base neuve, **à confirmer par un test**. |

Effet mesuré des 7 index factures manquants (base M) :
- les actions de liste ne changent pas (ratio de 0,91 à 1,08) ;
- `getInvoiceById` double (de 0,58 à 1,23 ms) ;
- les requêtes « factures d'un client » et « factures d'un devis » deviennent des **parcours complets**.

C'est un problème de **cohérence des migrations** plus que de performance.

**Plans d'exécution** (mesuré, 96 à 103 requêtes) :
- **26 requêtes** utilisent un **tri temporaire** : listes triées par nom ou par date, agrégats par mois, journal d'audit `ORDER BY datetime(replace(createdAt,'T',' '))` ;
- 4 à 5 parcours complets, sur `users` (petite table) ;
- la requête de push de la synchronisation, `(synced_at IS NULL OR updated_at > synced_at) LIMIT 200`, est un **`SCAN invoice_items` complet à chaque lot** ;
- la requête « factures fantômes » est un `SCAN invoices` ;
- aucune statistique `sqlite_stat1` (`ANALYZE` / `PRAGMA optimize` jamais exécutés).

**Index redondants** (justifiés par préfixe ; gain en écriture à mesurer avant suppression) :
- `invoice_items(invoiceId)` est couvert par `(invoiceId, tenant_id)`, et de même pour `quote_items` et `credit_note_items` ;
- `audit_logs(tenant_id, createdAt)` double `(tenant_id, createdAt DESC)` ;
- `ledger_entries(tenant_id, date DESC)` est couvert par `(tenant_id, date, type)`.

**Écritures** :
- les triggers de synchronisation réécrivent `updated_at` à chaque `UPDATE`, ce qui fait deux écritures par mise à jour ;
- la création d'un devis prend 28 ms au p50 et 301 ms au p95 au niveau M (variance liée à la pression mémoire et aux points de contrôle WAL).

**Sauvegarde (P0)**. Mesuré sur la base de développement :
- le fichier principal date du **16 novembre à 16:17** ;
- son `-wal` (1,45 Mo) date du **17 novembre à 23:02** ;
- une copie du seul fichier principal perdrait toutes les écritures depuis le 16 novembre.

En production, le serveur est tué sans point de contrôle, ce qui rend le risque **réel**.

---

## 11. Analyse PostgreSQL / Supabase (laboratoire local uniquement)

Mesuré, catalogue en lecture seule et `EXPLAIN ANALYZE` en transaction annulée, sans aucun résidu :

**Index.** Chaque table synchronisée a `(tenant_id, server_updated_at)`, ainsi que `UNIQUE (tenant_id, number)` sur `invoices`, `quotes` et `credit_notes`. Cette dernière contrainte provoque les collisions de numérotation entre installations hors ligne, qui déclenchent le suffixe `-XXXX` puis la suppression décrite au §12.

**RLS.** Politique `tenant_isolation` : `(tenant_id = current_tenant_id()) OR is_superadmin()`. Les deux fonctions sont `STABLE SECURITY DEFINER` et appelées **directement** : elles sont donc non intégrées à la requête et évaluées **à chaque ligne**.

| Requête (50 000 factures du tenant, 50 000 d'un autre) | `postgres` (RLS contournée) | `authenticated` (RLS) | Rapport |
|---|---|---|---|
| Première page de pull (1 000) | 25,5 ms, 1 773 tampons | **412,7 ms, 51 767 tampons** | × 16 |
| Page avec curseur composite | 31,3 ms | **330,0 ms** | × 10,5 |
| `count(*)` sans filtre explicite (RLS seule) | 15,5 ms | **10 822 ms** | × 700 |
| Lignes visibles de l'autre tenant | — | **0** (isolation correcte) | — |

Conséquences :
1. **La pagination trie toutes les lignes restantes à chaque page.** L'index ne couvre pas `id` (tri « top-N » sur 50 000 lignes). Une synchronisation initiale de 50 000 factures demande environ 50 pages de 0,33 à 0,41 s, soit **environ 17 à 20 s de serveur pour cette seule table** (estimé).
2. **Remède sans affaiblir la sécurité.** Écrire `(select current_tenant_id())` et `(select is_superadmin())`, ce qui donne une évaluation unique par requête (initPlan) avec **la même sémantique**, et ajouter l'index `(tenant_id, server_updated_at, id)`. À valider avec les 151 assertions pgTAP existantes et un plan d'exécution.
3. **Hors périmètre de mesure** : contention réelle et connexions (pooler), qui demandent un environnement de test cloud autorisé.

---

## 12. Analyse de la synchronisation

**Flux** (lecture du code) :
1. Push : `updated_at > synced_at`, par lots de 200, garde de 500 lots, soit 100 000 lignes au plus par table et par cycle.
2. Puis les tombstones.
3. Puis le pull : `server_updated_at` et curseur composite, pages de 1 000, garde de 1 000 pages, une transaction par page.
4. Résolution des conflits en dernière écriture gagnante (LWW), sur `updated_at` sous forme de texte ISO. La dérive d'horloge déclenche seulement un avertissement au-delà de 120 s.
5. Déclencheurs : client, 8 s après la connexion, toutes les 5 min et au retour du réseau.

**Constats** :

| # | Constat | Preuve | Gravité |
|---|---|---|---|
| S1 | **Suppressions physiques à chaque cycle, avant le push et le pull.** Factures à total ≤ 0 ou numéro `FAC-066%/2026%` : facture, lignes et `audit_logs` correspondants supprimés, tombstone poussée, **séquence 2026 remise à 65**, sans filtre de tenant. Règle propre à une donnée précise, codée en dur. | `CloudSyncService.ts` (`syncWithCloud`), non commité | **P0** |
| S2 | **Dédoublonnage destructeur.** Un document au numéro suffixé `-XXXX` dont le numéro de base existe localement est supprimé (tombstone), avec **ses paiements et ses écritures du livre**. Le suffixe est créé par `pushRowFallback` lors d'une collision `23505` sur `UNIQUE (tenant_id, number)`. Avec deux installations de la même entreprise hors ligne, la vente réelle de l'une est supprimée dans les deux bases et dans le cloud. | `CloudSyncService.ts` : `pushRowFallback`, garde de pull, `syncWithCloud` ; contrainte du laboratoire | **P0** |
| S3 | **Pull qui écarte et supprime les factures à 0 FCFA.** Une facture légitime à 0 (remise totale) est supprimée du cloud. | Idem | P0 (inclus dans S1) |
| S4 | **Famine de la quarantaine.** Les lignes en échec 5 fois restent « sales » et sont filtrées **après** le `LIMIT 200`. Avec 200 lignes en quarantaine en tête, le push de la table **s'arrête définitivement**. | `pushTable` | P1 |
| S5 | **Aucun délai maximal** sur `upsert` et `select` en push et pull (seuls le contexte, 15 s, et les membres, 30 s, sont bornés). Comme `runCloudSync` est une Server Action, une synchronisation bloquée fige **toutes** les actions de la fenêtre. | Code + documentation Next | P1 |
| S6 | `SELECT *` en push lit aussi les images de justificatifs (`proofImage` en base64), pourtant exclues de l'envoi. Parcours complet à chaque lot. | `pushTable` + plan | P2 |
| S7 | Le livre des comptes, le stock et les quantités ne sont **pas synchronisés** ; la limite de 14 jours hors ligne **n'existe pas**. | `localSchema.ts`, recherche dans le code | P1 (décision métier) |
| S8 | Le test « deux postes » **n'exécute pas** le code de production. | `sync-two-devices.test.ts` | P2 |

**Performances de synchronisation de bout en bout : indisponibles.** Le laboratoire n'expose pas PostgREST (seuls `db`, `auth` et `storage` tournent), et aucun service externe ne doit être chargé.

Côté local, la requête de push est un parcours complet par lot. Pour 125 000 lignes de facture (niveau L), cela représente 625 lots, chacun parcourant jusqu'à 125 000 lignes, et le travail grandit avec le **carré du volume en attente** (estimé).

---

## 13. Moteur fiscal et calculs comptables

Mesuré, en comparaison avec une référence entière exacte, arrondi « demi vers le haut ». **Aucune règle n'est modifiée.**

| Contrôle | Cas testés | Écarts |
|---|---|---|
| TVA 18 %, TPS 9,5 %, CSS 1 % sur base entière | 3 × 2 000 000 | **0** |
| Lignes : `Math.round(quantité × prix)`, quantités à 2 décimales | 600 000 | **1 747 (0,29 %)** ; par exemple 0,29 × 50 donne 14 au lieu de 15, et 0,57 × 750 donne 427 au lieu de 428 |
| Factures complètes (1 à 12 lignes, remises) | 200 000 | **377 (0,19 %)**, toujours un total **inférieur de 1 XAF** |
| Coût de `computeTotals` | 1 à 10 000 lignes | 10 000 lignes en 0,081 ms au p50 : **aucune optimisation de performance utile** |

**Cause.** `0,29 × 50 = 14,499999…` en binaire.
- Les écarts n'apparaissent qu'avec des **quantités décimales**, que le schéma autorise dès 0,01.
- L'exigence légale exacte d'arrondi (DGI) doit être **confirmée par l'expert-comptable** avant toute correction.

**Correction possible sans changer la règle.** Travailler en entiers : quantité en centièmes, `round((q100 × prix) / 100)` en arithmétique exacte. Elle sera accompagnée de tests d'équivalence et de non-régression sur les cas limites.

**Hors calcul** : la numérotation peut être remise à 65 par la synchronisation (S1), et la réparation à la lecture fabrique des lignes (§9). Ce sont des risques comptables bien plus graves que l'arrondi.

**Génération PDF** : non mesurée (indisponible, §20).

---

## 14. Copilot IA

| Mesure | M | L | Nature |
|---|---|---|---|
| Temps imputable à Facturier (contexte SQL et prompt) | p50 138 ms, p95 320 ms | p50 1 235 ms, max 1 451 ms | Mesuré, fournisseur simulé |
| Taille de la requête au fournisseur | 18,6 Ko | 45,5 Ko | Mesuré |
| Tokens d'entrée | ≈ 4 800 | ≈ 11 700 | Estimé (4 octets par token) |
| Latence du fournisseur | — | — | **Indisponible** : aucun appel réel, par choix |
| Attente maximale avant abandon | ≈ 45 s | ≈ 45 s | Estimé à partir du code |

Détail de l'attente maximale : 15 s par tentative, 4 tentatives par modèle et jusqu'à 4 modèles, mais un plafond global de 30 s, auquel s'ajoute une tentative déjà en vol.

Constats :
1. **Contexte proportionnel à l'historique.** Le coût, la latence et le risque de dépasser la fenêtre du fournisseur augmentent avec le volume de données.
2. **L'appel est une Server Action.** Pendant toute l'attente, la file des actions de la fenêtre est bloquée (navigation, enregistrements).
3. **Historique limité.** L'historique est tronqué aux 8 derniers messages, ce qui est sain.
4. **Clé API.** La clé est passée dans l'URL (`?key=`, méthode documentée par Google, mais visible dans d'éventuels journaux intermédiaires). Le chargeur de configuration accepte aussi `NEXT_PUBLIC_GEMINI_API_KEY` : si elle était définie, la clé serait **intégrée au JavaScript client**. Ce risque est à éliminer.

---

## 15. Audit des bonnes pratiques

**Architecture.**
- Points forts : couches respectées (actions → repositories et services → db), 2 cycles seulement, cohérence générale du filtre de tenant.
- Faiblesses :
  - logique métier destructrice placée dans la synchronisation (S1, S2) ;
  - réparations de données dans les chemins de lecture ;
  - règles codées en dur pour un numéro précis (`FAC-066/GM/2026`) ;
  - statuts hétérogènes (anglais, français, majuscules et minuscules).

**TypeScript.**
- Mode `strict` actif.
- 171 `any` explicites, notamment le type de retour du bootstrap (`any[]`).
- 0 `@ts-ignore`.
- `tsc` sans erreur (mesuré lors de la session précédente).

**Erreurs et observabilité.**
- 59 `catch` vides ou silencieux et 141 `console.*` ;
- aucun journal structuré côté serveur ;
- `[db] Niveau 2` est journalisé à chaque recompilation ;
- de fausses erreurs `Next.js Exit Code 1` sont journalisées à chaque arrêt.

**Tests.**
- 75 fichiers unitaires, 512 tests.
- **19 suites d'intégration en quarantaine**, plus `tests/integration`, `tests/security` et `tests/performance`, qui **ne s'exécutent jamais** via `npm test`.
- Les tests de performance existants sont des chronométrages uniques contre des seuils, sans percentiles.
- Le test de synchronisation à deux postes ne teste pas le vrai service.
- Les E2E n'ont pas été exécutés.
- Le harnais échoue sous Git Bash (Vitest chargé deux fois) et fonctionne sous PowerShell.

**Dépendances** (mesuré) :
- **`npm audit` : 40 vulnérabilités.**
  - À l'exécution : `electron` 42.11.2 (haute, corrigée en **42.11.18**, correctif de patch), `next` 16.4.3 (modérée, corrigée en 16.4.6), `zod` 3 (haute, version majeure requise), `undici` (haute).
  - Les deux avis Next (GHSA-mfr8-8qww-v76h et GHSA-vc7v-qv4w-wrv8) concernent `'use cache'` avec des root params. **Le desktop n'en utilise pas** : ils ne sont pas exploitables dans le code actuel, mais la montée de version reste recommandée. L'outil `next upgrade --agent=security` cible la 16.4.6.
  - Le critique (`tar`) et la majorité des hautes viennent de la chaîne de build (`electron-builder`, ESLint, Vitest).
- **Versions incohérentes** : `vitest` 4.1.11 installé est **invalide** pour `^5.1.0` (racine) comme pour `^4.1.12` (desktop) d'après `npm ls`.
- **Dépendances directes non importées** par le code du desktop : `@react-pdf/font`, `@react-pdf/primitives`, `class-variance-authority`, `autoprefixer`. `babel-plugin-react-compiler` est installé mais non configuré. Aucune configuration ESLint ni script `lint` n'existe dans `apps/desktop`.

**Sécurité et performance.**
- Aucun cache partagé entre tenants : ni `'use cache'` ni `unstable_cache`.
- Le cache de requêtes SQL est indexé par texte SQL avec des paramètres liés, ce qui est sans risque.
- La RLS est correcte : **toute optimisation doit conserver la même expression** (encapsulation dans `select`, sans retirer de branche).
- La clé `service_role` est absente du desktop (vérifié lors de la mission F3).
- Point à corriger : `NEXT_PUBLIC_GEMINI_API_KEY` (§14).

---

## 16. Problèmes classés par priorité

Les fiches complètes (13 rubriques par recommandation) sont dans [05-optimization-roadmap.md](05-optimization-roadmap.md).

| ID | Prio. | Problème | Preuve |
|---|---|---|---|
| P0-1 | **P0** | La synchronisation supprime physiquement factures, paiements, écritures et audit, et remet la numérotation à 65 | Code (S1, S2) + contrainte `UNIQUE` du laboratoire |
| P0-2 | **P0** | La lecture des factures écrit des lignes fabriquées, sans filtre de tenant | Code (`InvoiceRepository.findAll`) |
| P0-3 | **P0** | Sauvegarde sans WAL, arrêt `/F` sans point de contrôle ; en dev, sauvegarde d'une base inutilisée | Code + dates de fichiers mesurées |
| P1-1 | P1 | Connexion : tout charger, de 8 à 13 s et 62,8 Mo au niveau L | Banc |
| P1-2 | P1 | Tableau de bord : de 1,3 à 2,8 s par période au niveau L, 4 périodes au login | Banc + plans |
| P1-3 | P1 | RLS évaluée ligne par ligne, × 10 à × 16 sur le pull | `EXPLAIN ANALYZE` (laboratoire) |
| P1-4 | P1 | Synchronisation : aucun délai réseau, famine de la quarantaine, blocage de la file d'actions | Code |
| P1-5 | P1 | Limite de 14 jours absente ; livre et stock non synchronisés | Code (décision métier requise) |
| P1-6 | P1 | Arrondi des lignes : 1 XAF d'écart sur 0,19 % des factures | Banc fiscal |
| P1-7 | P1 | Schéma divergent entre installations, dont un index `UNIQUE` sur l'e-mail absent des bases neuves | Comparaison des schémas |
| P1-8 | P1 | Environnement dev instable : 10 pertes de serveur, 13 OOM, serveur à 2,2 Go sur 2,56 Go | Journaux + mémoire |
| P1-9 | P1 | Mise à jour de sécurité : Electron 42.11.18, Next 16.4.6 | `npm audit` |
| P2-1 | P2 | 26 tris temporaires ; audit trié sur `datetime(replace())` ; pas d'`ANALYZE` | Plans |
| P2-2 | P2 | Push : parcours complet et `SELECT *` (images) | Plans + code |
| P2-3 | P2 | Copilot : contexte proportionnel au volume (11 700 tokens, 1,2 s locales), attente de 45 s dans la file | Banc + code |
| P2-4 | P2 | Bundle : 733 Ko pour le shell, recharts et supabase dans le chemin de démarrage (à remesurer) | Build ancien |
| P2-5 | P2 | Démarrage Electron : sauvegarde synchrone, marqueurs d'interface absents en production | Code + journaux |
| P2-6 | P2 | Observabilité : 59 `catch` silencieux, fausses erreurs à l'arrêt | Code + journaux |
| P2-7 | P2 | Tests : suites jamais exécutées, test de synchronisation qui ne teste pas le code, Vitest invalide, pas de lint | Mesures |
| P2-8 | P2 | Index redondants (coût en écriture) | Schéma |
| P2-9 | P2 | Clé IA potentiellement exposée (`NEXT_PUBLIC_GEMINI_API_KEY`) | Code |
| P3-1 | P3 | Normalisation des statuts | Base de dev |
| P3-2 | P3 | Turbopack en dev, React Compiler, `Intl.Collator` | Configuration |
| P3-3 | P3 | 2 cycles d'import, dépendances inutilisées | Script |

---

## 17. Plan d'optimisation (synthèse)

**Corrections nécessaires** (dans l'ordre) :
- P0-1 à P0-3 ;
- P1-4 et P1-7, qui relèvent de l'intégrité ;
- P1-9 (sécurité) ;
- P1-6, après validation de la règle par l'expert-comptable.

**Optimisations à fort effet** :
- P1-1, chargement de connexion minimal et listes paginées ;
- P1-2, tableau de bord à la demande avec des prédicats indexables ;
- P1-3, RLS encapsulée et index de pagination.

**Facultatif** : P2-1 à P2-5, P2-8, P3.

**À éviter pour le moment** :
- virtualisation des listes : la pagination suffit ;
- micro-optimisation de `computeTotals` ;
- réécriture de `ai-copilot.actions.ts` pour sa seule taille ;
- passage à Turbopack sans ADR.

**Ne vaut pas le coût ou est dangereux** :
- mettre en cache les actions serveur entre utilisateurs ou tenants ;
- paralléliser les écritures de la synchronisation ;
- retirer la branche `is_superadmin()` de la RLS ;
- désactiver la RLS pour le pull ;
- augmenter les plafonds mémoire pour masquer le chargement intégral.

Les fiches détaillées et l'ordre des missions sont dans [05-optimization-roadmap.md](05-optimization-roadmap.md).

---

## 18. Risques et dépendances

- **Corrections de synchronisation et de données (P0).**
  - Elles touchent des données comptables : il faut une sauvegarde vérifiée, un inventaire des suppressions déjà faites (tombstones et `audit_logs`) et un **plan de récupération** avant tout déploiement.
  - Les tombstones déjà poussées ont pu supprimer des données dans le cloud : à vérifier sur l'environnement de test, puis par l'utilisateur sur la production (export).
- **Pagination serveur (P1-1).** Les écrans lisent aujourd'hui le store complet : recherche, filtres, export Excel et notifications dépendent de listes complètes. C'est un chantier transversal, à découper module par module.
- **RLS (P1-3).** Il faut une migration Supabase, à appliquer selon les règles de la série F3 (pas de `db push`, transaction unique), et revalider les 151 assertions pgTAP.
- **Arrondi (P1-6).** Il faut décider des documents déjà émis : aucune modification rétroactive des documents fiscaux.
- **Mise à jour de sécurité.** Elle demande l'arrêt de l'environnement de développement (verrou des binaires sous Windows).

---

## 19. Tests à ajouter

1. **Banc de performance audit-05 en tâche nocturne** (niveau M), avec des budgets :
   - connexion : p95 ≤ 500 ms et JSON ≤ 1 Mo ;
   - `getInvoices` paginé : p95 ≤ 50 ms ;
   - tableau de bord : p95 ≤ 200 ms ;
   - plans sans parcours complet sur les grandes tables.
2. **Synchronisation à deux installations sur le vrai `syncWithCloud`** (Supabase simulé), avec collision de numéros hors ligne. Invariant : **aucune facture, aucun paiement, aucune écriture supprimés** ; numérotation monotone.
3. **Convergence du schéma** : base neuve et base mise à jour doivent avoir les mêmes index et les mêmes colonnes (dont `settings.tenant_id` et `UNIQUE(users.email)`).
4. **Sauvegarde et restauration** : écrire, tuer le serveur, sauvegarder, restaurer, puis vérifier que la dernière transaction est présente.
5. **Équivalence fiscale exacte** (test de propriété contre la référence entière), avec les cas limites d'arrondi documentés.
6. **RLS** : budget sur le plan d'exécution (tampons par ligne) dans pgTAP, en plus des 151 assertions d'isolation.
7. **Démarrage** : marqueurs d'interface en production dans `main.log`, et budget sur `analyze-electron-log.mjs`.
8. **Endurance renderer** : session de 4 h avec navigation (Playwright et Electron), mémoire échantillonnée.
9. **Copilot** : `fetch` lent simulé (délais maximaux, file d'actions non bloquée) et taille de prompt bornée.

---

## 20. Limitations de l'audit

- **Pression mémoire extrême** (RAM libre entre 0,01 et 0,8 Go). Les latences sont pessimistes et instables : le niveau L varie de 2 à 6 s selon la passe pour `getInvoices`. **Les tendances et les rapports entre mesures sont fiables ; les valeurs absolues sont à confirmer sur une machine non chargée.**
- **Banc en appel direct.** La sérialisation RSC/Flight, le transport HTTP et le rendu React ne sont pas mesurés, et les tailles sont des tailles JSON (approximation).
- **Pas de build de production neuf**, d'E2E, de Core Web Vitals, de mémoire du renderer aux niveaux M et L ni de PDF. Ces mesures demandent de lancer l'application ou de modifier `.next`, alors que le serveur de développement de l'utilisateur tournait.
- **Synchronisation de bout en bout non mesurée.** PostgREST et Kong sont absents du laboratoire, et aucun service externe ne doit être chargé.
- **Données synthétiques.** Les volumes M et L sont des hypothèses de dimensionnement, pas des données réelles. La base de développement ne contient que 231 factures.
- **Cause de l'incident du 17 novembre indéterminée** (§8).
- **Charge simulée en processus unique.** Ce ne sont pas des utilisateurs réels.
- **Mesures du niveau L.** Les lectures sont archivées dans `data/results-backend-L-lectures.json`, deuxième passe. Les chiffres de la première passe ont été relevés à la console : son fichier a été écrasé par une exécution partielle, défaut corrigé dans le banc.

**Fichiers créés par la mission** (aucun code métier modifié) :
- `docs/audits/performance/05-performance-audit.md`, `05-benchmarks.md` et `05-optimization-roadmap.md` ;
- `docs/audits/performance/scripts/analyze-electron-log.mjs`, `import-cycles.mjs` et `rls_explain.sql` (laboratoire uniquement, transaction annulée) ;
- `docs/audits/performance/data/*.json` (résultats bruts, sans secret ni chemin personnel) ;
- `apps/desktop/tests/performance/audit-05/` : `vitest.audit-05.config.ts`, `vitest.audit-05-existing.config.ts`, `stats.ts`, `seed.ts`, `backend.audit.perf.ts` et `fiscal.audit.perf.ts`. Ces fichiers sont exclus de `npm test` et du `tsconfig`.

Les bases temporaires sont restées dans le dossier temporaire de session. La transaction du laboratoire a été annulée, et l'absence de résidu a été vérifiée.

---

## 21. Conclusion et décision recommandée

**Verdict : RISQUE ÉLEVÉ.**

**Justification.** Les performances seules mèneraient à « OPTIMISATION NÉCESSAIRE » : plusieurs goulots mesurés, sans blocage aux volumes actuels. Mais l'arbre de travail contient du code qui **détruit des données comptables** à chaque synchronisation (factures, paiements, écritures, audit, numérotation), des **sauvegardes potentiellement incomplètes** et une **lecture qui écrit**. Pour une application financière, ce sont des risques de stabilité et de qualité « importants » au sens de la grille. S'y ajoutent l'instabilité mesurée de l'environnement de développement et des exigences non implémentées (14 jours, synchronisation du livre).

**Les 5 problèmes les plus importants** :
1. P0-1 : suppressions physiques et remise à zéro de la numérotation dans la synchronisation.
2. P0-3 : sauvegardes sans WAL et arrêt forcé.
3. P0-2 : la lecture des factures écrit des lignes fabriquées.
4. P1-1 : chargement intégral à la connexion (8 à 13 s, 62,8 Mo au niveau L).
5. P1-3 : RLS ligne par ligne (× 10 à × 16 sur la synchronisation).

**Les 5 optimisations au meilleur rapport impact/effort** :
1. Encapsuler `current_tenant_id()` et `is_superadmin()` dans `(select …)` et ajouter l'index `(tenant_id, server_updated_at, id)` : gain × 10 attendu, sémantique identique.
2. Connexion : ne calculer que la période affichée du tableau de bord et ne charger que paramètres, utilisateur et tableau de bord. Gain attendu supérieur à 70 % du temps de connexion (estimé à partir des mesures : 4 périodes ≈ 6 s sur 8 à 13 s au niveau L).
3. Liste des factures paginée côté serveur, sans les lignes ni les paiements en JSON : de 37,7 Mo à moins de 100 Ko par page.
4. Délais maximaux réseau dans la synchronisation et sortie de `runCloudSync` et du Copilot de la file des Server Actions.
5. Arrêt propre du serveur (SIGTERM, point de contrôle WAL) avant `taskkill`, et sauvegarde par l'API `backup` de SQLite.

**Tests de performance à intégrer durablement** : voir le §19, notamment le banc audit-05 avec budgets, le budget RLS dans pgTAP et le banc de démarrage depuis `main.log`.

**Ordre recommandé des futures missions** : voir [05-optimization-roadmap.md](05-optimization-roadmap.md#ordre-des-missions).
1. Intégrité de la synchronisation et des sauvegardes.
2. Mise à jour de sécurité et stabilité de l'environnement de développement.
3. Chargement de connexion et pagination.
4. RLS et index cloud.
5. Robustesse de la synchronisation, règle des 14 jours et périmètre (livre, stock).
6. Arrondi fiscal.
7. P2 et P3.

**À résoudre impérativement avant une mise en production** :
- P0-1, P0-2 et P0-3 ;
- P1-4 (délais et famine) ;
- P1-7 (convergence du schéma) ;
- P1-9 (Electron et Next) ;
- décision et implémentation de la règle des 14 jours et du périmètre synchronisé (P1-5) ;
- test de restauration de sauvegarde réussi ;
- correction des failles desktop F1, F2, F4, F5 et F6 (26 tests rouges des missions sécurité) ;
- prérequis de déploiement de F3 (réexport du schéma de production, Hub coordonné, PowerSync à vérifier ou retirer, rotation des identifiants).

**Je n'engage aucune optimisation sans ta validation.**
