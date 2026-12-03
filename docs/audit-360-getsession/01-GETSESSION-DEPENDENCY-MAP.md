# 01 — Cartographie des dépendances de `getSession()`

> **Investigation statique, 03/12/2026.** Aucun test, aucune construction, aucun serveur ni aucun accès réseau. Le code analysé est la copie de travail de `main` (HEAD `cabf247`, plus les modifications locales non commitées).
>
> **Origine des fichiers** :
> - `[HEAD]` : identique au commit ;
> - `[LOCAL-MODIFIÉ]` : suivi par Git, mais modifié localement ;
> - `[NON-SUIVI]` : absent de Git.
>
> Chemins relatifs à `apps/desktop/`.

## 1. La fonction

`getSession(cookieValue?, secret?)` est définie dans `lib/api/auth.ts:87-118` [LOCAL-MODIFIÉ]. Elle :
1. lit le cookie `auth_session`, soit à partir de l'argument (cas du proxy), soit par `cookies()` de Next ;
2. sépare la charge utile de la signature, puis vérifie la signature HMAC-SHA256 (`verifySignature`, l. 63-77) ;
3. décode le JSON et refuse la session si `exp` est absent ou dépassé (l. 107-109) ;
4. refuse la session si elle est inactive depuis trop longtemps (`isSessionIdle`, l. 111-113). Ce contrôle a été ajouté par le lot 1 de la mission 09 ; c'est la seule différence avec HEAD ;
5. renvoie **le contenu du cookie tel quel** : `userId`, `name`, `role`, `tenantId`, `force_password_change`, `exp`.

**Elle ne lit jamais la base de données.**

Ses propres dépendances :
- `verifySignature` et `getSessionSecret` (même fichier) ;
- `isSessionIdle` et `sessionActivityKey` (`lib/api/session-activity.ts` [NON-SUIVI]).

## 2. Combien de consommateurs, réellement

| Mesure | Valeur | Méthode |
|---|---:|---|
| Liens attachés à `getSession()` dans le graphe Graphify | 110 | `graphify-out/graph.json` |
| **Appels directs réels dans le code applicatif** | **67** | Recherche de `getSession(` dans 20 fichiers, hors définition, hors tests, hors homonymes |
| Fichiers applicatifs consommateurs | 20 | 18 fichiers d'actions, `app/page.tsx`, `proxy.ts` |
| Appels depuis `lib/services` ou `lib/repositories` | **0** | Les services reçoivent `userId`, `role` et `tenantId` en paramètres ; ils n'appellent jamais `getSession` |
| Homonymes à ne pas confondre | 2 | `components/cloud-sync-runner.tsx:57` et `lib/auth/supabaseSession.ts:60` appellent `supabase.auth.getSession()`, la session du **client Supabase**. Graphify ne les a **pas** reliés à `getSession()` : c'est correct |
| Fichiers de test qui citent `getSession` | 46 | Voir [05](05-TEST-COVERAGE.md) |

Les 110 liens du graphe ne sont donc **pas** 110 appels :
- 67 sont des appels applicatifs ;
- 20 sont des `imports` ;
- 3 sont les appels internes de `getSession` (`verifySignature`, `isSessionIdle`, `sessionActivityKey`) ;
- 1 est un lien `contains` (fichier vers fonction) ;
- 4 viennent de tests :
  - l'import du harnais 08 (`00-harness-smoke`) ;
  - l'import de `payment-history.test.ts`, où le module est simulé ;
  - l'import et l'appel réel de `tenant-isolation-hardening.test.ts` ;
- 15 sont les liens « déduits », tous des **simulations** dans des tests ([02](02-GRAPH-EDGE-VERIFICATION.md)).

## 3. Consommateurs, fichier par fichier

Le contrôle réalisé ensuite a été relevé dans les lignes qui suivent chaque appel, puis vérifié à la main pour les cas atypiques.
- « Présence » : refus si la session est absente.
- « Rôle » : comparaison `session.role === 'admin'`.
- « Permissions » : appel à `lib/permissions.ts`.
- « Tenant » : `resolveActiveTenantId` et `buildTenantFilter`.

