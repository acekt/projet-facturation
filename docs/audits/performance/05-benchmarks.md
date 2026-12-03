# Mission 05 — Mesures détaillées

Compagnon de [05-performance-audit.md](05-performance-audit.md). Ce document regroupe toutes les mesures, leurs conditions et les commandes pour les reproduire. Les résultats bruts sont dans [`data/`](data/).

**Conditions communes**
- Machine : i5-13420H, 7,7 Go de RAM, Windows 11, sur batterie.
- **Pression mémoire extrême** : 0,01 à 0,8 Go de RAM libre, pagination continue.
- Logiciels : Node 24.12.0, Vitest 4.1.11.
- Serveur `next dev` et Electron de l'utilisateur actifs pendant toutes les mesures.
- Mesures prises les 17 et 18 novembre 2026.

**Conventions**
- Latences en **millisecondes**.
- Percentiles au rang le plus proche, après 2 à 5 itérations de chauffe non comptées.
- Une itération « échoue » si l'action lève une exception ou renvoie `success: false`.

---

## 1. Banc backend et SQLite (appel direct des Server Actions)

### 1.1 Commandes

Depuis **PowerShell** : sous Git Bash, le harnais Vitest échoue avant tout test, voir §8.

```powershell
cd apps/desktop
$env:PERF_TIER='S'   # puis M, puis L
$env:PERF_DB_DIR='<dossier temporaire>'
npx --no-install vitest run --config tests/performance/audit-05/vitest.audit-05.config.ts tests/performance/audit-05/backend.audit.perf.ts
# Niveau L, lectures seulement (pression mémoire) :
npx --no-install vitest run --config tests/performance/audit-05/vitest.audit-05.config.ts tests/performance/audit-05/backend.audit.perf.ts -t "lectures|recherche|plans"
# Réutiliser une base existante (PERF_REUSE_DB=1), simuler le schéma « installation mise à jour » (PERF_DROP_INVOICE_INDEXES=1),
# nommer la passe (PERF_RUN_LABEL=...).
```

Fonctionnement du banc :
- Le vrai `lib/db.ts` (WAL, cache de requêtes, Proxy) est ouvert sur `TEST_DB_PATH`, une base temporaire **neuve** `facturier-perf-audit-<niveau>.sqlite`. Le générateur refuse tout autre chemin.
- Les secrets de session et la clé IA sont des valeurs factices propres au banc.
- `fetch` est intercepté pour le Copilot.

### 1.2 Volumes synthétiques

Données déterministes : UUIDv4 et répartition des statuts identique à celle de la base de développement.

| Niveau | Clients | Services | Devis | Lignes de devis | Factures | Lignes de facture | Paiements | Livre | Avoirs | Mouv. stock | Audit | Base | Génération |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| S | 50 | 30 | 150 | 615 | 300 | 1 218 | 213 | 514 | 15 | 200 | 1 000 | 2,6 Mo | 0,6 s |
| M | 500 | 200 | 2 500 | 12 503 | 5 000 | 25 123 | 3 491 | 8 492 | 250 | 3 000 | 20 000 | 41 Mo | 10,3 s |
| L | 3 000 | 600 | 12 000 | 59 735 | 25 000 | 124 992 | 17 565 | 42 566 | 1 200 | 15 000 | 100 000 | 202,5 Mo | 59,6 s |

Autres mesures de mise en place :
- Initialisation d'une base vide avec toutes ses migrations : 792 ms (S), 882 ms (M), 1 141 ms (L).
- **Constat** : sur une base neuve, `settings.tenant_id` n'existe pas. Le banc l'ajoute pour reproduire le schéma observé en développement.

### 1.3 Lectures

Fichiers : `data/results-backend-S.json`, `data/results-backend-M.json` et `data/results-backend-L-lectures.json` (L, deuxième passe).

