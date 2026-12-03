# Mission 05 — Feuille de route d'optimisation

Ce document complète [05-performance-audit.md](05-performance-audit.md) : les preuves sont détaillées dans le rapport et dans [05-benchmarks.md](05-benchmarks.md).

Chaque fiche suit les 13 rubriques demandées. Les noms de champs abrégés sont les suivants :
- **Prob.** : problème constaté ;
- **Preuve** : preuve ou mesure ;
- **Cause** : cause probable ;
- **Solution** : solution recommandée ;
- **Impact** : impact attendu ;
- **Diff.** : difficulté estimée ;
- **Régr.** : risques de régression ;
- **Dép.** : dépendances ;
- **Tests** : tests de validation nécessaires ;
- **Succès** : critères de réussite.

**Rien n'est engagé sans validation.**

---

## Ordre des missions

| # | Mission proposée | Contenu | Pourquoi dans cet ordre |
|---|---|---|---|
| 06 | Intégrité de la synchronisation et des sauvegardes | P0-1, P0-2, P0-3, P1-4 | Risque actif de perte de données comptables à chaque synchronisation |
| 07 | Sécurité et stabilité de l'environnement de développement | P1-9, P1-8, P2-9 | Correctifs connus ; l'environnement instable fausse aussi toute mesure |
| 08 | Chargement de connexion et pagination | P1-1, P1-2, P2-1 | Principal goulot mesuré ; demande des budgets de performance en place |
| 09 | Cloud : RLS et index de synchronisation | P1-3 | Gain × 10 à sémantique égale ; passe par la procédure de migration F3 |
| 10 | Périmètre et règles de synchronisation | P1-5, P2-2, P1-7 | Décisions métier (14 jours, livre, stock), puis convergence du schéma |
| 11 | Exactitude fiscale | P1-6 | Validation préalable de la règle par l'expert-comptable |
| 12 | Améliorations | P2-3 à P2-8, P3 | Après stabilisation |

---

## Fiches P0 — critiques

### P0-1 — Synchronisation destructrice

- **Priorité / module** : P0. `apps/desktop/lib/sync/CloudSyncService.ts` (`syncWithCloud`, `pushRowFallback`, garde du pull).
- **Prob.**
  - À chaque synchronisation, des factures (total ≤ 0 ou `FAC-066%/2026%`) sont supprimées physiquement, avec leurs lignes et les `audit_logs` correspondants, et la séquence 2026 est remise à 65.
  - Un document « suffixé » dont le numéro de base existe est supprimé avec **ses paiements et ses écritures du livre**.
  - Aucun filtre de tenant.
- **Preuve** : code non commité, absent de `HEAD` (`cabf247`), plus la contrainte `UNIQUE (tenant_id, number)` mesurée sur le laboratoire. L'enchaînement entre deux installations est au §12 du rapport.
- **Cause** : un correctif de données ponctuel (numéro `FAC-066/GM/2026`) a été transformé en règle permanente, et les collisions de numérotation hors ligne sont résolues par suppression.
- **Solution**
  - Retirer ces routines.
  - Traiter les collisions **sans supprimer** : numérotation par installation (préfixe ou plage par poste), ou numéro définitif attribué par le cloud, avec un numéro provisoire hors ligne si la DGI l'autorise. Sinon, file de conflits à arbitrer.
  - Utiliser uniquement le soft delete, et ne jamais remettre une séquence en arrière.
  - Pour le passé, inventorier les tombstones et les `audit_logs` supprimés.
- **Impact** : supprime un risque de perte silencieuse de ventes, de paiements et de traces d'audit.
- **Diff.** : élevée (règle de numérotation à décider).
- **Régr.** : doublons de numéros visibles tant qu'ils ne sont pas arbitrés ; documents déjà supprimés à restaurer.
- **Dép.** : décision métier sur la numérotation multi-postes ; sauvegarde vérifiée (P0-3).
- **Tests** : synchronisation à deux installations sur le **vrai** `syncWithCloud` (Supabase simulé), avec collision hors ligne. Invariants : aucune ligne `invoices`, `payments`, `ledger_entries` ou `audit_logs` supprimée, et séquences monotones.
- **Succès** : invariants verts ; plus aucune instruction `DELETE` sur des documents comptables dans la synchronisation (vérification par recherche dans le code).