| Fichier | Fonctions appelantes (appels) | Type d'appel | Fréquence estimée | Contrôle réalisé ensuite | Origine |
|---|---|---|---|---|---|
| `proxy.ts:58` | `proxy` (1) | Proxy Next, **à chaque requête** (pages, actions, requêtes RSC, préchargements), sauf `_next/static`, `_next/image`, `favicon.ico` et `api/health` (l. 107-109) | Très élevée | Validité (`exp`) ; `session.role !== 'admin'` sur les routes admin (l. 85-98) ; sinon redirection vers `/login` et suppression du cookie | [HEAD] |
| `app/page.tsx:19` | `AuthenticatedAppContent` (1) | Rendu serveur de la page `/` | À chaque chargement complet de l'application | Présence ; **relecture de `users`** (`SELECT * … deletedAt IS NULL`) ; redirection si l'utilisateur est absent ou si `is_active = 0` ; refus du superadmin | [HEAD] |
| `app/actions/dashboard.actions.ts` | `getDashboardMetrics` (29), `getInitialAppBootstrap` (502) | Server Actions ; le chargement initial **appelle 16 autres actions** en parallèle (l. 525-542) | Chargement initial et tableau de bord | Présence ; sous-appels administrateur conditionnés par `session.role` | [LOCAL-MODIFIÉ] |
| `app/actions/auth.actions.ts` | `touchSessionActivity` (291), `logoutUser` (299), `getMe` (324), `changeOwnPassword` (368) | Server Actions | `touchSessionActivity` : au plus 1 fois par minute (`session-idle-guard.tsx:9`) | `touch` : présence. `logout` : journal, puis suppression. `getMe` : **relecture de `users`**, mais **aucun appelant** dans le code (code mort). `changeOwnPassword` : présence | [LOCAL-MODIFIÉ] |
| `app/actions/user.actions.ts` | `getUsers`, `createUser`, `updateUser`, `deleteUser` (4) | Server Actions | Écran Utilisateurs (administrateur) | Présence et rôle `admin` (tiré du cookie) ; tenant | [LOCAL-MODIFIÉ] |
| `app/actions/client.actions.ts` | `getClients`, `getClientById`, `createClient`, `updateClient`, `deleteClient` (5) | Server Actions | Élevée | Présence ; tenant ; rôle sur les écritures | [LOCAL-MODIFIÉ] |
| `app/actions/service.actions.ts` | `getServices`, `getServiceById`, `createService`, `updateService`, `deleteService` (5) | Server Actions | Élevée | Présence ; tenant ; rôle sur les écritures | [LOCAL-MODIFIÉ] |
| `app/actions/invoice.actions.ts` | `getInvoices`, `getInvoiceById`, `createInvoice`, `updateInvoice`, `deleteInvoice` (5) | Server Actions | Élevée | Présence ; tenant ; `Permissions.deleteDraftInvoice` et `cancelIssuedInvoice` (l. 188, 191) | [LOCAL-MODIFIÉ] |
| `app/actions/quote.actions.ts` | `getQuotes`, `getQuoteById`, `createQuote`, `updateQuote`, `deleteQuote`, `updateQuoteStatus`, `convertQuoteToInvoice` (7) | Server Actions | Élevée | Présence ; tenant ; rôle ou auteur | [LOCAL-MODIFIÉ] |
| `app/actions/payment.actions.ts` | `getPayments`, `createPayment`, `deletePayment`, `getClientPaymentHistory`, `getInvoicePaymentHistory` (5) | Server Actions | Élevée | Présence ; tenant ; `Permissions.recordPayment` et `cancelPayment` (l. 54, 157) | [LOCAL-MODIFIÉ] |
| `app/actions/credit-note.actions.ts` | `getCreditNotes`, `getCreditNoteById`, `createCreditNote`, `deleteCreditNote`, `refundCreditNoteAction` (5) | Server Actions | Moyenne | Présence ; tenant ; `Permissions.issueCreditNote` (l. 125) ; rôle | [LOCAL-MODIFIÉ] |
| `app/actions/ledger.actions.ts` | 6 actions de lecture et d'écriture du livre | Server Actions | Moyenne | Présence ; tenant ; rôle sur les écritures | [LOCAL-MODIFIÉ] |
| `app/actions/stock.actions.ts` | `getStockCatalog`, `getStockMovements`, `getLowStockAlerts`, `recordStockMovement` (4) | Server Actions | Moyenne | Présence ; tenant | [LOCAL-MODIFIÉ] |
| `app/actions/audit.actions.ts` | `getAuditLogs`, `getPaginatedAuditLogs` (2) | Server Actions | Faible (administrateur) | Présence ; rôle ; tenant | [LOCAL-MODIFIÉ] |
| `app/actions/settings.actions.ts` | `getSettings`, `updateSettings` (2) | Server Actions | Chargement initial et paramètres | Présence ; rôle sur la modification. `getSettings` renvoie `smtpPass` à toute session (SEC-06) | [HEAD] |
| `app/actions/share.actions.ts` | `logDocumentShareAction`, `testSmtpConnectionAction`, `sendDocumentEmailInAppAction` (3) | Server Actions | Faible | Présence ; rôle sur le test SMTP | [LOCAL-MODIFIÉ] |
| `app/actions/custom-options.actions.ts` | `get…`, `add…`, `remove…CustomSelectOption…` (3) | Server Actions | Faible | Présence ; tenant. **Aucun contrôle de rôle** sur l'ajout ou le retrait (API-01) | [HEAD] |
| `app/actions/sync.actions.ts:79` | `runCloudSync` (1) | Server Action, déclenchée par `cloud-sync-runner.tsx` toutes les 5 minutes, **seulement si le Cloud est activé** | Faible | Présence et `userId` ; jeton Supabase obligatoire | [LOCAL-MODIFIÉ] |
| `app/actions/cloud-preference.actions.ts:23` | `setCloudSyncPreference` (1) | Server Action | Très faible | Présence ; rôle | [NON-SUIVI] |
| `app/actions/ai-copilot.actions.ts:130` | `resolveCopilotContext` (1) | Fonction interne des actions du Copilot | Selon l'usage du Copilot | **Aucun refus sans session** : repli sur le premier utilisateur actif, administrateur de préférence (l. 140-150, défaut F6). Le rôle prend la valeur `'admin'` par défaut s'il est absent du cookie (l. 136) | [NON-SUIVI] |

