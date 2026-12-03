# 03 — Architecture technique

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).
>
> **Principe.** Ce document décrit ce que le code montre. La chaîne « Electron → Next.js → Server Actions → services → dépôts → SQLite » était une hypothèse de départ. Elle a été vérifiée en suivant les imports et les appels, et elle n'est **que partiellement exacte** (§3).

## 1. Vue globale observée

```mermaid
flowchart LR
  subgraph Poste["Poste Windows (apps/desktop)"]
    EM["Processus principal Electron<br/>main.js, main/*.js"]
    UP["utilityProcess Node<br/>serveur Next.js standalone<br/>127.0.0.1:port"]
    RD["Fenêtre (renderer)<br/>React 19 + Zustand<br/>sandbox, contextIsolation"]
    DB[("SQLite WAL<br/>%APPDATA%/Facturier/data/database.sqlite")]
    FS["Fichiers userData<br/>secrets.json, cloud-sync.json, main.log, backups/"]
    EM -- "fork + env (SESSION_SECRET, PASSWORD_SALT)" --> UP
    EM -- "loadURL http://127.0.0.1:port" --> RD
    RD -- "Server Actions (POST HTTP)" --> UP
    RD -- "IPC preload : impression, PDF, WhatsApp, mises à jour" --> EM
    UP --> DB
    UP --> FS
    EM --> FS
  end
  subgraph Cloud["Supabase (désactivé par défaut)"]
    PG[("PostgreSQL + RLS")]
    AU["Supabase Auth"]
  end
  subgraph Hub["apps/web-hub (Next.js)"]
    HB["Écrans /admin/*<br/>requireSuperadmin"]
  end
  UP -- "CloudSyncService (JWT utilisateur), si cloud-sync.json enabled=true" --> PG
  RD -- "connexion cloud (supabase-js navigateur), si activé" --> AU
  HB -- "clé service_role" --> PG
  EM -- "electron-updater (GitHub Releases)" --> GH["GitHub Releases"]
  UP -- "Copilot : fetch HTTPS, si clé IA configurée" --> IA["Gemini / OpenAI"]
```

**Faits observés**

| Fait | Preuve | Statut |
|---|---|---|
| Le serveur Next tourne dans un `utilityProcess`, lié à `127.0.0.1` | `main/server.js:337-350` [LOCAL-MODIFIÉ] | CONFIRMÉ |
| Les secrets de session sont générés par Electron et transmis au serveur par variables d'environnement | `main/secrets.js:13-46` [HEAD] ; `main/server.js:347-348` | CONFIRMÉ |
| L'interface parle au serveur **uniquement par des Server Actions**. La seule route HTTP est `/api/health` | `app/api/health/route.ts` ; 41 fichiers importent `@/app/actions/*` | CONFIRMÉ |
| Le renderer parle à Electron par 14 canaux IPC exposés par `preload.js` | `preload.js:16-125` [HEAD] ; `main/ipc.js` ; `main/updater.js` | CONFIRMÉ |
| La synchronisation Cloud n'a lieu que si `cloud-sync.json` contient `enabled: true` | `lib/cloud/cloudSyncPreference.ts` [NON-SUIVI] ; `app/actions/sync.actions.ts:43` [LOCAL-MODIFIÉ] | CONFIRMÉ |
| L'outil de mise à jour contacte GitHub au démarrage, **quel que soit le réglage Cloud** | `main.js:191` [LOCAL-MODIFIÉ] ; `main/updater.js:111` [HEAD] | CONFIRMÉ (code). La publication réelle d'une version n'est pas vérifiée |

## 2. Démarrage en production

```mermaid
sequenceDiagram
  participant W as Windows
  participant E as Electron main.js
  participant S as Splash (public/splash.html)
  participant N as Serveur Next (utilityProcess)
  participant B as Fenêtre principale
  W->>E: lancement
  E->>E: requestSingleInstanceLock (sinon quitte et focalise l'instance existante)
  E->>E: performDailyBackup → simple journal (délégué au serveur)
  E->>E: loadOrGenerateSecrets(userData/secrets.json)
  E->>S: createSplashWindow
  E->>N: startNextServer(port libre, env)
  N->>N: instrumentation.ts → register() → instrumentation-node.ts
  N->>N: lib/db.ts : ouverture SQLite, PRAGMA, runMigrations (sauvegarde VACUUM INTO avant chaque migration)
  N->>N: runDailyBackupIfNeeded (db.backup + integrity_check, 7 conservées)
  E->>N: GET /api/health (sondage, échec si le processus fils meurt)
  N-->>E: 200 {status:"ok"}
  E->>B: createMainWindow → http://127.0.0.1:port
  B->>N: GET / → proxy.ts → page.tsx (session ? coquille : /login)
  B->>E: IPC app:report-ready → fermeture du splash
  E->>E: setupAutoUpdater → checkForUpdatesAndNotify
```