| Action | Niveau | n | p50 | p90 | p95 | p99 | max | échecs | JSON |
|---|---|---|---|---|---|---|---|---|---|
| getSession (HMAC) | S | 200 | 0.526 | 1.251 | 1.71 | 4.796 | 7.202 | 0 | 0.2 Ko |
| getSession (HMAC) | M | 100 | 0.425 | 0.737 | 0.936 | 1.168 | 1.761 | 0 | 0.2 Ko |
| getSession (HMAC) | L (passe 2) | 50 | 0.643 | 1.62 | 3.2 | 4.599 | 4.599 | 0 | 0.2 Ko |
| getSettings | S | 200 | 0.477 | 0.872 | 1.053 | 1.566 | 2.301 | 0 | 0.6 Ko |
| getSettings | M | 100 | 0.39 | 0.509 | 0.591 | 1.225 | 2.13 | 0 | 0.6 Ko |
| getSettings | L (passe 2) | 50 | 0.335 | 0.497 | 0.622 | 0.91 | 0.91 | 0 | 0.6 Ko |
| getServices | S | 200 | 0.728 | 2.457 | 3.891 | 9.761 | 15.395 | 0 | 13.3 Ko |
| getServices | M | 100 | 1.469 | 2.176 | 2.369 | 2.572 | 3.401 | 0 | 88.6 Ko |
| getServices | L (passe 2) | 50 | 4.886 | 21.162 | 40.841 | 56.059 | 56.059 | 0 | 265.8 Ko |
| getClients | S | 50 | 0.542 | 0.931 | 0.995 | 1.264 | 1.264 | 0 | 20.6 Ko |
| getClients | M | 20 | 2.528 | 3.778 | 3.793 | 4.424 | 4.424 | 0 | 206.3 Ko |
| getClients | L (passe 2) | 8 | 19.585 | 29.184 | 29.184 | 29.184 | 29.184 | 0 | 1240.4 Ko |
| getUsers | S | 200 | 0.388 | 1.042 | 1.543 | 2.45 | 3.55 | 0 | 0.8 Ko |
| getUsers | M | 100 | 0.396 | 0.586 | 0.681 | 0.861 | 0.862 | 0 | 2.2 Ko |
| getUsers | L (passe 2) | 50 | 0.778 | 2.876 | 5.937 | 7.882 | 7.882 | 0 | 5.6 Ko |
| getQuotes | S | 50 | 8.398 | 12.129 | 13.212 | 15.349 | 15.349 | 0 | 194.2 Ko |
| getQuotes | M | 20 | 103.144 | 126.446 | 128.814 | 128.926 | 128.926 | 0 | 3606.6 Ko |
| getQuotes | L (passe 2) | 8 | 562.392 | 1926.358 | 1926.358 | 1926.358 | 1926.358 | 0 | 17270.9 Ko |
| getInvoices | S | 50 | 19.019 | 23.482 | 28.725 | 35.208 | 35.208 | 0 | 406.1 Ko |
| getInvoices | M | 20 | 252.21 | 416.889 | 423.831 | 1002.075 | 1002.075 | 0 | 7564.3 Ko |
| getInvoices | L (passe 2) | 8 | 6419.863 | 16985.438 | 16985.438 | 16985.438 | 16985.438 | 0 | 37732.2 Ko |
| getPayments | S | 50 | 1.715 | 2.431 | 2.699 | 3.474 | 3.474 | 0 | 61.1 Ko |
| getPayments | M | 20 | 14.352 | 17.607 | 27.002 | 37.377 | 37.377 | 0 | 1006.3 Ko |
| getPayments | L (passe 2) | 8 | 87.545 | 134.912 | 134.912 | 134.912 | 134.912 | 0 | 5077.5 Ko |
| getCreditNotes | S | 50 | 0.814 | 1.55 | 1.711 | 2.469 | 2.469 | 0 | 8.8 Ko |
| getCreditNotes | M | 20 | 5.434 | 7.672 | 7.844 | 8.342 | 8.342 | 0 | 147.6 Ko |
| getCreditNotes | L (passe 2) | 8 | 24.76 | 36.729 | 36.729 | 36.729 | 36.729 | 0 | 708.8 Ko |
| getStockCatalog | S | 50 | 0.565 | 1.641 | 3.056 | 3.764 | 3.764 | 0 | 4.4 Ko |
| getStockCatalog | M | 20 | 0.698 | 0.841 | 1.134 | 1.181 | 1.181 | 0 | 26.7 Ko |
| getStockCatalog | L (passe 2) | 8 | 0.862 | 1.467 | 1.467 | 1.467 | 1.467 | 0 | 66.7 Ko |
| getDashboardMetrics(month) | S | 50 | 13.258 | 21.654 | 26.61 | 36.157 | 36.157 | 0 | 8.2 Ko |
| getDashboardMetrics(month) | M | 20 | 129.205 | 157.877 | 162.938 | 219.659 | 219.659 | 0 | 8.9 Ko |
| getDashboardMetrics(month) | L (passe 2) | 8 | 2781.637 | 4762.934 | 4762.934 | 4762.934 | 4762.934 | 0 | 9.9 Ko |
| getDashboardMetrics(year) | S | 50 | 8.474 | 10.156 | 11.507 | 12.306 | 12.306 | 0 | 5.3 Ko |
| getDashboardMetrics(year) | M | 20 | 175.852 | 251.788 | 254.921 | 256.167 | 256.167 | 0 | 5.8 Ko |
| getDashboardMetrics(year) | L (passe 2) | 8 | 1445.883 | 1633.942 | 1633.942 | 1633.942 | 1633.942 | 0 | 6.6 Ko |
| getDashboardMetrics(all) | S | 50 | 9.519 | 11.696 | 12.698 | 43.359 | 43.359 | 0 | 4.2 Ko |
| getDashboardMetrics(all) | M | 20 | 172.306 | 193.479 | 196.94 | 216.448 | 216.448 | 0 | 4.6 Ko |
| getDashboardMetrics(all) | L (passe 2) | 8 | 1442.722 | 1491.052 | 1491.052 | 1491.052 | 1491.052 | 0 | 5.5 Ko |
| getLedgerViewDataAction(mois courant) | S | 50 | 2.516 | 4.271 | 5.141 | 6.291 | 6.291 | 0 | 18.3 Ko |
| getLedgerViewDataAction(mois courant) | M | 20 | 43.776 | 47.578 | 48.481 | 49.477 | 49.477 | 0 | 76.7 Ko |
| getLedgerViewDataAction(mois courant) | L (passe 2) | 8 | 314.89 | 449.649 | 449.649 | 449.649 | 449.649 | 0 | 384.8 Ko |
| getPaginatedAuditLogs(p1) | S | 50 | 2.958 | 3.597 | 3.7 | 5.421 | 5.421 | 0 | 4 Ko |
| getPaginatedAuditLogs(p1) | M | 20 | 35.216 | 78.691 | 88.435 | 96.677 | 96.677 | 0 | 4 Ko |
| getPaginatedAuditLogs(p1) | L (passe 2) | 8 | 343.049 | 366.575 | 366.575 | 366.575 | 366.575 | 0 | 4 Ko |
| getInvoiceById (aléatoire) | S | 200 | 0.523 | 1.081 | 1.298 | 2.048 | 3.136 | 0 | 1.6 Ko |
| getInvoiceById (aléatoire) | M | 100 | 0.911 | 1.698 | 2.062 | 2.467 | 2.807 | 0 | 2 Ko |
| getInvoiceById (aléatoire) | L (passe 2) | 50 | 1.773 | 2.588 | 3.011 | 3.375 | 3.375 | 0 | 2 Ko |
| getInitialAppBootstrap (connexion) | S | 20 | 78.353 | 95.633 | 104.146 | 109.361 | 109.361 | 0 | 764.1 Ko |
| getInitialAppBootstrap (connexion) | M | 10 | 1301.288 | 3171.81 | 7984.65 | 7984.65 | 7984.65 | 0 | 12764.3 Ko |
| getInitialAppBootstrap (connexion) | L (passe 2) | 5 | 7923.954 | 13025.786 | 13025.786 | 13025.786 | 13025.786 | 0 | 62797.3 Ko |