### P0-2 — La lecture des factures écrit

- **Priorité / module** : P0. `lib/repositories/InvoiceRepository.ts` (`repairEmptyInvoicesIfNeeded`, appelée par `findAll`).
- **Prob.** : chaque lecture de la liste parcourt toutes les factures (sans filtre de tenant, avec un `COUNT` corrélé) et insère des lignes fabriquées dans les factures sans ligne.
- **Preuve** : code non commité ; coût inclus dans `getInvoices` (§9 du rapport).
- **Cause** : réparation d'une anomalie de données placée dans le chemin de lecture.
- **Solution** : retirer l'appel du chemin de lecture. Une migration ponctuelle, journalisée (rapport, audit et validation humaine), traitera les factures concernées, sans jamais fabriquer de lignes en silence.
- **Impact** : moins de parcours par lecture, plus aucune écriture implicite, cohérence comptable.
- **Diff.** : faible.
- **Régr.** : les factures sans ligne s'afficheront sans ligne : il faut un message explicite.
- **Dép.** : aucune.
- **Tests** : `getInvoices` ne modifie aucune ligne (comparaison avant et après sur la base de banc) ; tests unitaires existants.
- **Succès** : 0 écriture pendant une lecture.

### P0-3 — Sauvegardes incomplètes

- **Priorité / module** : P0. `apps/desktop/main/backup.js`, `main/server.js` (`killNextProcess`), `lib/db.ts` (fermeture).
- **Prob.**
  - Copie du seul fichier `.sqlite`, sans le `-wal`.
  - Serveur tué par `taskkill /F`, donc aucun point de contrôle.
  - En développement, sauvegarde d'une base inutilisée.
- **Preuve** : dates de fichiers mesurées. Le principal date du 16/11 et le WAL du 17/11. Les 7 sauvegardes dev sont identiques au 10/11.
- **Cause** : la copie de fichier ignore le mode WAL ; l'arrêt est forcé sans arrêt propre.
- **Solution**
  - Sauvegarde cohérente par l'API `backup()` de better-sqlite3 ou par `VACUUM INTO`, exécutée par le processus qui détient la base (serveur Next ou service dédié), avec un point de contrôle préalable.
  - Arrêt propre : SIGTERM, attente bornée du point de contrôle et de `close()`, puis `taskkill` en dernier recours.
  - En développement, sauvegarder la base réellement utilisée.
  - Rotation de 7 jours inchangée.
- **Impact** : les sauvegardes contiennent les dernières transactions.
- **Diff.** : moyenne.
- **Régr.** : arrêt légèrement plus long ; sauvegarde à déplacer hors du thread principal (évite aussi P2-5).
- **Dép.** : aucune.
- **Tests** : écrire N lignes, tuer le serveur, sauvegarder, restaurer, puis vérifier que les N lignes sont présentes ; `integrity_check` doit être `ok`.
- **Succès** : test de restauration réussi en conditions d'arrêt forcé.

---

## Fiches P1 — prioritaires

### P1-1 — Connexion : chargement intégral