**Sources** : `main.js:25-215` [LOCAL-MODIFIÉ], `main/server.js:134-210` et `293-380`, `main/window.js`, `instrumentation*.ts` [NON-SUIVI], `lib/db.ts:111-126` [LOCAL-MODIFIÉ], `lib/db/migrations/index.ts:40-110` [LOCAL-MODIFIÉ], `lib/backup.ts:38-150` [LOCAL-MODIFIÉ].

**Mode développement** : Electron scanne les ports 3000 à 3009 à la recherche d'un `next dev` déjà lancé (`scanForDevServer`, `main/server.js:52`). Il ne lance pas le serveur lui-même.

## 3. Couches applicatives : l'hypothèse confrontée au code

| Couche supposée | Réalité observée | Statut |
|---|---|---|
| **Interface → Server Actions** | Vrai. Les composants client importent directement les actions (`components/pages/*.tsx`) | CONFIRMÉ |
| **Server Actions → services** | **Partiel.** Seuls `invoice`, `quote`, `credit-note`, `setup` et `share` délèguent à `lib/services/*` | PARTIELLEMENT CONFIRMÉ |
| **Services → dépôts** | Partiel. `InvoiceService` et `QuoteService` utilisent des dépôts et aussi `db` directement | PARTIELLEMENT CONFIRMÉ |
| **Pas d'accès direct à la base hors des dépôts** | **Faux.** 14 des 20 fichiers d'actions exécutent du SQL directement (`db.prepare`, `db.transaction`) | CONFIRMÉ ([ARC-01](21-EVIDENCE-REGISTER.md)) |
| **Les pages ne touchent pas la base** | Faux pour la racine : `app/page.tsx:24` lit `users` directement [HEAD] | CONFIRMÉ ([ARC-02](21-EVIDENCE-REGISTER.md)) |

Nombre d'appels SQL directs par fichier d'actions (`db.prepare`, `db.transaction`, `db.exec`) :

| Fichier d'actions | SQL direct | Imports de dépôts ou services |
|---|---:|---:|
| quote | 17 | 3 |
| payment | 15 | 2 |
| client | 14 | 0 |
| credit-note | 14 | 3 |
| service | 13 | 1 |
| user | 11 | 1 |
| auth | 9 | 1 |
| invoice | 6 | 3 |
| ai-copilot | 5 | 1 |
| custom-options, settings | 4 chacun | 0 / 1 |
| audit, dashboard | 3 chacun | 0 / 1 |
| share | 2 | 1 |
| ledger, stock, setup, sync, hub, cloud-preference | 0 | dépôts ou services seulement |

**Interprétation.** L'architecture réelle est **hybride**.
- Une partie du métier est encapsulée dans des services : factures, devis, avoirs.
- Le reste est écrit en SQL directement dans les actions : clients, catalogue, paiements, utilisateurs.

Les règles transverses (tenant, droits, audit) sont donc **répétées à la main** dans chaque action. C'est la cause structurelle des écarts de contrôle relevés par les audits successifs.

## 4. Chemin type d'une requête (observé)

```mermaid
sequenceDiagram
  participant U as Utilisateur
  participant C as Composant (components/pages/*)
  participant Z as Store Zustand (lib/store)
  participant P as proxy.ts
  participant A as Server Action (app/actions/*.actions.ts)
  participant L as lib/api/auth.ts + lib/permissions.ts + lib/api/tenant.ts
  participant SV as Service / Dépôt (optionnel)
  participant D as SQLite
  U->>C: action (clic, formulaire)
  C->>A: appel d'action (POST HTTP vers la route courante)
  P->>P: cookie auth_session HMAC valide ? (routes non publiques)
  A->>L: getSession() (signature + expiration + inactivité)
  A->>L: Permissions.<droit>(rôle, auteur) ; resolveActiveTenantId
  alt action « encapsulée » (facture, devis, avoir)
    A->>SV: InvoiceService / QuoteService / CreditNoteService
    SV->>D: transaction SQL
  else action « directe » (client, paiement, catalogue, utilisateur)
    A->>D: db.prepare(...).run() dans une transaction
  end
  A->>D: logAudit (journal d'audit)
  A-->>C: ActionResponse {success, data | error}
  C->>Z: mise à jour du store (insertion triée, rafraîchissement)
  C-->>U: toast (sonner) ; messages serveur via toUserMessage
```

