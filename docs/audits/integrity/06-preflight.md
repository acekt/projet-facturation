# Mission 06 — Préflight : intégrité des données, synchronisation et sauvegardes

| | |
|---|---|
| Date | 18 novembre 2026 |
| Étape | **A : diagnostic et plan**, en lecture seule. Aucun code métier ni aucune base réelle n'a été modifié. |
| Référentiel | `main` à `cabf247`, 153 fichiers modifiés et 59 non suivis (non commités), dont les livrables de l'audit 05 |
| Expériences | Bases SQLite **temporaires** et cloud Supabase **simulé**. Le **vrai** code de l'arbre de travail est exécuté. Résultats dans [`data/`](data/), scripts dans [`experiments/`](experiments/). |

---

## 1. Résumé exécutif

Les trois problèmes P0 et le problème P1-4 de l'audit 05 sont **confirmés par l'exécution du code réel**, pas seulement par sa lecture.

| Problème | Verdict | Preuve principale (expérience) |
|---|---|---|
| **P0-1** : synchronisation destructrice | **Confirmé, plus grave que décrit** | Les quatre expériences ci-dessous |
| **P0-2** : la lecture écrit | **Confirmé** | Une seule lecture `findAll` (tenant 1) = **3 écritures**, dont des lignes inventées et **une écriture dans une facture d'un autre tenant** |
| **P0-3** : sauvegarde incomplète | **Confirmé** | Copie de fichier = **1 000 lignes sur 1 500** (le WAL est perdu) avec `integrity_check = ok`. `backup()` et `VACUUM INTO` : 1 500/1 500. |
| **P1-4** : délais et quarantaine | **Confirmé** | 250 lignes en quarantaine ⇒ **0 sur 10** lignes saines poussées. Une requête figée ⇒ synchronisation non terminée après 5 s, verrou conservé, synchronisations suivantes refusées. |

Détail des expériences P0-1 :

- **S2.** Une facture **payée** et légitime `FAC-066/PA/2026` est supprimée physiquement avec son paiement (cascade SQLite). Il en va de même d'une facture à 0. L'audit passe de 3 traces à 1, l'écriture du livre devient orpheline et la séquence 2026 passe de **120 à 65**.
- **S1.** Deux installations hors ligne émettent `FAC-0100` : la vente de A **disparaît définitivement du cloud et de B**, et la facture de B est **renumérotée deux fois sans avertissement**.
- **S5.** Une vente payée de 236 000 XAF est supprimée localement avec **son paiement et son écriture**.

Faits nouveaux, par rapport à l'audit 05 :
1. **Le risque est actif aujourd'hui.** La base de développement s'est synchronisée avec le projet Supabase configuré le **17/11 à 23:25 UTC**. Les routines destructrices s'exécutent donc toutes les 5 minutes tant que l'application de développement est ouverte et connectée. Aucune cible n'existe aujourd'hui dans la base locale (aucune facture suffixée, à 0 ou `FAC-066`), mais la garde du pull **supprimerait du cloud** toute facture à 0 venant d'une autre installation.
2. **Les séquences de numérotation ne sont pas synchronisées.** `getNextNumber` ne consulte que la séquence locale. Une seconde installation émet donc des numéros déjà utilisés, soit avec un échec `UNIQUE` local, soit avec une collision au cloud traitée de façon destructrice.
3. **Une sauvegarde correcte existe mais n'est jamais appelée.** `lib/backup.ts` (`createVerifiedBackup`) utilise l'API `backup()` et vérifie l'intégrité, mais **aucun code** ne l'appelle. Seule tourne la copie de fichier d'Electron.
4. **Le cloud n'a aucune clé étrangère** sur les tables métier. Les suppressions distantes laissent lignes et paiements orphelins, et **les autres installations ne sont jamais informées** des suppressions (aucun « pull » de tombstones).
5. **Ces routines ne sont couvertes par aucune ADR** et **contredisent l'ADR-0035** (suppression logique uniforme, refus des suppressions physiques « qui font perdre l'historique comptable »).