**Total : 67 appels.**

## 4. Appels indirects et répétitions

| Chaîne | Appels de `getSession` par opération |
|---|---|
| Requête d'action vers le proxy, puis l'action | 2 : le proxy, puis l'action elle-même |
| Chargement initial : proxy, `getInitialAppBootstrap`, puis 16 actions en parallèle | Jusqu'à **18** pour un administrateur. `getUsers` et `getPaginatedAuditLogs` ne sont appelées que pour un administrateur |
| Page `/` : proxy, puis `AuthenticatedAppContent` | 2, plus **1 lecture de `users`** |
| Surveillance d'inactivité : `touchSessionActivity` | 1 par minute et par fenêtre active, plus le proxy |
| Synchronisation Cloud | 1 toutes les 5 minutes (Cloud activé seulement), plus le proxy |

Aucune mémorisation par requête (`React.cache` ou équivalent) n'est utilisée : chaque appel revérifie la signature HMAC.

## 5. Diagramme des dépendances confirmées

```mermaid
flowchart LR
  subgraph Navigateur
    UI[Interface React] -->|cookie auth_session| PX
    IG[session-idle-guard 1/min] --> TA[touchSessionActivity]
    CR[cloud-sync-runner 5 min] --> RS[runCloudSync]
  end
  PX[proxy.ts\nvalidation + RBAC route] --> GS
  PG[app/page.tsx\n+ relecture users] --> GS
  TA --> GS
  RS --> GS
  BS[getInitialAppBootstrap] --> GS
  BS -->|16 actions| ACT
  ACT[Server Actions métier\n18 fichiers] --> GS
  ACT --> PERM[lib/permissions.ts\nrôle du cookie]
  ACT --> TEN[lib/api/tenant.ts\ntenantId du cookie]
  COP[ai-copilot resolveCopilotContext] --> GS
  COP -. sans session .-> DBU[(users : premier actif)]
  GS[getSession\nlib/api/auth.ts] --> VS[verifySignature HMAC]
  GS --> SA[session-activity\nMap en mémoire]
  LG[loginUser / setupApp / enrollExistingTenant /\nchangeOwnPassword / syncSupabaseSession] -->|signSession + cookie 7 j| UI
```

Les flèches en trait plein sont des appels démontrés dans le code. La flèche en pointillé représente le repli du Copilot quand il n'y a pas de session.