**Exceptions et chemins alternatifs observés**

| Cas | Fait | Statut |
|---|---|---|
| Actions appelées depuis une route publique | `proxy.ts` laisse passer `/login` et `/setup` sans session. Les identifiants d'action Next étant globaux, une action peut être invoquée depuis ces routes. Les actions qui ne vérifient pas la session (F1 `syncSupabaseSession`, F6 Copilot) sont donc atteignables sans session, depuis la machine locale | SUPPOSITION fondée sur le fonctionnement de Next ; mécanisme non testé ([SEC-15](21-EVIDENCE-REGISTER.md)) |
| Contrôle des rôles dans `proxy.ts` | Il porte sur des routes `/api/users`, `/api/clients`, `/users`, `/settings`… qui **n'existent pas** (application monopage sur `/`). Les vrais contrôles sont dans les actions | CONFIRMÉ ([ARC-03](21-EVIDENCE-REGISTER.md)) |
| Journal d'audit de connexion | Écrit en différé, via `setTimeout(0)` (`auth.actions.ts:94-102`) | CONFIRMÉ |
| Navigateur (renderer) ↔ Supabase | Connexion cloud depuis le renderer avec la clé anon (`lib/auth/supabaseSession.ts:48`). Le jeton est ensuite **fourni par le navigateur** au serveur (`runCloudSync(accessToken)`) | CONFIRMÉ |

## 5. Flux asynchrones et tâches planifiées

| Flux | Déclencheur | Fichier | Remarque |
|---|---|---|---|
| Synchronisation Cloud | 8 s après le montage, puis toutes les 5 min (`setInterval`) ; délai minimal de 60 s côté serveur ; verrou d'exclusion | `components/cloud-sync-runner.tsx:10,127-129` ; `app/actions/sync.actions.ts` ; `lib/sync/CloudSyncService.ts:28,764-860` | Inactif si le Cloud est désactivé |
| Télémétrie | À la fin d'une synchronisation | `lib/sync/TelemetryReporter.ts` (`sendSyncTelemetry`) | Dépend de la synchronisation |
| Canal Hub (annonces, drapeaux) | Pendant la synchronisation | `CloudSyncService.ts:716-760` → `hub_cache` | Dépend de la synchronisation |
| Sauvegarde quotidienne | Démarrage du serveur | `instrumentation-node.ts:35` → `lib/backup.ts:138` | [NON-SUIVI] / [LOCAL-MODIFIÉ] |
| Arrêt propre | Message `facturier:shutdown` envoyé par Electron | `instrumentation-node.ts:19-27` ; `main/server.js:253` | — |
| Garde d'inactivité | Activité clavier et souris ; vérification régulière | `components/auth/session-idle-guard.tsx`, `lib/api/session-activity.ts` [NON-SUIVI] | — |
| Mises à jour | Démarrage ; boutons dans Paramètres > Système | `main/updater.js` | Téléchargement manuel (`autoDownload=false`) |
| Préparation de l'interface | Un seul `getInitialAppBootstrap` à la connexion (15 lectures en parallèle) | `app/actions/dashboard.actions.ts:477-545` | Charge **tout** en mémoire (voir [14](14-PERFORMANCE-SCALABILITY.md)) |