**Niveau L, première passe.** Valeurs p50 / p90 relevées à la console ; le fichier de résultats a ensuite été écrasé par une exécution partielle, défaut corrigé depuis par `PERF_RUN_LABEL`.

| Action | p50 / p90 (max) |
|---|---|
| `getInitialAppBootstrap` | 10 658,6 / 11 928,7 |
| `getInvoices` | 1 978,4 / 3 255,0 |
| `getQuotes` | 539,0 / 628,9 |
| `getDashboardMetrics` (month / year / all) | 1 266,4 / 1 658,5 / 1 691,2 |
| `getLedgerViewDataAction` | 322,9 / 465,2 |
| `getPaginatedAuditLogs` | 358,4 / 514,0 |
| `getClients` | 16,5 / 18,1 |
| `getInvoiceById` | 1,37 / 2,15 (p95 2,57) |

L'écart entre les deux passes (×1 à ×3 sur les gros volumes) est imputable à la pagination mémoire de la machine.

### 1.4 Variante « installation mise à jour »

Base M, mêmes données, avec 7 index factures supprimés : `deletedAt`, `clientId`, `quoteId`, `tenant`, `tenant_date`, `tenant_number`, `client_status`. Fichiers : `data/results-backend-M-controle-lectures.json` et `data/results-backend-M-schema-mis-a-jour.json`.