**Mesure conservatoire recommandée tout de suite**, décision qui te revient (aucune action n'a été faite de mon côté) : ne plus lancer l'application de développement **connectée au cloud** tant que l'étape B n'est pas appliquée, et vérifier si le projet Supabase de `.env.local` est celui de production.

**Verdict : PLAN VALIDABLE SOUS RÉSERVES** (§20).

---

## 2. Inventaire Git (phase 0)

**État** :
- branche `main`, `HEAD` `cabf247` (09/11, fusion de la PR #202) ;
- **0 fichier indexé**, **153 modifiés**, **59 non suivis** ;
- **2 stash** (préexistants, non touchés).

Répartition des fichiers modifiés :

| Zone | Nombre |
|---|---|
| `apps/desktop/components` | 69 |
| `apps/desktop/lib` | 30 |
| `apps/desktop/app` | 25 |
| `packages` | 13 |
| `apps/desktop/tests` | 10 |
| Divers (`package.json`, `next.config.mjs`, `tsconfig.json`, `.env.example`, `main/ipc.js`) | 6 |

**Série F3/E1** :
- elle est **hors de `main`**, dans le worktree `facturier-sec-f3` (branche `security/f3-rls-platform-admins`, `a153637` identique au distant, **0 modification**) ;
- ses 12 fichiers sont intacts, et ses migrations `20261117120000/130000/140000` **ne sont pas** dans `main` ;
- dans `main`, `supabase/tests/database/tenant_isolation_rls.test.sql` (non suivi, 229 lignes, md5 `f6cd3a43`) est l'**ancienne** version rouge de la mission 03. Celle de F3 est différente (810 lignes, `b76959eb`).

### 2.1 Fichiers liés aux P0 et P1-4

| Chemin | État Git | Nature | Fonction | Travail d'origine | Risque | Recommandation |
|---|---|---|---|---|---|---|
| `apps/desktop/lib/sync/CloudSyncService.ts` | modifié (+227) | Ajout des routines « fantômes », du dédoublonnage par suffixe et des gardes de pull | Synchronisation | Travail en cours non commité, sans ADR | **Critique** | À corriger (étapes 2 et 4) |
| `apps/desktop/lib/repositories/InvoiceRepository.ts` | modifié (+80) | Ajout de `repairEmptyInvoicesIfNeeded` dans `findAll` | Lecture des factures | Travail en cours | **Critique** | À corriger (étape 3) |
| `apps/desktop/main/backup.js` | non modifié | Copie de fichier, rotation par date de modification | Sauvegarde Electron | Commité | Élevé | À corriger (étape 1) |
| `apps/desktop/main/server.js` | non modifié | `utilityProcess.kill()` puis `taskkill /T /F` | Arrêt du serveur | Commité | Élevé | À corriger (étape 1) |
| `apps/desktop/main.js` | non modifié | `before-quit` et `window-all-closed` → `killNextProcess` | Cycle de vie | Commité | Moyen | À corriger (étape 1) |
| `apps/desktop/lib/db.ts` | modifié (+23, résolution du chemin en dev) | Connexion unique, fermeture sur SIGINT, SIGTERM et exit | Base locale | Travail en cours (chemin) | Moyen | Ajout ciblé (arrêt propre) |
| `apps/desktop/lib/backup.ts` | modifié (+17, tri) | `createVerifiedBackup` (API `backup()`) **non appelée** | Sauvegarde serveur | Travail en cours | Faible | À réutiliser et compléter |
| `apps/desktop/app/actions/sync.actions.ts` | modifié (+78) | Verrous et cooldown de l'action | Déclenchement | Travail en cours | Moyen | Non modifié à l'étape B (sauf décision) |
| `apps/desktop/components/cloud-sync-runner.tsx` | modifié | Planification client (8 s, 5 min) | Déclenchement | Travail en cours | Faible | Modification minime (afficher les conflits) |
| `apps/desktop/lib/sync/localSchema.ts` | non modifié | `SYNC_TABLES` (11 tables), `ensureSyncSchema` | Schéma de synchronisation | Commité | Moyen | Non modifié (nouvelle migration à la place) |
| `apps/desktop/lib/api/numbering.ts` | non modifié | Séquence **locale** uniquement | Numérotation | Commité | Élevé (décision) | Non modifié sans décision métier |
| `apps/desktop/lib/db/migrations/index.ts` | modifié (+2, migration 0011) | Liste des migrations | Migrations | Travail en cours | Moyen | Ajout d'une ligne (0012) |
| `apps/desktop/scripts/deduplicate-database.js`, `clean-db-anomalies.js` | **non suivis** | 12 et 7 `DELETE`/`UPDATE` | Maintenance de données | Inconnu | **Élevé s'ils sont exécutés** | Ne pas exécuter ni modifier ; à revoir séparément |
| `docs/decisions/0070` à `0086`, `0088` | non suivis | ADR de travaux en cours (0088 : session précédente) | Documentation | Divers | Faible | Conserver |
| `docs/audits/performance/**`, `apps/desktop/tests/performance/audit-05/**` | non suivis | Livrables de l'audit 05 | Audit | Mission 05 | Nul | Conserver |
| `docs/audits/integrity/**` | non suivi (nouveau) | Ce préflight, ses expériences et ses données | Audit | Mission 06 | Nul | Conserver |

### 2.2 Autres fichiers modifiés ou non suivis (hors périmètre)

- **Interface** : 69 composants, 25 fichiers `app`, `globals.css`.
- **Actions métier** : clients, avoirs, tableau de bord, factures, livre, paiements, devis, services, configuration, partage, utilisateurs.
- **Services** : `InvoiceService` +331, `QuoteService`, `CreditNoteService`…
- **Store**, `packages/ui`, `packages/database/src/types`.
- **14 tests unitaires non suivis**, le Copilot (non suivi), la migration `0011` (non suivie).
- **Mes modifications de la session précédente** : shell, déconnexion, connexion, ADR-0088, test de déconnexion.

**Ils ne relèvent pas des P0**, à une exception près : `InvoiceService` (+331) n'a pas de rôle de réparation identifié. Seul `InvoiceRepository.findAll` écrit pendant une lecture. Recommandation : **conservation intégrale, sans commit groupé**.

---

## 3. Confirmation de chaque problème

Toutes les expériences ont porté sur des bases temporaires (`…/scratchpad/06`, marquées `.cree-par-mission-06`), avec le code réel, `@/lib/db` simulé et `fetch` intercepté.

### P0-1 — Confirmé

**S1 — deux installations hors ligne, même numéro** ([données](data/results-p0-1-sync-S1-S4.json)) :

| Étape | Effet observé |
|---|---|
| Synchronisation A n° 1 | `FAC-0100` (A) arrive dans le cloud |
| Synchronisation B n° 1 | Collision `23505` : la facture de B est **renommée** `FAC-0100/PA/2026-B200`, localement et dans le cloud. Au pull, la facture de A est **considérée comme un doublon** et **une tombstone est créée** pour elle. Ses lignes et son paiement échouent sur une clé étrangère. |
| Synchronisation B n° 2 | La tombstone est poussée : **la facture de A est supprimée du cloud** |
| Synchronisations A n° 2 et 3 | Symétriquement, A pose une tombstone sur la facture de B puis la **supprime du cloud** : le cloud n'a plus aucune facture et garde **2 paiements orphelins** |
| Synchronisation B n° 3 | Dédoublonnage sans canonique : B **remet son numéro à `FAC-0100/PA/2026`** et le repousse |
| **État final** | La vente A n'existe que sur A. Elle n'est **plus jamais renvoyée**, car elle n'est plus « sale », et elle est absente du cloud et de B. La vente B a été renumérotée deux fois. Les deux installations divergent. |

**S2 — règles codées en dur :**
- avant : `FAC-066/PA/2026` (50 000, payée), `FAC-0101` (total 0), `FAC-0102` (75 000, payée) ; séquence 120 ; 3 traces d'audit ;
- après **une** synchronisation : seule `FAC-0102` subsiste ; paiements de 2 à 1 (cascade) ; livre à 2 (une écriture orpheline) ; audit de 3 à 1 ; **séquence à 65**.

La prochaine facture, numérotée 066, correspondra à nouveau au motif et sera supprimée : **boucle de destruction**.

**S5 — chemin de dédoublonnage** ([données](data/results-p0-1-sync-S5.json)) :
- B possède la facture canonique de A (tirée du cloud) et sa propre vente suffixée `-B500`, payée, avec une écriture au livre ;
- **une** synchronisation : vente B, **paiement et écriture supprimés** ; rien n'est envoyé au cloud.

L'état d'entrée a été construit directement. En effet, la contrainte locale `UNIQUE(invoices.number)` empêche de le reproduire par la saisie, et la garde du pull pose une tombstone sur le canonique plutôt que de l'insérer (S1). Ce chemin reste atteignable avec des données héritées ou par l'enchaînement collision → renommage.

### P0-2 — Confirmé

Expérience [`data/results-p0-2-read.json`](data/results-p0-2-read.json) : `InvoiceRepository.findAll(admin T1, 'admin', T1)`.

- **3 changements SQLite** pendant la lecture (`total_changes()`), et 0 à la deuxième lecture.
- **Lignes inventées** :
  - facture sans devis : ligne « Sans ligne, sans devis », 1 × 100 000, fabriquée à partir de `subtotal` ;
  - facture issue d'un devis : ligne copiée du devis ;
  - **facture du tenant T2** : ligne fabriquée, 55 000. **Écriture inter-tenant pendant une lecture du tenant T1.**
- Les en-têtes de facture restent inchangés.
- Aucun autre chemin de lecture ne contient de réparation (recherche de `repair`, `backfill` et `heal`).

### P0-3 — Confirmé

Expérience [`data/results-p0-3-backup.json`](data/results-p0-3-backup.json), base WAL avec 1 000 lignes reportées dans le fichier principal et 500 restées dans le WAL :

| Méthode | Lignes | `integrity_check` |
|---|---|---|
| A. `fs.copyFileSync` du `.sqlite` (méthode **actuelle** de `main/backup.js`) | **1 000 sur 1 500** | **ok**, la vérification actuelle **ne voit pas la perte** |
| B. `db.backup()` (`lib/backup.ts`, non branchée) | 1 500 | ok |
| C. `VACUUM INTO` | 1 500 | ok |
| D. `backup()` pendant 20 000 écritures d'un **autre processus** | instantané cohérent (1 500), 58 ms | ok |
| E. Copie de fichier après **arrêt brutal** d'un écrivain | 21 500 (manque 300) | ok |
| E'. Base vivante rouverte (rejeu du WAL) | **21 800 : rien de perdu dans la base vivante** | — |
| F. `backup()` après arrêt brutal | 21 800 | ok |
| G. Restauration de F dans un autre dossier | **identique** (nombre, somme, somme des identifiants) | ok |
| H. La copie conserve-t-elle la date de la source ? | **Oui** : rotation par date de modification non fiable | — |

Code confirmé :
- `main/backup.js` copie le seul fichier principal, puis fait la rotation par `mtime` ;
- `killNextProcess` appelle `nextProcess.kill()` puis `taskkill /pid … /T /F` ;
- `lib/db.ts` ne ferme proprement la base (point de contrôle `TRUNCATE` + `close`) que sur `exit`, `SIGINT`, `SIGTERM`, `SIGHUP` ou `SIGBREAK`, ce que l'arrêt forcé Windows ne déclenche pas.

En dev, Electron sauvegarde `userData/data/database.sqlite`, inchangée depuis le 10/11, alors que le serveur utilise `apps/desktop/data/database.sqlite` : **les 7 sauvegardes de dev sont des copies d'une base inutilisée**.

### P1-4 — Confirmé

| Point | Constat |
|---|---|
| Quarantaine (S3) | 250 lignes en quarantaine suivies de 10 lignes saines : **0 sur 10 poussées, 10 en attente**. Le filtre est appliqué *après* `LIMIT 200`. |
| Délais (S4) | `upsert` figé : `syncWithCloud` **non terminée après 5 s**, verrou `isSyncRunning = true`, seconde synchronisation `skipped / already_running`. Seuls le contexte (15 s) et les membres (30 s) ont un délai maximal. |
| `AbortSignal` | Disponible : postgrest-js 2.117.3 expose `.abortSignal()`. |
| File des Server Actions | `runCloudSync` est une Server Action, donc exécutée en série avec les autres actions de la fenêtre. Documentation Next `server-actions.md` ; confirmation par la mesure indisponible sans lancer l'application. |

---

## 4. Analyse du flux de synchronisation

`syncWithCloud(token, { force })` (`CloudSyncService.ts`, l. 671 à 832), dans l'ordre :

1. **Verrou module** (`getCloudSyncLockState`) et refroidissement de 60 s. `runCloudSync` (Server Action) ajoute son propre verrou.
2. **Contexte** (délai de 15 s) : `auth.getUser`, `profiles`, éventuellement `provision_tenant`, `tenants` (licence et suspension). `tenantId` est celui du **cloud**.
3. **Dérive d'horloge** (`fetch /rest/v1/`), simple avertissement au-delà de 120 s. Contrôle d'isolation locale (`checkTenantIsolation`, comptage seul).
4. **Nettoyage « fantômes »** : suppressions physiques et remise de séquence, **sans filtre de tenant** (§5, n° 1 à 5).
5. **Dédoublonnage des suffixes** sur `invoices`, `quotes` et `credit_notes` : suppressions ou renumérotation (§5, n° 6 à 12).
6. **Membres en attente** (admin, délai de 30 s).
7. **Push en parallèle** :
   - d'abord les parents (`settings`, `clients`, `services`, `quotes`, `invoices`, `credit_notes`, `audit_logs`), puis les enfants (`*_items`, `payments`) ;
   - lots de 200 (`synced_at IS NULL OR updated_at > synced_at`), avec rattachement des lignes orphelines au tenant (`UPDATE … SET tenant_id`) ;
   - en cas d'erreur, `pushRowFallback` reprend ligne à ligne, avec **renommage `-XXXX`** en cas de collision `23505`.
8. **Tombstones** : `DELETE` distant filtré par `tenant_id`, puis suppression de la tombstone locale.
9. **Pull en parallèle**, parents puis enfants :
   - curseur composite `(server_updated_at, id)`, pages de 1 000, une transaction par page ;
   - **gardes** : factures à total ≤ 0 ou `FAC-066/GM/2026` reçoivent une tombstone ; doublon documentaire, tombstone et document ignoré ; client ou service de même nom, identifiant réaffecté ;
   - LWW sur `updated_at` ;
   - erreurs isolées dans `sync_failures`.
10. **Canal Hub** (annonces, drapeaux), puis `last_sync_at`, puis télémétrie.

**Tables non synchronisées** : `ledger_entries`, `stock_movements`, `sequences`, `users`, ainsi que les quantités de stock. **Aucune propagation des suppressions** vers les autres installations.

---

## 5. Suppressions et modifications physiques

| N° | Emplacement | Instruction | Déclencheur | Filtre de tenant | Propagation |
|---|---|---|---|---|---|
| 1 | `syncWithCloud`, nettoyage | `DELETE FROM invoice_items WHERE invoiceId = ?` | Facture `total <= 0` **ou** `number LIKE 'FAC-066%/2026%'` | **Non** | Tombstone, donc `DELETE` cloud |
| 2 | idem | `DELETE FROM invoices WHERE id = ?`, puis **cascade SQLite** sur `payments` et `invoice_items` | idem | **Non** | idem |
| 3 | idem | `DELETE FROM audit_logs WHERE details LIKE '%FAC-066/GM/2026%' OR entityId IN (…)` | idem | **Non** | `audit_logs` est synchronisée, mais aucune tombstone n'est créée pour l'audit |
| 4 | idem | `UPDATE sequences SET current_value = 65 WHERE name='invoice' AND last_year=2026 AND current_value > 65` | Au moins une facture « fantôme » | — | **Remise en arrière de la numérotation** |
| 5 | idem | Échec silencieux si un **avoir** référence la facture (FK `NO ACTION`) : toute la transaction est annulée et l'opération retentée à chaque cycle | — | — | — |
| 6 | Dédoublonnage | `DELETE FROM invoice_items WHERE invoiceId = <suffixé>` (ou `UPDATE … SET invoiceId = <canonique>` si le canonique n'a pas de ligne) | Numéro `*-XXXX` + canonique local | Non | — |
| 7 | idem | `DELETE FROM payments WHERE invoiceId = <suffixé>` | idem | Non | — |
| 8 | idem | `DELETE FROM ledger_entries WHERE linkedInvoiceId = <suffixé>` | idem | Non | Livre non synchronisé : **perte définitive** |
| 9 | idem | `DELETE FROM quote_items` / `credit_note_items` du suffixé, ou leur réaffectation | idem (devis, avoirs) | Non | — |
| 10 | idem | `DELETE FROM <invoices / quotes / credit_notes> WHERE id = <suffixé>` | idem | Non | Tombstone, donc `DELETE` cloud |
| 11 | idem | `UPDATE <table> SET number = <numéro de base>` | Numéro suffixé **sans** canonique local | Non | **Renumérotation** silencieuse, repoussée |
| 12 | `pushRowFallback` | `UPDATE <table> SET number = <numéro>-XXXX` (et `upsert` distant) | `23505` sur `UNIQUE (tenant_id, number)` | — | **Renumérotation** d'un document fiscal |
| 13 | Garde du pull | `INSERT INTO sync_tombstones ('invoices', id)` | Facture distante `total <= 0` ou `FAC-066/GM/2026` | Requête filtrée par tenant | `DELETE` cloud au cycle suivant |
| 14 | Garde du pull | `INSERT INTO sync_tombstones (<table>, id)` | Document distant dont le numéro de base existe localement | idem | `DELETE` cloud |
| 15 | `pushTombstones` | `sb.from(t).delete().eq('tenant_id', T).in('id', …)` | Toute tombstone | Oui (distant) | Les autres installations ne sont pas informées ; orphelins dans le cloud (aucune FK) |
| 16 | Garde du pull (clients, services) | Réaffectation de l'identifiant entrant vers l'identifiant local de même nom | Même `LOWER(TRIM(name))` | Oui | Fusion silencieuse de deux clients homonymes |
| 17 | `pushTable` | `UPDATE <table> SET tenant_id = ? WHERE tenant_id IS NULL OR ''` | Chaque push | — | Rattachement de lignes orphelines au tenant du cloud |
| 18 | `InvoiceRepository.findAll` | `INSERT INTO invoice_items …` | Toute lecture de la liste | **Non** (balayage) | Lignes inventées, puis poussées au cloud |

**Cascades SQLite** (mesurées) :
- `payments` et `invoice_items` → `invoices` : `ON DELETE CASCADE` ;
- `quote_items` → `quotes` et `credit_note_items` → `credit_notes` : `CASCADE` ;
- `credit_notes` → `invoices` : `NO ACTION` ;
- `ledger_entries` : aucune clé étrangère, donc orphelins.

**Cloud** (laboratoire) : **aucune clé étrangère** entre les tables métier.

---

## 6. Collisions de numérotation

**Mécanisme.**
- Le numéro vient de `getNextNumber` (séquence **locale**, non synchronisée).
- Localement, `UNIQUE(invoices.number)` interdit le doublon. Une installation qui a déjà tiré un numéro échouera à le réémettre : l'erreur arrive à la création, et la séquence avance ou non selon l'appelant.
- Entre installations hors ligne, la collision n'apparaît qu'au cloud (`UNIQUE (tenant_id, number)`), où elle est aujourd'hui « résolue » par renommage, puis tombstones, puis suppressions.

Options. **La décision métier et fiscale revient à l'entreprise et à son expert-comptable** ; je n'en retiens aucune à ce stade.

| Option | Principe | Factures déjà émises | Obligations fiscales (à confirmer DGI) | Séquences | Unicité cloud | Synchronisation |
|---|---|---|---|---|---|---|
| **1. Série par installation** | Préfixe ou code de poste dans le numéro (par exemple `FAC-P2-0100/PA/2026`) | Inchangées | Plusieurs séries parallèles : admissibilité à vérifier | Locales, sans conflit possible | Garantie par construction | Simple, sans arbitrage |
| **2. Numéro définitif attribué par le cloud** | Numéro réservé ou attribué par le serveur (RPC transactionnelle) | Inchangées | Série unique, conforme si l'émission hors ligne reste possible | Centralisées | Native | Ne fonctionne pas hors ligne pour l'émission définitive |
| **3. Numéro provisoire hors ligne** | Brouillon numéroté provisoirement, numéro définitif à la synchronisation | Inchangées | **Une facture remise au client doit porter son numéro définitif** : à confirmer | Cloud | Native | Renumérotation contrôlée, à la synchronisation |
| **4. Quarantaine non destructive** | Le document en collision n'est **ni renommé ni supprimé** ; il reste local, marqué « en conflit » | Inchangées | Aucune modification de document émis | Inchangées | Préservée (pas d'envoi) | Bloque l'envoi du seul document en conflit |
| **5. Arbitrage humain** | Écran listant les conflits avec choix explicite et traçé (renuméroter, annuler par avoir…) | Selon la décision, tracée | Conforme si chaque action est documentée | — | — | Reprise après arbitrage |

**Recommandation technique.** Elle est indépendante de la règle finale.
- Appliquer **4 + 5 immédiatement** : aucun document n'est plus renommé ni supprimé automatiquement, et les conflits deviennent visibles.
- Préparer la décision entre 1, 2 et 3. Les options 1 et 2 sont compatibles avec le hors ligne (série par poste) ou exigent un réseau pour émettre.

---

## 7. Tombstones

- **Création** :
  - le nettoyage « fantômes » (§5, n° 1) ;
  - le dédoublonnage (n° 10) ;
  - les gardes du pull (n° 13 et 14) ;
  - les suppressions applicatives, à vérifier service par service. Le projet prévoit la suppression logique (`deletedAt`).
- **Consommation** : `pushTombstones` fait un `DELETE` distant, puis supprime la tombstone locale.
- **Défauts** :
  1. une tombstone **efface un document émis par une autre installation** (S1) ;
  2. la suppression distante **n'est pas propagée** : les autres installations gardent leur copie, et le cloud et les postes divergent ;
  3. le cloud sans clé étrangère garde **lignes et paiements orphelins** ;
  4. au pull, les enfants d'un parent ignoré échouent en boucle (FK locale), ce qui alimente `sync_failures` puis la quarantaine.
- **Principe cible** :
  - pour les documents comptables, **aucune** suppression physique distante ni locale, uniquement `deletedAt` synchronisé, conformément à l'ADR-0035 ;
  - les tombstones sont réservées aux cas non comptables documentés.

---

## 8. Effets de bord des lectures

- **Seul chemin trouvé** : `InvoiceRepository.findAll` → `repairEmptyInvoicesIfNeeded`. Il est appelé par `getInvoices`, et donc par `getInitialAppBootstrap` à chaque connexion.
- **Comportement** :
  - balayage de toutes les factures non supprimées à total > 0 sans ligne, **tous tenants confondus** ;
  - insertion de lignes copiées du devis ou d'**une ligne inventée** égale à `subtotal`, puis à `taxBase`, puis à `total` ;
  - dans un `try/catch` silencieux.
- **Séparation cible** :
  - **Lecture** : `findAll` ne fait que lire.
  - **Détection** : une fonction en lecture seule renvoie les factures sans ligne. Elles peuvent être signalées, par exemple par un badge « incomplète », sans changer leur contenu.
  - **Réparation** : un outil distinct, en simulation par défaut (dry-run), produit un rapport et ne crée **jamais de ligne financière automatiquement**. Chaque décision est tracée, et une validation humaine est requise avant toute écriture.
  - **Migration de données** : une décision explicite, traitée hors de cette mission.

---

## 9. Sauvegarde et arrêt

| Élément | Dev | Production |
|---|---|---|
| Base utilisée par le serveur | `apps/desktop/data/database.sqlite` (niveau 2, `next dev` lancé à part) | `userData/data/database.sqlite` (`ELECTRON_USERDATA_PATH` transmis par Electron) |
| Base sauvegardée par Electron | `userData/data/database.sqlite` (**pas la bonne**) | `userData/data/database.sqlite` |
| Moment | Démarrage d'Electron, avant le serveur | Démarrage d'Electron, **avant** le serveur |
| Méthode | `fs.copyFileSync` du fichier principal **sans le WAL** | idem, puis `integrity_check`, qui ne détecte pas la perte |
| Propriétaire de la connexion | Processus `next dev` | Processus `utilityProcess` (serveur standalone) |
| Arrêt | Ctrl+C dans le terminal (SIGINT, donc point de contrôle) | `utilityProcess.kill()` puis `taskkill /T /F` : **aucun point de contrôle** |
| Rotation | 7 fichiers par date de modification (**conservée par la copie**) | idem |
| Restauration | **Aucun mécanisme** | **Aucun mécanisme** |

Conséquences :
- **La base vivante ne perd rien** : le WAL est rejoué à l'ouverture (expérience E').
- **Les sauvegardes peuvent omettre toute la dernière session** : les écritures restées dans le WAL au moment du `/F` ne sont pas dans le fichier copié au démarrage suivant.

---

## 10. Architecture de sauvegarde recommandée

**Principe : la sauvegarde est faite par le processus qui possède la connexion**, c'est-à-dire le serveur Next, avec l'API `backup()`. Electron ne copie plus la base.

1. **Déclenchement** : `instrumentation.ts` → `register()` (Node uniquement), appelé une fois au démarrage de chaque serveur, en dev comme en standalone, d'après la documentation Next installée.
   - Lance, **sans bloquer** le service, une sauvegarde quotidienne si elle n'existe pas encore pour la date du jour. La base vient d'être ouverte, donc le WAL est rejoué.
   - L'API `backup()` reste cohérente pendant des écritures concurrentes (expérience D).
2. **Méthode** : `createVerifiedBackup` existante, complétée :
   - (a) `integrity_check` ;
   - (b) **comparaison des comptages** de `invoices`, `invoice_items`, `payments`, `ledger_entries`, `credit_notes` et `audit_logs` entre la source et la copie, au même instant (`backup()` fournit un instantané) ;
   - (c) écriture dans un fichier temporaire, puis renommage, ce qui évite toute sauvegarde partielle ;
   - (d) **rotation seulement après la réussite de la nouvelle sauvegarde, triée par date contenue dans le nom de fichier** (pas par date de modification) ; jamais de suppression si la nouvelle sauvegarde a échoué.
3. **Dossier** :
   - production : `ELECTRON_USERDATA_PATH/backups`, inchangé ;
   - dev : à côté de la base réellement utilisée (`apps/desktop/data/backups`, déjà ignoré par Git, à vérifier).
4. **Arrêt propre** :
   - Electron envoie `facturier:shutdown` au `utilityProcess` (`postMessage`) ;
   - `lib/db.ts` écoute `process.parentPort`, fait un point de contrôle WAL (`TRUNCATE`), ferme la connexion et termine le processus avec le code 0 ;
   - Electron **attend la fin du processus pendant 5 s au plus** (`before-quit` avec `preventDefault`, puis `app.quit()`) ;
   - `taskkill /F` n'intervient qu'en **dernier recours**, et ce cas est journalisé.
5. **`VACUUM INTO`** : sans intérêt pour la sauvegarde courante (plus lent et sans gain de cohérence) ; utile pour une exportation compactée.

---

## 11. Analyse P1-4 et décisions d'architecture

| Mesure | Étape B | Commentaire |
|---|---|---|
| Quarantaine exclue **dans le `WHERE`** (`AND id NOT IN (SELECT record_id FROM sync_failures WHERE table_name = ? AND attempts >= 5)`) | Oui | Supprime la famine de S3. Ordre déterministe ajouté (`ORDER BY rowid`). |
| Délai maximal par requête réseau (`.abortSignal(AbortSignal.timeout(…))`) sur les `upsert`, `select` et `delete` de push, pull et tombstones | Oui | Une requête expirée lève une erreur ; elle est consignée et la table est reprise au cycle suivant. |
| Plafond global d'une synchronisation | Oui | Garantit la libération du verrou (`finally`) même si une promesse ne se termine jamais. |
| Reprise idempotente | Vérifiée par les tests | Push en `upsert` par clé primaire, pull en LWW et curseur : rejouer n'a pas d'effet. À démontrer par répétition et interruption. |
| Sortir la synchronisation de la file des Server Actions (route handler authentifié ou processus Electron dédié) | **Non, décision requise** | Bénéfice : l'interface ne gèle plus pendant une synchronisation. Coût : nouvelle surface d'authentification (session HMAC, jeton Supabase), isolation tenant à revalider, tests du verrou. Les délais maximaux réduisent déjà l'impact. À traiter dans une mission dédiée, avec ADR. |
| Paralléliser les écritures comptables | **Non** | Interdit par la mission. |

---

## 12. Invariants à préserver

1. Aucune synchronisation, lecture, réparation ou sauvegarde ne supprime **physiquement** une facture, une ligne, un paiement, une écriture, un avoir, un devis ou une trace d'audit.
2. Aucune vente n'est convertie, fusionnée ou **renumérotée** silencieusement.
3. Les séquences sont **monotones** : aucune écriture ne les fait reculer.
4. Une lecture n'effectue **aucune écriture** (`total_changes()` inchangé).
5. Toute opération de synchronisation est bornée par `tenant_id` ; aucune installation n'écrit dans les données d'un autre tenant.
6. Une sauvegarde contient **toutes** les transactions validées jusqu'à son instant, vérifiées par intégrité et par comptages.
7. La rotation ne supprime une ancienne sauvegarde qu'après la réussite de la nouvelle.
8. Les conflits sont **enregistrés et visibles**, jamais résolus par suppression.
9. Une synchronisation interrompue reprend sans doublon ni perte.
10. Les garanties F3/E1 (RLS, `attach_member`, administrateurs plateforme) sont inchangées : aucune migration cloud dans cette mission.

---

## 13. Matrice de tests proposée (étape B)

| Domaine | Invariant | Test (fichier proposé) | Critère |
|---|---|---|---|
| Factures | Aucune disparition | `sync-two-installations.test.ts` (S1 et S5 réels, séquentiels, répétés trois fois) | Toutes les factures présentes localement ; cloud = union ; 0 `DELETE` distant sur les documents |
| Lignes | Rien d'inventé ni de supprimé | `invoice-read-no-side-effects.test.ts` et `sync-non-destructive.test.ts` | Instantané des lignes identique avant et après |
| Paiements | Conservation | `sync-two-installations.test.ts` | Paiements et sommes inchangés |
| Livre | Conservation | idem | `ledger_entries` inchangé |
| Audit | Conservation | `sync-non-destructive.test.ts` (scénario S2) | Nombre de traces non décroissant |
| Numérotation | Pas de remise en arrière | idem | Séquence ≥ valeur initiale ; aucun numéro réécrit |
| Conflits | Détectables, récupérables | `sync-two-installations.test.ts` | Ligne dans `sync_conflicts` ; rapport `conflicts > 0` ; reprise après arbitrage simulé |
| Multi-tenant | Aucune fuite | `invoice-read-no-side-effects.test.ts` (2 tenants) et contrôle des écritures de la synchronisation | 0 écriture hors du tenant |
| SQLite | Sauvegarde restaurable et intègre | `backup-wal-restore.test.ts` | `integrity_check = ok` ; comptages identiques après restauration |
| WAL | Dernières écritures conservées | idem (écritures non reportées et arrêt brutal d'un processus enfant) | Sauvegarde = base vivante |
| Lecture | Aucune écriture | `invoice-read-no-side-effects.test.ts` | `total_changes()` constant |
| Synchronisation | Délai borné, reprise sûre | `sync-quarantine-timeouts.test.ts` (cloud figé) | Fin en moins de délai + marge ; verrou libéré ; reprise ensuite |
| Quarantaine | Pas de blocage | idem (250 + 10) | 10 sur 10 lignes saines poussées |
| Idempotence | Pas de doublon | `sync-two-installations.test.ts` (synchronisation répétée et interrompue) | Comptages stables |
| Existants | Non-régression | `tests/unit/cloud-sync.test.ts` (verrou, refroidissement, report à 8 s) + **suite complète** | Mêmes 29 échecs de référence (26 rouges volontaires de sécurité + 3 préexistants), aucun nouvel échec |

**Référence avant correction.**
- Suite unitaire : 512 tests, 483 réussis, 29 échoués, mesurés le 17/11 sur le même arbre (aucun code métier modifié depuis).
- Elle sera **remesurée au début de l'étape B**.
- pgTAP F3 : 151/151 sur le worktree F3, non touché.

---

## 14. Fichiers qui seraient modifiés ou créés (étape B, liste exacte)

**Modifiés** (9) :

1. `apps/desktop/lib/sync/CloudSyncService.ts` :
   - retrait du nettoyage « fantômes » et du dédoublonnage destructif ;
   - gardes du pull non destructives ;
   - plus de renumérotation dans `pushRowFallback` (enregistrement du conflit à la place) ;
   - quarantaine dans le `WHERE` ;
   - délais `AbortSignal` et plafond global ;
   - rapport `conflicts`.
2. `apps/desktop/lib/repositories/InvoiceRepository.ts` : retrait de la réparation dans `findAll` ; détection en lecture seule.
3. `apps/desktop/lib/backup.ts` : sauvegarde quotidienne, vérification par comptages, écriture puis renommage, rotation par date du nom après succès.
4. `apps/desktop/lib/db.ts` : écoute de `facturier:shutdown` (point de contrôle, fermeture, sortie), **ajout seulement**.
5. `apps/desktop/main/backup.js` : la base vivante n'est plus copiée ; journalisation de la délégation au serveur.
6. `apps/desktop/main/server.js` : arrêt propre par message, attente bornée, `taskkill` en dernier recours.
7. `apps/desktop/main.js` : `before-quit` asynchrone et protégé contre la réentrance.
8. `apps/desktop/lib/db/migrations/index.ts` : enregistrement de la migration 0012.
9. `apps/desktop/components/cloud-sync-runner.tsx` : notification lorsque `conflicts > 0`.

**Créés** (11) :

10. `apps/desktop/instrumentation.ts` : déclenchement de la sauvegarde quotidienne côté serveur.
11. `apps/desktop/lib/db/migrations/0012_sync_conflicts.ts` : table `sync_conflicts` (additive, idempotente).
12. `apps/desktop/scripts/diagnose-invoices-without-lines.ts` : diagnostic en lecture seule (dry-run), rapport, aucune écriture.
13. `apps/desktop/tests/helpers/fake-supabase.ts` : cloud simulé, repris de `experiments/harness.ts`.
14. `apps/desktop/tests/unit/integrity/sync-two-installations.test.ts`
15. `apps/desktop/tests/unit/integrity/sync-non-destructive.test.ts`
16. `apps/desktop/tests/unit/integrity/sync-quarantine-timeouts.test.ts`
17. `apps/desktop/tests/unit/integrity/invoice-read-no-side-effects.test.ts`
18. `apps/desktop/tests/unit/integrity/backup-wal-restore.test.ts`
19. `docs/decisions/0089-integrite-synchronisation-et-sauvegardes.md` : ADR, validée par `npm run quality:decisions`.
20. `docs/audits/integrity/06-corrections.md` : rapport de fin d'étape B.

---

## 15. Fichiers qui ne doivent pas être touchés

- **Le worktree F3** (`facturier-sec-f3`) et ses 12 fichiers.
- `supabase/migrations/**`, `supabase/tests/**` (dont la version non suivie de `tenant_isolation_rls.test.sql`).
- Les migrations locales existantes `0001` à `0011`, qui ne doivent pas être réécrites.
- `lib/api/numbering.ts`, `lib/sync/localSchema.ts`, `packages/database/**` (moteur fiscal).
- `apps/web-hub/**`.
- Tous les `.env*`.
- **Les bases réelles** : `apps/desktop/data/*.sqlite*`, `%APPDATA%/Facturier/**`.
- Les stash, l'index et `main`, tant qu'il n'y a pas d'autorisation de commit.
- `scripts/deduplicate-database.js` et `scripts/clean-db-anomalies.js` : ni exécution ni modification.
- Les fichiers d'interface et de services en cours de travail sans lien avec les P0, et les livrables de l'audit 05.

---

## 16. Risques de régression

| Risque | Mitigation |
|---|---|
| Des factures à 0 ou `FAC-066` réapparaissent : c'était peut-être le but du correctif d'origine | Le diagnostic dry-run les liste ; la décision est humaine (§17) |
| Des documents en conflit restent non synchronisés | Visibles (`sync_conflicts` et notification) ; arbitrage requis (D4) |
| L'arrêt est plus long (au plus 5 s) | Délai borné, `taskkill` en dernier recours |
| Sauvegarde au démarrage sur grosse base (niveau L de l'audit 05 : 202 Mo) | Non bloquante pour le service, et cohérente pendant les écritures (expérience D) |
| Délais réseau trop courts sur une connexion lente | Valeurs à calibrer (proposition : 30 s par requête, 5 min par synchronisation) ; reprise au cycle suivant |
| Comportement du verrou modifié | `tests/unit/cloud-sync.test.ts` doit rester vert |
| Fusion de clients homonymes (§5, n° 16) non traitée | Signalée ; hors périmètre P0 |
| Écran ou rapport qui supposait des lignes réparées | Les factures sans ligne s'affichent comme telles (signalement) |

---

## 17. Dépendances et décisions métier nécessaires

| N° | Décision | Qui | Bloquant pour |
|---|---|---|---|
| D1 | Politique de numérotation entre installations (options 1, 2 ou 3 du §6) | Direction + expert-comptable (DGI) | Résolution définitive des conflits. **Pas** l'étape B : la quarantaine et la visibilité suffisent |
| D2 | Les factures à total 0 sont-elles légitimes (remise totale, gratuité) ? | Métier | Interprétation du diagnostic. L'étape B les conserve dans tous les cas |
| D3 | Le projet Supabase de `.env.local` est-il la production ? Faut-il un projet distinct pour le dev ? | Toi | Évaluation de l'impact passé ; mesure conservatoire |
| D4 | Qui arbitre les conflits, et avec quel écran ? | Métier | Mission suivante (interface d'arbitrage) |
| D5 | Délais maximaux (requête et synchronisation) et rétention des sauvegardes (7 jours aujourd'hui) | Toi | Étape B (des valeurs par défaut sont proposées) |
| D6 | Sortir la synchronisation de la file des Server Actions | Toi + ADR | Mission dédiée |
| D7 | Inventaire des données **déjà** supprimées dans le cloud (tombstones déjà poussées) | Toi, sur la production (export), procédure séparée | Récupération éventuelle |

---

## 18. Ordre de correction

| Étape | Contenu | Tests | Critère de sortie |
|---|---|---|---|
| **0** | Remesurer la suite unitaire ; sauvegarde **par l'API `backup()`** de la base de dev, sur ton autorisation, avant toute modification | Suite complète | Référence consignée ; sauvegarde vérifiée (intégrité + comptages) |
| **1** | Sauvegarde cohérente côté serveur + arrêt propre + rotation sûre (n° 3 à 7 et 10 du §14) | `backup-wal-restore.test.ts` | Sauvegarde = base vivante, y compris après arrêt brutal ; restauration identique |
| **2** | Retrait des suppressions et des remises de séquence ; gardes non destructives ; conflits enregistrés et visibles (n° 1, 8, 9, 11) | `sync-non-destructive`, `sync-two-installations` | Invariants 1, 2, 3, 5 et 8 verts en séquentiel et en répétition |
| **3** | Lectures pures + diagnostic dry-run (n° 2 et 12) | `invoice-read-no-side-effects` | `total_changes()` constant, deux tenants |
| **4** | Quarantaine, délais maximaux, plafond global (n° 1) | `sync-quarantine-timeouts` + `cloud-sync.test.ts` | 10/10 lignes saines poussées ; fin bornée ; verrou libéré |
| **5** | ADR-0089, `quality:decisions`, suite complète, typecheck, rapport `06-corrections.md` | Tout | Aucun nouvel échec ; 29 échecs de référence inchangés |

---

## 19. Procédure de restauration (manuelle ; aucun mécanisme n'existe aujourd'hui)

1. **Fermer** Facturier et le serveur de dev. Vérifier qu'aucun processus `Facturier`, `electron` ou `next` n'utilise la base.
2. **Ne rien supprimer.** Renommer la base courante **avec** ses fichiers `-wal` et `-shm` : `database.sqlite` devient `database.sqlite.avant-restauration-AAAAMMJJ-HHMM`, et de même pour `-wal` et `-shm`, renommés ensemble.
3. **Choisir** une sauvegarde `backup_*.sqlite` et la vérifier **avant** utilisation : `PRAGMA integrity_check` + comptages (factures, paiements, livre, audit) avec un outil en lecture seule.
4. **Copier** la sauvegarde vers `data/database.sqlite`, sans fichier `-wal` ni `-shm` résiduel.
5. **Démarrer hors ligne** (réseau coupé ou session cloud déconnectée).
6. **Contrôler** les comptages et les dernières factures. **Vider ou revoir** `sync_tombstones`, `sync_failures` et `sync_conflicts` **avant** toute reconnexion : une tombstone restaurée supprimerait des données du cloud.
7. **Reconnecter.** Le pull ramènera du cloud ce qui est postérieur à la sauvegarde, et le push renverra ce qui manque au cloud.
8. **Conserver** la base renommée jusqu'à validation complète.

Tester d'abord cette procédure sur une copie (étape B, `backup-wal-restore.test.ts`), **jamais** sur la base réelle à titre expérimental.

---

## 20. Conditions de validation finale (fin de l'étape B)

- Tous les tests du §13 sont verts, et `tests/unit/cloud-sync.test.ts` est inchangé et vert.
- La suite complète ne montre **aucun nouvel échec** : les 29 échecs de référence restent identiques.
- `tsc` affiche 0 erreur et `npm run quality:decisions` passe, avec l'ADR-0089.
- Aucune instruction `DELETE` sur un document comptable ne subsiste dans la synchronisation, ni aucune remise de séquence (recherche dans le code + tests).
- Une lecture produit 0 écriture.
- Sauvegarde = base vivante après arrêt brutal ; restauration identique.
- Aucune base réelle n'a été touchée, aucun commit n'a été fait, et la série F3/E1 est intacte.

---

## Tableau des corrections

| ID | Prio. | Fichiers | Description | Preuves | Solution | Tests | Critère de réussite |
|---|---|---|---|---|---|---|---|
| C1 | P0-3 | `lib/backup.ts`, `instrumentation.ts`, `main/backup.js` | La sauvegarde ignore le WAL ; vérification aveugle ; rotation par date de modification ; base de dev erronée | Expériences A, E, H ; code | Sauvegarde côté serveur par `backup()` ; vérification par intégrité et comptages ; écriture puis renommage ; rotation par nom après succès | `backup-wal-restore` | Sauvegarde = base vivante ; restauration identique |
| C2 | P0-3 | `main/server.js`, `main.js`, `lib/db.ts` | Arrêt forcé sans point de contrôle | Code | Message d'arrêt, point de contrôle et fermeture, attente bornée, `taskkill` en dernier recours | Test du gestionnaire d'arrêt de `lib/db.ts` | Fichier principal à jour après arrêt ; WAL vidé |
| C3 | P0-1 | `CloudSyncService.ts` | Nettoyage « fantômes » : suppressions, audit, séquence à 65 | S2 | Suppression du bloc ; diagnostic à la place | `sync-non-destructive` | 0 suppression ; séquence monotone ; audit conservé |
| C4 | P0-1 | `CloudSyncService.ts`, `0012_sync_conflicts.ts`, `migrations/index.ts` | Gardes du pull destructrices (tombstones) | S1, code | Conflit enregistré, document ignoré **sans** tombstone | `sync-two-installations` | Aucune tombstone de document ; conflit visible |
| C5 | P0-1 | `CloudSyncService.ts` | Dédoublonnage par suffixe destructif | S5, S1 | Suppression du bloc | idem | Vente, paiement et écriture conservés |
| C6 | P0-1 | `CloudSyncService.ts` | Renumérotation `-XXXX` silencieuse | S1 | Collision enregistrée comme conflit, document non envoyé, **numéro inchangé** (en attente de D1) | idem | Numéro inchangé ; conflit visible |
| C7 | P0-1 | `CloudSyncService.ts`, `cloud-sync-runner.tsx` | Conflits invisibles | — | Champ `conflicts` du rapport et notification | idem | Notification lorsque `conflicts > 0` |
| C8 | P0-2 | `InvoiceRepository.ts`, `scripts/diagnose-invoices-without-lines.ts` | La lecture écrit, y compris dans un autre tenant | Expérience P0-2 | Lecture pure ; détection en lecture seule ; outil dry-run | `invoice-read-no-side-effects` | `total_changes()` constant |
| C9 | P1-4 | `CloudSyncService.ts` | Famine de la quarantaine | S3 | Exclusion dans le `WHERE`, ordre déterministe | `sync-quarantine-timeouts` | 10/10 lignes saines poussées |
| C10 | P1-4 | `CloudSyncService.ts` | Aucun délai maximal ; verrou conservé indéfiniment | S4 | `AbortSignal.timeout` par requête ; plafond global ; `finally` | idem | Fin bornée ; verrou libéré |
| C11 | Transverse | `tests/helpers/fake-supabase.ts`, `tests/unit/integrity/*.test.ts` (5) | Aucun test du vrai service de synchronisation | `sync-two-devices` réimplémente le service | Tests sur le vrai `syncWithCloud` | — | Exécutés par `npm test` |
| C12 | Transverse | `docs/decisions/0089-…md` | Décisions non documentées, contraires à l'ADR-0035 | ADR | ADR | `quality:decisions` | Valide |

---

## Verdict : PLAN VALIDABLE SOUS RÉSERVES

Le diagnostic est établi par l'exécution du code réel, et le plan est précis : fichiers, invariants, tests et critères. Les réserves sont les suivantes :

1. **D3**, à traiter **avant** l'étape B : confirmer si le projet Supabase utilisé en dev est la production et, d'ici là, ne pas laisser l'application de dev synchroniser.
2. **D1 et D4**, décisions métier : elles ne bloquent pas l'étape B, qui rend les conflits non destructifs et visibles sans trancher la règle de numérotation.
3. **D5** : valider les délais proposés (30 s par requête, 5 min par synchronisation) et la rétention des sauvegardes.
4. **Autorisation explicite** pour la liste exacte du §14 et pour la sauvegarde de la base de dev à l'étape 0.

**Hors périmètre volontaire** : la sortie de la synchronisation de la file des Server Actions (D6) et la fusion des clients homonymes (§5, n° 16).

---

### Artefacts de ce préflight

Aucun code métier n'a été modifié.

- **Rapport** : `docs/audits/integrity/06-preflight.md`.
- **Expériences** (`docs/audits/integrity/experiments/`) :
  - `vitest.preflight-06.config.ts` et `harness.ts` (cloud simulé, installations temporaires) ;
  - `p0-1-sync.exp.ts` (S1 à S5) ;
  - `p0-2-read.exp.ts` ;
  - `p0-3-backup.mjs`.
- **Résultats** (`docs/audits/integrity/data/`) : `results-p0-1-sync-S1-S4.json`, `results-p0-1-sync-S5.json`, `results-p0-2-read.json`, `results-p0-3-backup.json`.
  - **Attention** : la règle `data/` du `.gitignore` racine (ligne 29) exclut ces dossiers, comme celui de l'audit 05.
  - Pour les versionner, il faudrait renommer le dossier ou ajouter une exception `!docs/audits/**/data/` : modification de configuration soumise à ton accord.
- **Bases temporaires** : dans le dossier de session (`scratchpad/06`), marqué `.cree-par-mission-06`. Elles ont été créées et utilisées exclusivement par la mission.
- **Limite du cloud simulé.** Les erreurs `pullHubChannel: FakeCloud.or non supporté` viennent de ce simulateur (filtre `is.null` non implémenté) et sont sans effet sur les tables métier : le canal Hub est non bloquant.