Il n'y a **ni file de messages, ni worker dédié, ni ordonnanceur** : tout s'exécute dans le serveur Next ou dans le renderer. La file des Server Actions est **sérialisée par client** : une synchronisation longue bloque les autres actions (rapporté par l'audit 05, `CURRENT_STATE.md` §8 D6 ; NON VÉRIFIÉ dans ce code).

## 6. Responsabilités des composants

| Composant | Responsabilité | Fichiers |
|---|---|---|
| Processus principal | Instance unique, splash, secrets, cycle de vie du serveur, fenêtres, IPC, mises à jour, journal `main.log` | `main.js`, `main/{server,window,ipc,updater,secrets,logging,backup}.js` |
| Serveur Next | Rendu de `/`, `/login`, `/setup` ; exécution des actions ; accès SQLite ; synchronisation | `app/`, `lib/` |
| `proxy.ts` | Session valide ou redirection vers `/login` ; nettoyage du cookie ; contrôle de rôles vestigial | `proxy.ts` [HEAD] |
| Session | Cookie `auth_session` = données base64 + HMAC-SHA256 ; expiration de 7 jours ; inactivité | `lib/api/auth.ts`, `lib/api/session-activity.ts`, `app/actions/auth.actions.ts` |
| Droits | Table unique pour l'interface et le serveur | `lib/permissions.ts` [NON-SUIVI] |
| Tenant | Résolution du tenant ; filtre SQL ; ré-étiquetage | `lib/api/tenant.ts` [HEAD] |
| Calcul fiscal | Cascade CSS → TPS/TVA, entiers en XAF | `packages/database/src/fiscal/index.ts`, ré-exporté par `lib/fiscal/index.ts` et `lib/math-logic.ts` |
| Numérotation | `PRÉFIXE-NNN/CODE/AAAA` ; références provisoires `BRO-` | `lib/api/numbering.ts` [LOCAL-MODIFIÉ] |
| Store client | Données chargées à la connexion ; insertions et mises à jour locales | `lib/store.ts`, `lib/store/slices/*` |
| Synchronisation | Envoi, réception, tombstones, conflits, quarantaine | `lib/sync/*` |
| Hub | Garde super-administrateur, requêtes par la clé `service_role`, MFA | `apps/web-hub/src/{lib/auth,utils/supabase,lib/kpi}` |

## 7. Gestion des erreurs et de la configuration

- **Côté serveur.** Les actions renvoient `{ success, error }`, avec des messages en français. `lib/utils/action-error.ts` (`toUserMessage`, `getErrorMessage`) unifie l'affichage [LOCAL-MODIFIÉ].
- **Côté interface.**
  - `react-error-boundary` et `components/error-boundary.tsx`.
  - Toasts avec sonner.
- **Journalisation.**
  - `lib/logger.ts`, avec masquage des secrets.
  - Côté Electron, `main/logging.js` écrit dans `userData/main.log`.
  - Aucune rotation du journal n'a été trouvée dans le code ([OPS-04](21-EVIDENCE-REGISTER.md)).
- **Configuration.**
  - Variables d'environnement (`lib/env.ts` [NON-SUIVI]).
  - Paramètres métier dans la table `settings`, ligne `id=1`.
  - Préférence Cloud dans `cloud-sync.json`.
  - Secrets dans `secrets.json`.

## 8. Dépendances entre modules

```mermaid
flowchart TD
  UI["components/pages/*"] --> ACT["app/actions/*"]
  UI --> STORE["lib/store"]
  UI --> PERM["lib/permissions"]
  ACT --> AUTH["lib/api/auth + session-activity"]
  ACT --> PERM
  ACT --> TEN["lib/api/tenant"]
  ACT --> AUD["lib/api/audit"]
  ACT --> SVC["lib/services/*"]
  ACT --> DB["lib/db"]
  SVC --> REPO["lib/repositories/*"]
  SVC --> DB
  SVC --> FISC["@workspace/database/fiscal"]
  SVC --> NUM["lib/api/numbering"]
  REPO --> DB
  ACT --> LIC["lib/api/license"]
  SYNCA["sync.actions"] --> SYNC["lib/sync/CloudSyncService"]
  SYNC --> TEN
  SYNC --> LIC
  SYNC --> HUBC["lib/api/hub-cache"]
  SYNC --> DB
  COP["ai-copilot.actions"] --> TEN
  COP --> DB
```

Aucune dépendance circulaire n'a été mesurée : aucun outil n'a été exécuté, le statut est NON VÉRIFIÉ. Un couplage notable est confirmé : `dashboard.actions.ts` importe les actions de tous les autres modules pour composer `getInitialAppBootstrap`.

## 9. Architecture du Hub web

- **Next.js App Router**, sous `apps/web-hub/src/app/`.
  - Session Supabase via `@supabase/ssr` (`utils/supabase/{server,client,middleware}.ts`).
  - `utils/supabase/middleware.ts:112-113` oriente vers la MFA quand un facteur est enrôlé. Son branchement par `src/proxy.ts` n'a pas été lu en détail (NON VÉRIFIÉ).
- **Contrôle d'accès.** Chaque page et chaque action appelle `requireSuperadmin()` (`lib/auth/dal.ts` [HEAD]) avant de lire les données avec le client `service_role` (`utils/supabase/admin.ts`). La RLS est **contournée** par conception : la sécurité repose entièrement sur cette garde.
  - Les 5 fichiers d'actions et de requêtes de `lib/kpi` et `app/admin/tenants/actions.ts` l'appellent (comptage : 2 à 6 occurrences par fichier).
  - **Exception** : `app/login/actions.ts`, qui ne l'appelle pas (attendu pour une connexion).
- **Version sur la branche F3.** `requireSuperadmin` y est réécrite pour s'appuyer sur `platform_admin_status()` et rendre l'AAL2 obligatoire [AUTRE-WORKTREE:facturier-sec-f3]. Cette version **n'est pas intégrée à `main`** ([SEC-13](21-EVIDENCE-REGISTER.md)).