| Action | Témoin p50 / p95 | Mise à jour p50 / p95 | Rapport p50 |
|---|---|---|---|
| getInvoices | 222,8 / 252,3 | 219,7 / 239,0 | 0,99 |
| getQuotes | 94,7 / 110,2 | 96,9 / 110,0 | 1,02 |
| getDashboardMetrics(month) | 108,2 / 115,3 | 116,0 / 124,7 | 1,07 |
| getDashboardMetrics(year) | 142,7 / 167,4 | 148,3 / 154,5 | 1,04 |
| getPaginatedAuditLogs(p1) | 30,5 / 33,4 | 33,1 / 61,4 | 1,08 |
| getInvoiceById | 0,58 / 1,13 | 1,23 / 2,23 | **2,10** |
| getInitialAppBootstrap | 991,9 / 1 090,0 | 957,8 / 1 014,1 | 0,97 |

Plans d'exécution complémentaires :

| Requête | Témoin | Mise à jour |
|---|---|---|
| Factures d'un client | `SEARCH … idx_invoices_clientId` | **`SCAN invoices`** |
| Factures d'un devis | `SEARCH … idx_invoices_quoteId` | **`SCAN invoices`** |

### 1.5 Blocage de la boucle d'événements pendant `getInitialAppBootstrap`

Mesuré avec `perf_hooks.monitorEventLoopDelay` :

| Niveau | Délai maximal | Attente d'une requête concurrente (`setImmediate`) |
|---|---|---|
| S | 6,4 ms | 1,4 ms |
| M | **497,3 ms** | 40,1 ms |
| L | non exécuté (pression mémoire) | — |

### 1.6 Écritures

| Opération | Niveau | n | p50 | p90 | p95 | p99 | max | échecs |
|---|---|---|---|---|---|---|---|---|
| `createQuote` (5 lignes, base temporaire) | S | 100 | 3,36 | 7,84 | 10,48 | 19,49 | 21,39 | 0 |
| `createQuote` (5 lignes) | M | 40 | 27,77 | 178,13 | 301,03 | 483,35 | 483,35 | 0 |
| `loginUser` (bcryptjs, coût 10) | S | 10 | 123,73 | 131,27 | 132,14 | 132,14 | 132,14 | 0 |
| `loginUser` | M | 10 | 175,71 | 281,17 | 290,93 | 290,93 | 290,93 | 0 |

### 1.7 Charge simulée

K appelants concurrents dans **un seul processus**. Ce ne sont pas des utilisateurs réels. Mélange d'opérations : lecture d'une facture, paramètres, clients, tableau de bord du mois, livre du mois.

