# 14 — Performance et scalabilité

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).
>
> **Aucune mesure n'a été effectuée pendant cet audit.** Ce document sépare quatre choses :
> - la **performance mesurée historiquement**, toujours sourcée ;
> - la **performance déduite du code** ;
> - les **risques potentiels** ;
> - les **mesures non effectuées**.

## 1. Mesures historiques (mission 05)

**Source** : `docs/audits/performance/05-performance-audit.md` [NON-SUIVI]. Rapport du **17-18/11/2026**, verdict « RISQUE ÉLEVÉ ».
- **Code mesuré** : copie de travail de `main` au 17/11 (`cabf247`, plus 153 fichiers modifiés et 47 non suivis).
- **Jeux de données synthétiques** : S = 300 factures, M = 5 000, L = 25 000.
- Le code a changé depuis : missions 06, 08 et 09. **Ces valeurs ne décrivent pas nécessairement l'état du 30/11.**

| Métrique | S | M | L | Fiabilité selon le rapport |
|---|---|---|---|---|
| Connexion → données prêtes (serveur) | 78 ms | 1,0 à 1,3 s (p95 jusqu'à 8 s) | **7,9 à 10,7 s** (max 13 s) | Moyenne |
| Données JSON chargées à la connexion | 0,8 Mo | 12,8 Mo | **62,8 Mo** | Élevée |
| Boucle Node bloquée pendant la connexion | 6 ms | **497 ms** | — | Moyenne |
| Liste des factures (`getInvoices`) | 19 ms | 223 à 252 ms | 2,0 à 6,4 s | Moyenne |
| Tableau de bord, une période | 8 à 13 ms | 108 à 176 ms | 1,3 à 2,8 s | Moyenne |
| Lecture d'une facture | 0,5 ms | 0,9 ms | 1,4 à 1,8 ms | Élevée |
| Connexion (bcrypt coût 10) | 124 à 176 ms | — | — | Élevée |
| Réception cloud, page de 1 000 lignes | 25 ms sans RLS ; **413 ms avec RLS** | — | — | Élevée (labo) |
| Démarrage dev → fenêtre visible | p50 42 s, p95 146 s (122 sessions) | — | — | Élevée |
| Démarrage prod → serveur prêt | p50 1,7 s, p90 28,6 s (52 sessions, **avant** le 23/10) | — | — | Moyenne (ancien code) |
| Mémoire du renderer | 340 à 360 Mo (petite base) | — | — | Moyenne |
| JS client | 4,59 Mo en 65 fichiers (build du 13/11) | — | — | Moyenne |
| Core Web Vitals | **Indisponibles** | — | — | — |

## 2. Performance déduite du code actuel

| ID | Constat | Preuve | Statut |
|---|---|---|---|
| PERF-01 | **Tout est chargé à la connexion.** `getInitialAppBootstrap` lance 15 lectures en parallèle : clients, services, paramètres, avoirs, devis, factures, paiements, stock, alertes, **4 périodes du tableau de bord**, livre du mois, utilisateurs | `app/actions/dashboard.actions.ts:477-545` [LOCAL-MODIFIÉ] | CONFIRMÉ |
| PERF-02 | **Pas de pagination serveur** pour les factures, devis, paiements et clients. `InvoiceRepository.findAll` charge les lignes et les paiements en JSON pour chaque facture | `lib/repositories/InvoiceRepository.ts:27` [LOCAL-MODIFIÉ] | CONFIRMÉ |
| PERF-03 | Accès SQLite **synchrone** (better-sqlite3) dans le processus du serveur : une requête lente bloque toutes les autres requêtes, y compris `/api/health` | Conception | CONFIRMÉ (conception) ; ampleur mesurée historiquement (PERF au §1) |
| PERF-04 | Server Actions **sérialisées par client** : une synchronisation (jusqu'à 5 min) ou un appel au Copilot (jusqu'à environ 45 s) retarde les autres actions | `CloudSyncService.ts:145` (délai total de 300 s) ; audit 05 §6 | PARTIELLEMENT CONFIRMÉ |
| PERF-05 | Index ajoutés pour les charges élevées (migration 0010) ; filtres de tenant indexés (0002) | `lib/db/migrations/0002`, `0010` | CONFIRMÉ (présence) |
| PERF-06 | Tri du journal d'audit par `datetime(replace(createdAt,'T',' '))`, qui ne peut pas utiliser d'index | `audit.actions.ts:107` | CONFIRMÉ |
| PERF-07 | RLS cloud : fonctions appelées ligne par ligne, non encapsulées dans `(select …)` (audit 05) | Migrations du 28/10 | PARTIELLEMENT CONFIRMÉ (historique) |
| PERF-08 | Recherche et filtres côté client sur la totalité des données en mémoire | Composants `pages/*` | CONFIRMÉ |
| PERF-09 | Graphiques et animations : framer-motion importé dans 22 fichiers | Comptage des imports | CONFIRMÉ |
| PERF-10 | Aucun cache serveur applicatif. Données mises en mémoire côté client (Zustand) | — | CONFIRMÉ |

## 3. Scalabilité

- **Un poste** : l'usage est confortable aux volumes d'une PME, de l'ordre de S à M. Au-delà de quelques milliers de factures, la connexion et la mémoire se dégradent d'après les mesures historiques. Le chargement intégral (PERF-01, PERF-02) en est la cause structurelle.
- **Plusieurs postes** : **non applicable en l'état**. Le multi-postes n'est pas opérationnel ([13](13-INTEGRATIONS-SYNC-AUDIT.md) §5).
- **Cloud** : un projet Supabase partagé par toutes les entreprises.
  - La performance de la RLS est le point de contention identifié (historique).
  - Le Hub lit avec la clé `service_role` des agrégats calculés par des fonctions SQL (`kpi_tenant_daily`, `hub_metric_value`).

## 4. Points de contention

1. Le processus du serveur Next (SQLite synchrone, file des actions).
2. La charge JSON de connexion.
3. La RLS côté cloud.
4. Le démarrage en développement (compilation à la demande). Il n'affecte pas les utilisateurs finaux.

## 5. Mesures à réaliser plus tard

Aucune n'a été exécutée ici. Toutes doivent se faire sur des **bases temporaires** :

| Mesure | Protocole proposé |
|---|---|
| Connexion et charge JSON à M et L **sur le code actuel** | Banc `tests/performance/audit-05/`, sur une copie générée |
| Démarrage de l'application construite (fenêtre visible) | Horodatage dans `main.log` ; 20 démarrages |
| Mémoire du renderer à M et L | Gestionnaire de tâches d'Electron, ou `process.getProcessMemoryInfo` |
| Durée d'une migration 10 → 14 sur une base L | Copie de base, mesure du temps et contrôle de `integrity_check` |
| Durée de la sauvegarde quotidienne sur une base L | `lib/backup.ts` sur une copie |
| RLS cloud | Laboratoire Supabase local uniquement |