- **Module** : `app/actions/dashboard.actions.ts` (`getInitialAppBootstrap`), `components/data-sync.tsx`, store, écrans de listes.
- **Prob.** : toutes les données sont chargées et sérialisées au login.
- **Preuve** : de 8 à 13 s et 62,8 Mo au niveau L ; 1,0 à 1,3 s (p95 jusqu'à 8 s) et 12,8 Mo au niveau M ; boucle bloquée 497 ms au niveau M.
- **Cause** : architecture « store complet » ; `Promise.all` sur des appels synchrones ; 4 périodes de tableau de bord.
- **Solution**
  - Charger à la connexion les paramètres, l'utilisateur et **une** période du tableau de bord.
  - Charger les listes à la demande, par module, avec une **pagination serveur par curseur** et des filtres et recherches côté serveur.
  - Charger les lignes et paiements au détail d'une facture.
  - Conserver les filtres de tenant dans chaque requête.
- **Impact** : temps de connexion divisé par plus de 10 aux niveaux M et L (estimé) ; mémoire du renderer bornée.
- **Diff.** : élevée (transversal : recherche, export, notifications, Copilot).
- **Régr.** : écrans qui supposent la liste complète (compteurs, badges, export).
- **Dép.** : budgets de performance en intégration continue (tests, n° 1).
- **Tests** : banc audit-05 niveau M ; tests d'écran ; E2E de navigation.
- **Succès** : connexion p95 ≤ 500 ms au niveau M et ≤ 1 s au niveau L ; charge JSON ≤ 1 Mo.

### P1-2 — Tableau de bord

- **Module** : `lib/repositories/MetricsRepository.ts`, `getDashboardMetrics`.
- **Prob.** : de 1,3 à 2,8 s par période au niveau L.
- **Preuve** : banc et plans (tris temporaires, `strftime(...) = ...`, `UPPER(status)`).
- **Cause** : prédicats non indexables, statuts hétérogènes, absence de statistiques.
- **Solution** : prédicats d'intervalle sur `date` (`date >= ? AND date < ?`), index `(tenant_id, date)` sur `payments` et `invoices` après vérification des plans, statuts normalisés (P3-1), `PRAGMA optimize` au démarrage.
- **Impact** : moins de 200 ms par période au niveau L (objectif).
- **Diff.** : moyenne.
- **Régr.** : **valeurs des indicateurs**.
- **Dép.** : P3-1 (statuts).
- **Tests** : **équivalence stricte des indicateurs avant et après** sur les bases S, M et L (mêmes nombres) ; plans sans parcours complet.
- **Succès** : indicateurs identiques ; p95 ≤ 200 ms au niveau L.

### P1-3 — RLS évaluée ligne par ligne (cloud)

- **Module** : politiques `tenant_isolation` de Supabase (11 tables).
- **Prob.** : pull de × 10 à × 16 ; comptage de × 700.
- **Preuve** : `EXPLAIN ANALYZE` sur le laboratoire (rapport §11).
- **Cause** : fonctions `SECURITY DEFINER` appelées directement, donc réévaluées à chaque ligne ; index sans `id` pour le tri.
- **Solution** : `USING ((tenant_id = (select current_tenant_id())) OR (select is_superadmin()))`, **même expression encapsulée** ; index `(tenant_id, server_updated_at, id)`.
- **Impact** : pull ≤ 50 ms par page avec RLS (objectif).
- **Diff.** : faible à moyenne (migration).
- **Régr.** : aucune sur la sémantique si l'expression reste identique ; plan à vérifier.
- **Dép.** : procédure de migration de la série F3 (pas de `db push`, transaction unique, réexport du schéma de production).
- **Tests** : **pgTAP 151/151**, `EXPLAIN ANALYZE` avant et après, isolation entre tenants.
- **Succès** : isolation inchangée ; tampons par ligne divisés par plus de 10.

### P1-4 — Robustesse de la synchronisation

- **Module** : `CloudSyncService.ts`, `components/cloud-sync-runner.tsx`, `app/actions/sync.actions.ts`.
- **Prob.**
  - Aucun délai maximal pour le push et le pull.
  - Famine de la quarantaine.
  - Une synchronisation bloquée fige toutes les Server Actions.
- **Preuve** : code ; documentation Next (`server-actions.md`, exécution séquentielle).
- **Cause** : la synchronisation est une Server Action, et le filtre de quarantaine s'applique après le `LIMIT`.
- **Solution**
  - `AbortSignal` et délai maximal sur chaque requête réseau.
  - Exclusion de la quarantaine dans le `WHERE`.
  - Synchronisation hors de la file des Server Actions : route handler authentifié ou processus Electron dédié.
  - Une seule synchronisation à la fois (verrou existant).
- **Impact** : l'interface ne gèle plus pendant une synchronisation.
- **Diff.** : moyenne.
- **Régr.** : gestion des sessions et de l'authentification sur le nouveau point d'entrée.
- **Dép.** : P0-1.
- **Tests** : Supabase simulé lent ou figé, avec délai respecté ; 250 lignes en quarantaine sans arrêt du push ; navigation possible pendant la synchronisation.
- **Succès** : délai maximal respecté à ± 10 % ; push complet malgré la quarantaine.

### P1-5 — Règle des 14 jours et périmètre synchronisé

- **Module** : licence, synchronisation (`localSchema.ts`).
- **Prob.** : la limite de 14 jours hors ligne n'existe pas ; le livre et le stock ne sont pas synchronisés.
- **Preuve** : `last_sync_at` et `license:last_checked_at` jamais lus ; `SYNC_TABLES` comprend 11 tables, sans `ledger_entries` ni `stock_movements`.
- **Cause** : exigence non implémentée.
- **Solution** : **décision métier** sur le comportement au-delà de 14 jours (lecture seule ? blocage de l'émission ?) et sur les données à synchroniser, puis implémentation et ADR.
- **Impact** : conformité aux contraintes du projet ; cohérence entre installations.
- **Diff.** : moyenne à élevée.
- **Régr.** : blocage d'utilisateurs légitimes : il faut un message et une procédure de reprise.
- **Dép.** : P0-1 et P1-4.
- **Tests** : horloge simulée à 13 et 15 jours ; synchronisation du livre entre deux installations.
- **Succès** : comportement conforme à la décision, tests verts.

### P1-6 — Arrondi des lignes (1 XAF)

- **Module** : `packages/database/src/fiscal/index.ts` (`computeItemTotal`, `computeTotals`, `computeTotalsByRegime`).
- **Prob.** : 0,29 % des lignes à quantité décimale sont arrondies à 1 XAF de moins, et 0,19 % des factures ont un total inférieur de 1 XAF.
- **Preuve** : banc fiscal (600 000 lignes, 200 000 factures).
- **Cause** : virgule flottante binaire (`0,29 × 50 = 14,4999…`).
- **Solution** : arithmétique entière, quantité en centièmes et arrondi exact, **sans changer la règle**, après confirmation par l'expert-comptable de la règle légale.
- **Impact** : totaux exacts.
- **Diff.** : faible (code), moyenne (validation).
- **Régr.** : écart avec les documents déjà émis ; **aucune modification rétroactive**.
- **Dép.** : validation comptable.
- **Tests** : propriété contre la référence BigInt (0 écart sur 1 million de cas) ; cas limites (0,005, 0,29 × 50, remises) ; non-régression sur les tests fiscaux existants.
- **Succès** : 0 écart ; tests fiscaux verts.

### P1-7 — Convergence du schéma SQLite

- **Module** : `lib/db/migrations/*`, `migrateLegacy.ts`.
- **Prob.**
  - Une base neuve n'a pas `UNIQUE(users.email)` ni `settings.tenant_id`.
  - Une base mise à jour n'a pas 7 index factures.
- **Preuve** : comparaison des index (rapport §10).
- **Cause** : migrations appliquées de manière conditionnelle, ou modifiées après coup.
- **Solution** : migration idempotente de « convergence » (création des index et colonnes manquants), sans modifier les migrations déjà appliquées ; test de comparaison des schémas.
- **Impact** : comportement identique d'une installation à l'autre.
- **Diff.** : faible à moyenne.
- **Régr.** : la création de `UNIQUE(email)` échoue si des doublons existent : il faut un contrôle préalable et un rapport.
- **Dép.** : P0-3 (sauvegarde avant migration).
- **Tests** : schéma neuf = schéma migré ; `updateSettings` sur base neuve.
- **Succès** : différence de schéma vide.

### P1-8 — Stabilité de l'environnement de développement

- **Module** : `apps/desktop/package.json` (`dev`), `next.config.mjs` (cache webpack), outillage.
- **Prob.** : 10 pertes de serveur, 13 OOM du renderer, serveur à 2,2 Go pour un plafond de 2,56 Go, fenêtre visible à 146 s au p95.
- **Preuve** : journaux et mesures mémoire.
- **Cause** : cause des pertes indéterminée. Pression mémoire de la machine ; cache webpack désactivé (crash `ArrayBuffer` du 02/11).
- **Solution**
  - Appliquer d'abord le protocole de reproduction (rapport §8).
  - Ensuite, essai contrôlé d'un cache webpack **en mémoire** (`cache: { type: 'memory' }`) ou de Turbopack, avec ADR.
  - Conserver la sortie de `next dev` dans un fichier.
- **Impact** : productivité ; mesures fiables.
- **Diff.** : moyenne.
- **Régr.** : retour du crash `ArrayBuffer` : test d'endurance de 4 h requis.
- **Dép.** : machine moins chargée pour valider.
- **Tests** : endurance de 4 h avec rechargements à chaud ; mémoire échantillonnée.
- **Succès** : 0 perte sur 4 h ; mémoire du serveur ≤ 1,5 Go.

### P1-9 — Mises à jour de sécurité

- **Module** : `apps/desktop/package.json`, `apps/web-hub/package.json`.
- **Prob.** : `electron` 42.11.2 (haute, correctif 42.11.18) et `next` 16.4.3 (modérée, correctif 16.4.6, avis `'use cache'` non exploitables actuellement).
- **Preuve** : `npm audit`, `next upgrade --agent=security`.
- **Cause** : versions figées.
- **Solution** : mises à jour de patch, environnement de développement arrêté ; aligner le Hub.
- **Impact** : surface d'attaque réduite.
- **Diff.** : faible.
- **Régr.** : faible (patch) ; ABI de better-sqlite3 à reconstruire pour Electron.
- **Dép.** : arrêt de l'environnement de développement.
- **Tests** : typecheck, suite unitaire, démarrage dev et prod, `next --version`.
- **Succès** : `npm audit --omit=dev` sans « high » sur `electron` ni `next`.

---

## Fiches P2 — améliorations

| ID | Module | Prob. et preuve | Solution | Impact | Diff. | Régr. | Dép. | Tests et succès |
|---|---|---|---|---|---|---|---|---|
| P2-1 | Repositories (audit, livre, listes) | 26 tris temporaires ; audit de page 1 à 343–358 ms au niveau L (`ORDER BY datetime(replace())`) ; pas d'`ANALYZE` | Horodatages ISO normalisés et index ; `PRAGMA optimize` ; index de tri ciblés | Moins de 50 ms au niveau L pour l'audit et moins de 100 ms pour le livre | Moyenne | Ordre d'affichage | P1-7 | Plans sans tri temporaire sur les requêtes chaudes ; mêmes résultats |
| P2-2 | `pushTable` | `SCAN` complet par lot ; `SELECT *` lit les images | Index partiel `WHERE synced_at IS NULL OR updated_at > synced_at` ; colonnes explicites | Push linéaire au lieu de quadratique (estimé) | Faible | Colonnes oubliées dans l'envoi | P0-1 | Plan `SEARCH` ; contenu poussé identique |
| P2-3 | `ai-copilot.actions.ts` | Contexte de 45,5 Ko (≈ 11 700 tokens) et 1,2 s locales au niveau L ; attente d'environ 45 s dans la file | Agrégats bornés indépendants du volume ; appel hors file des Server Actions ; délai global ≤ 15 s | Coût et latence stables | Moyenne | Pertinence des réponses | P1-4 | Taille de prompt ≤ 20 Ko au niveau L ; navigation possible pendant un appel |
| P2-4 | Shell, `Providers` | Module de page de 733 Ko ; recharts et supabase dans le chemin de démarrage (build ancien) | Remesurer sur un build neuf ; tableau de bord et tiroir Copilot en chargement différé ; `CloudSyncRunner` hors de `/login` | JS initial réduit | Faible à moyenne | Délai au premier clic (préchargement déjà ajouté) | Build neuf | Rapport de bundle ; LCP et INP mesurés |
| P2-5 | `main/backup.js`, journaux | Copie synchrone au démarrage ; marqueurs d'interface absents en production | Sauvegarde asynchrone (voir P0-3) ; journaliser `ready-to-show` et `report-ready` en production | Démarrage mesurable et non bloqué | Faible | — | P0-3 | Histogramme de démarrage en production |
| P2-6 | Code (59 `catch` silencieux), arrêt | Erreurs avalées ; « Exit Code 1 » en ERROR à chaque arrêt | Journal structuré ; niveau INFO pour l'arrêt volontaire | Diagnostic des incidents | Faible | Bruit de logs | — | Revue ; 0 `catch` vide sur les chemins comptables |
| P2-7 | Tests et outillage | Suites jamais exécutées ; test de synchronisation sur un modèle ; Vitest invalide ; pas de lint ; échec sous Git Bash | Réintégrer les suites ; réparer `npm ls` ; ESLint ; documenter PowerShell | Couverture réelle | Moyenne | Tests rouges révélés | — | `npm ls` sans « invalid » ; suites exécutées en intégration continue |
| P2-8 | Index SQLite | Index préfixes redondants (lignes ×3, audit, livre) | Supprimer après mesure du gain en écriture | Écritures plus rapides | Faible | Plans modifiés | P1-7 | Banc d'écriture ; plans inchangés |
| P2-9 | `lib/env.ts` | `NEXT_PUBLIC_GEMINI_API_KEY` accepté (la clé serait intégrée au client) | Refuser les variables `NEXT_PUBLIC_*` pour les secrets | Aucune fuite de clé | Faible | Configuration existante | — | Recherche dans le build : aucune clé |

## Fiches P3 — long terme

| ID | Sujet | Proposition | Condition |
|---|---|---|---|
| P3-1 | Statuts hétérogènes (`CANCELLED`/`cancelled`, `CONVERTI`, `EN_ATTENTE`…) | Énumération unique, migration de données | Tests d'équivalence des filtres et des indicateurs |
| P3-2 | Outillage React et Next | Turbopack (dev), React Compiler (installé, inactif), `Intl.Collator` partagé | ADR et mesures avant et après |
| P3-3 | Hygiène | 2 cycles d'import ; dépendances directes non importées (`@react-pdf/font`, `@react-pdf/primitives`, `class-variance-authority`, `autoprefixer`) | Vérifier le build avant de retirer |

## À éviter ou à ne pas faire

- **Virtualiser les listes** : la pagination côté client suffit, et la pagination serveur (P1-1) règle la cause.
- **Optimiser `computeTotals`** : 0,08 ms pour 10 000 lignes.
- **Mettre en cache les Server Actions entre utilisateurs ou tenants**, ou ajouter `'use cache'` sur des données métier sans clé de tenant.
- **Paralléliser les écritures de synchronisation** : la cohérence et l'ordre des écritures sont prioritaires.
- **Simplifier la RLS** (retirer `is_superadmin()`, désactiver la RLS pour le pull) : l'encapsulation `(select …)` suffit.
- **Augmenter `--max-old-space-size`** pour masquer le chargement intégral.
- **Réécrire `ai-copilot.actions.ts`** pour sa seule taille.