| Niveau | K | Opérations | p50 | p90 | p95 | p99 | max | Débit (op/s) | Échecs | CPU (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| S | 1 | 6 | 0,9 | 14,1 | 14,1 | 14,1 | 14,1 | 243,1 | 0 | 15 |
| S | 5 | 30 | 17,4 | 28,2 | 29,2 | 30,4 | 30,4 | 278,5 | 0 | 110 |
| S | 10 | 60 | 42,0 | 54,0 | 59,1 | 65,5 | 65,5 | 226,0 | 0 | 249 |
| S | 25 | 150 | 90,5 | 108,2 | 112,5 | 119,3 | 119,5 | 280,2 | 0 | 547 |
| S | 50 | 300 | 170,3 | 211,2 | 214,4 | 225,5 | 228,2 | 283,3 | 0 | 1 063 |
| M | 1 | 6 | 8,9 | 3 766,3 | 3 766,3 | 3 766,3 | 3 766,3 | 1,4 | 0 | 422 |
| M | 5 | 30 | 207,9 | 316,3 | 405,5 | 414,4 | 414,4 | 23,3 | 0 | 1 125 |
| M | 10 | 60 | 346,4 | 477,4 | 493,0 | 572,1 | 572,1 | 26,9 | 0 | 1 844 |
| M | 25 | 150 | 923,4 | 1 032,3 | 1 068,6 | 1 116,9 | 1 127,9 | 26,5 | 0 | 4 593 |
| M | 50 | 300 | 1 857,3 | 2 128,3 | 2 185,9 | 2 242,8 | 2 318,4 | 25,5 | 0 | 10 344 |

Lecture :
- Le débit est **plafonné** : tout est sérialisé par SQLite synchrone et par le thread Node. La latence croît donc linéairement avec K.
- Le maximum de 3,77 s à K = 1 au niveau M est un événement isolé (pagination ou ramasse-miettes).

### 1.8 Endurance

Appels répétés en mélange. Colonnes : `[appels, tas en Mo, RSS en Mo, requêtes en cache, p95 de la fenêtre en ms]`. Ramasse-miettes non forcé.

- **S** (3 000 appels, 0 échec) : `[300,39.9,125.9,149,16.65] … [3000,37.3,116.2,149,10.05]`. Le tas oscille entre 29 et 48 Mo, et le cache reste stable à 149 requêtes.
- **M** (1 500 appels, 0 échec) : `[150,37.1,125.8,149,146.04] … [1500,58.3,112.5,149,134.29]`. Le tas oscille entre 34 et 64 Mo, sans tendance haussière.

Aucune fuite détectée sur ces durées. Une endurance de plusieurs heures avec le renderer n'a pas été mesurée.

### 1.9 Recherche de clients

Prédicat exact de `components/pages/clients.tsx`, exécuté dans Node.

| Niveau | Clients | Filtre nom, p50 / p95 | Filtre large + tri fr, p50 / p95 | Liste complète + tri fr, p50 / p95 |
|---|---|---|---|---|
| S | 50 | 0,03 / 0,05 | 0,21 / 0,36 | 0,84 / 1,33 |
| M | 500 | 0,50 / 1,09 (max 96) | 8,96 / 16,83 | 11,05 / 22,43 |
| L, passe 1 | 3 000 | 3,10 / 8,12 | 27,0 / 37,5 | 69,9 / 83,3 |
| L, passe 2 | 3 000 | 3,16 / 5,49 | 23,6 / 30,5 | 50,5 / 54,8 |

### 1.10 Plans d'exécution

`EXPLAIN QUERY PLAN` sur toutes les requêtes du cache. Le détail complet est dans `data/results-backend-*.json`, clé `plans.detail`.

- **Couverture** :
  - S et M : 103 requêtes analysées, dont 5 avec `SCAN` complet (`users`, `sqlite_master`) et **26 avec `USE TEMP B-TREE`** ;
  - L : 96 requêtes, 4 `SCAN` et 26 tris temporaires.
- **Tris temporaires** : listes `ORDER BY name` (services, clients), `createdAt DESC` (factures, devis), agrégats `strftime('%m'|'%Y', …)`, `GROUP BY paymentMethod`, journal d'audit `ORDER BY datetime(replace(createdAt,'T',' ')) DESC`, livre du mois, alertes de stock.
- **Requêtes non exécutées par les actions mais analysées** :

  | Requête | Plan |
  |---|---|
  | Push de synchronisation `invoice_items` | `SCAN invoice_items` |
  | Factures « fantômes » | `SCAN invoices` |

- `sqlite_stat1` est absent : aucune statistique d'optimiseur.

---

## 2. Moteur fiscal

Commande : `npx --no-install vitest run --config tests/performance/audit-05/vitest.audit-05.config.ts tests/performance/audit-05/fiscal.audit.perf.ts`. Fichier : `data/results-fiscal.json`.

**Référence** : arithmétique entière exacte (BigInt) avec arrondi « demi vers le haut », sur les **mêmes formules** que `computeTotals`.

| Contrôle | Cas | Écarts | Exemples |
|---|---|---|---|
| TVA 18 % sur bases 1 à 2 000 000 | 2 000 000 | 0 | — |
| TPS 9,5 % | 2 000 000 | 0 | — |
| CSS 1 % | 2 000 000 | 0 | — |
| Ligne `quantité × prix`, quantités de 0,01 à 100 | 600 000 | **1 747 (0,2912 %)** | 0,29 × 50 → 14 au lieu de 15 ; 0,29 × 750 → 217 au lieu de 218 ; 0,57 × 1 250 → 712 au lieu de 713 ; 0,58 × 25 → 14 au lieu de 15 |
| Factures complètes (1 à 12 lignes, 30 % de quantités décimales, 20 % avec remise) | 200 000 | **377 (0,19 %)** | Total du moteur **inférieur de 1 XAF** à la référence (TVA, TPS et CSS identiques) |

Coût de `computeTotals` :

| Lignes | p50 | p95 | p99 | max | Débit (op/s) |
|---|---|---|---|---|---|
| 1 | 0,001 | 0,001 | 0,003 | 0,181 | 783 085 |
| 10 | < 0,001 | 0,001 | 0,001 | 0,011 | 1 127 904 |
| 100 | 0,001 | 0,003 | 0,004 | 0,125 | 487 413 |
| 1 000 | 0,008 | 0,018 | 0,024 | 0,186 | 94 649 |
| 10 000 | 0,081 | 0,139 | 0,225 | 0,350 | 11 067 |

---

## 3. Copilot (fournisseur simulé, aucun appel réseau)

Test `copilot` de `backend.audit.perf.ts`. Les données sont celles de M et de L, avec un historique de 12 messages tronqué à 8 par le code. Fichiers : `data/results-backend-M-controle-copilot.json` et `data/results-backend-L-copilot.json`.

| Niveau | n | p50 | p90 | p95 | max | Requête au fournisseur | Tokens estimés |
|---|---|---|---|---|---|---|---|
| M | 15 | 138,1 | 313,5 | 319,6 | 319,6 | 18,6 Ko | ≈ 4 755 |
| L | 6 | 1 234,9 | 1 450,6 | 1 450,6 | 1 450,6 | 45,5 Ko | ≈ 11 659 |

Le temps du fournisseur IA n'est pas mesuré : c'est voulu.

Attente maximale **estimée** à partir du code : 15 s par tentative, 4 tentatives par modèle, 4 modèles au plus et un plafond global de 30 s, soit environ 45 s.

---

## 4. PostgreSQL / Supabase : laboratoire local uniquement

Script : [`scripts/rls_explain.sql`](scripts/rls_explain.sql), une transaction unique terminée par `ROLLBACK`. Il insère 2 tenants, 1 utilisateur, 1 profil et 2 × 50 000 factures, puis vérifie l'absence de résidus : tenants = 0, users = 0, factures = 0.

| Requête | Rôle | Temps d'exécution | Tampons | Plan |
|---|---|---|---|---|
| Première page de pull (`ORDER BY server_updated_at, id LIMIT 1000`) | postgres (RLS contournée) | 25,5 ms | 1 773 | Bitmap Index Scan `idx_invoices_sync`, tri top-N |
| Idem | **authenticated (RLS)** | **412,7 ms** | **51 767** | Idem + `Filter: (tenant_id = current_tenant_id()) OR is_superadmin()` sur chaque ligne |
| Page avec curseur composite | postgres | 31,3 ms | 1 769 | BitmapOr sur `idx_invoices_sync` |
| Idem | **authenticated** | **330,0 ms** | **51 769** | Idem + filtre RLS par ligne |
| `count(*)` sans filtre explicite | **authenticated** | **10 822,5 ms** | 401 840 | Seq Scan, RLS par ligne, 50 000 lignes écartées |
| Idem | postgres | 15,5 ms | — | Seq Scan |
| Lignes visibles de l'autre tenant | authenticated | **0** | — | Isolation correcte |

Catalogue :
- index `(tenant_id, server_updated_at)` sur les 11 tables synchronisées ;
- `UNIQUE (tenant_id, number)` sur `invoices`, `quotes` et `credit_notes` ;
- une politique par table ;
- fonctions `current_tenant_id()` et `is_superadmin()` en `STABLE SECURITY DEFINER`, langage SQL.

---

## 5. Démarrage et stabilité Electron (journaux réels)

Commande : `node docs/audits/performance/scripts/analyze-electron-log.mjs "%APPDATA%/Facturier/main.log" [--json]`. Fichier : `data/electron-log-summary.json`.

Période : du 13 août au 17 novembre 2026, 174 sessions (122 en développement, 52 en production).

| Mode | Indicateur | n | moyenne | p50 | p90 | p95 | max |
|---|---|---|---|---|---|---|---|
| dev | Démarrage → serveur prêt (santé) | 101 | 14,19 s | 7,96 s | 40,95 s | 48,67 s | 81,70 s |
| dev | Santé, serveur en compilation | 56 | 9,23 | 5,39 | 24,24 | 38,48 | 42,44 |
| dev | Santé, serveur déjà prêt | 45 | 0,17 | 0,08 | 0,34 | 0,50 | 0,97 |
| dev | Démarrage → précompilation terminée | 47 | 17,61 | 10,01 | 48,56 | 65,22 | 86,75 |
| dev | Démarrage → `did-finish-load` | 49 | 55,95 | 46,80 | 133,83 | 146,70 | 190,83 |
| dev | Démarrage → `ready-to-show` | 60 | 47,44 | 37,27 | 87,22 | 144,09 | 198,42 |
| dev | Démarrage → React prêt (`app:report-ready`) | 30 | 57,26 | 42,11 | 143,86 | 163,04 | 189,40 |
| dev | Démarrage → fenêtre visible | 58 | 46,37 | 42,11 | 72,86 | 145,64 | 189,41 |
| prod | Démarrage → serveur prêt | 42 | 7,44 | 1,67 | 28,57 | 29,62 | 52,98 |
| prod | Santé, serveur en démarrage | 31 | 9,35 | 1,59 | 28,70 | 44,83 | 52,28 |
| prod | Santé, serveur déjà prêt | 11 | 0,76 | 0,69 | 0,93 | 0,98 | 0,98 |

En production, les marqueurs d'interface ne sont pas journalisés, et 92 sessions de développement n'ont pas de marqueur « React prêt » (journalisation partielle selon les versions).

Incidents (dev, sauf mention contraire) :

| Incident | Nombre | Détail |
|---|---|---|
| `did-fail-load` | 64 | — |
| Abandons après 5 rechargements | **10** | 14/08, 30/10 (×3), 02/11 (×2), 04/11, 06/11, 11/11, 17/11 |
| Échecs de `loadURL` | 12 | — |
| Expirations de la sonde de santé | 13 | — |
| Révélations forcées de la fenêtre | 16 | — |
| **Renderer perdu par manque de mémoire** | **13** | 30/10 ×4, 02/11 ×9 |
| Production : « Exit Code » | 19 | 18 consécutifs à `taskkill /F`, 1 vrai plantage le 06/10 (`standalone/server.js` introuvable) |

**Mémoire** (Windows, mémoire privée) :

| Processus | Mesures |
|---|---|
| `next dev` (PID 27288) | 2 020 Mo, puis 2 196 Mo, puis 2 182 Mo après 282 min (plafond `--max-old-space-size=2560`) |
| Renderer | 340 à 360 Mo |
| GPU | 137 à 157 Mo |
| Processus principal | 72 à 75 Mo |

Machine pendant l'audit : RAM libre de 0,01 à 0,8 Go, mémoire virtuelle libre de 2,5 à 4,1 Go.

**Journal `next dev`** (session ouverte à 18:08 UTC) :
- prêt en 36,8 s ;
- compilation de `/api/health` en environ 69 s, de `/login` en environ 40 s, puis de `/` en environ 53 s, sous forte pression mémoire ;
- `[db] Niveau 2` journalisé 9 fois (réévaluations du module).

---

## 6. Frontend : build de production existant

Le build date du 13 novembre et est **ancien de 4 jours**. Analyse en lecture seule de `.next/`.

| Élément | Taille (minifiée, non compressée) |
|---|---|
| JS client total | 4,59 Mo, 65 fichiers |
| `rootMainFiles` (toutes pages) | 443 Ko |
| Morceaux référencés par le manifeste de `/` | 11, 1 745 Ko |
| Morceaux référencés par `/login` | 13, 1 773 Ko |
| `app/page` (shell authentifié) | 733 Ko |
| Morceau react-pdf (chargement différé) | 640 Ko |
| Morceau contenant recharts (référencé par `/`) | 456 Ko |
| Morceau supabase-js (partagé) | 180 Ko |
| `framework` (React) | 214 Ko |

Les manifestes de référence ne distinguent pas ce qui est réellement chargé au démarrage : **à mesurer dans le navigateur** (protocole au §7 du rapport).

---

## 7. Qualité et dépendances

| Mesure | Résultat | Commande |
|---|---|---|
| Suite unitaire complète | 512 tests : 483 réussis, 29 échoués (26 rouges volontaires de sécurité + 3 préexistants), 470 s | PowerShell : `npx --no-install vitest run --reporter=json` |
| Tests existants hors `npm test` | 7/7 réussis (`sync-two-devices` 79 ms, `batch-inserts`, `computeTotals.bench`) | `vitest.audit-05-existing.config.ts` |
| `tsc --noEmit` | 0 erreur (session précédente) | `npm run typecheck` |
| Cycles d'import | 2 (211 fichiers, 718 arêtes) | `node docs/audits/performance/scripts/import-cycles.mjs [--dynamic]` |
| `npm audit` | 40 : 1 critique, 26 hautes, 13 modérées ; 1 153 dépendances | `npm audit --json`, synthèse dans `data/npm-audit-summary.json` |
| `npm ls` | `vitest@4.1.11` **invalide** pour `^5.1.0` (racine) et `^4.1.12` (desktop) | `npm ls vitest next electron zod` |
| `any` explicites | 171 | grep sur `app`, `components`, `lib` et `hooks` |
| `catch` vides ou silencieux | 59 | grep |
| `console.*` | 141 | grep |
| Écouteurs et minuteries | 16 `add` / 16 `remove` ; 3 `setInterval` / 3 `clearInterval` | grep |

---

## 8. Remarque sur le harnais de test

Sous **Git Bash**, toute suite Vitest du desktop, y compris un test intact comme `math-logic.test.ts`, échoue avant le premier test avec `TypeError: Cannot read properties of undefined (reading 'config')`. Vitest est alors chargé deux fois.

Sous **PowerShell**, les mêmes suites passent. Toutes les mesures de ce document ont été prises sous PowerShell.
