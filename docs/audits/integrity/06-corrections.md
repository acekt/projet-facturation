# Mission 06 — Étape B : corrections appliquées

| | |
|---|---|
| Date | 18 novembre 2026 |
| Autorisation | « vas-y, lance l'étape B », sur le plan et la liste de fichiers du [préflight](06-preflight.md) (§14) |
| Référentiel | `main` à `cabf247`, arbre de travail non commité ; **aucun commit, aucun push** |
| ADR | [ADR-0089](../../decisions/0089-integrite-synchronisation-et-sauvegardes.md) |

## 1. Résumé

Les trois problèmes critiques P0 et le problème P1-4 sont corrigés. Le correctif est vérifié par 19 nouveaux tests qui exécutent le **vrai** code (synchronisation, lecture, sauvegarde, arrêt) sur des bases temporaires.

| Problème | Avant (préflight, mesuré) | Après (test) |
|---|---|---|
| P0-1 : synchronisation destructrice | Vente supprimée du cloud, facture payée `FAC-066` supprimée avec son paiement, séquence ramenée de 120 à 65, renumérotation silencieuse | Aucune suppression, aucune renumérotation, séquence intacte. Conflit enregistré et signalé, reprise après arbitrage |
| P0-2 : lecture qui écrit | 3 écritures par lecture, dont une dans un autre tenant | 0 écriture (`total_changes()` constant), deux tenants vérifiés |
| P0-3 : sauvegarde | Copie de fichier : 1 000 lignes sur 1 500, `integrity_check` aveugle ; arrêt forcé | `backup()` : 1 500 lignes sur 1 500, y compris après un arrêt brutal ; restauration identique ; arrêt propre |
| P1-4 : délais et quarantaine | 0 ligne saine envoyée sur 10 ; synchronisation figée indéfiniment | 10 sur 10 envoyées ; fin bornée, verrou libéré |

## 2. Étape 0 : référence et sauvegarde

- **Suite unitaire avant toute modification** : 512 tests, 483 réussis, **29 échecs**. Ce sont 26 tests rouges volontaires de sécurité (F1, F2, F4, F5, F6), plus 3 échecs préexistants : `continuous-audit-ui-rbac-security`, `generic-placeholders` et `settings-validation`.
- **Sauvegarde de la base de développement** : connexion en **lecture seule**, puis API `backup()`. Fichier : `C:\Users\LENOVO\Downloads\facturier-backups\2026-11-18-mission-06\database-dev-avant-mission-06.sqlite`.
  - Intégrité `ok` et comptages identiques à la source, consignés dans `verification.json` : 231 factures, 342 lignes, 243 paiements, 581 écritures, 37 avoirs, 186 devis, 420 traces d'audit.
  - Effet secondaire, sans danger : une ouverture en lecture seule de cette copie a créé à côté `-shm` (index partagé) et `-wal` (**0 octet**). Le fichier principal est inchangé (empreinte identique). Les deux fichiers peuvent être supprimés quand aucun processus n'a la copie ouverte.

## 3. Modifications

### 3.1 Fichiers existants modifiés (9 prévus, 8 modifiés)

| Fichier | Modification |
|---|---|
| `apps/desktop/lib/sync/CloudSyncService.ts` | **Supprimé** : nettoyage « fantômes » (suppressions, audit, séquence à 65), dédoublonnage par suffixe, gardes destructrices du pull, renumérotation `-XXXX`. **Ajouté** : `sync_conflicts` (conflits `push_number_collision`, `pull_number_collision`, `tombstone_blocked`) ; documents en conflit et leurs lignes et paiements retenus à l'envoi ; refus des tombstones sur les documents comptables ; réimport des documents arbitrés avec leurs enfants ; quarantaine et conflits exclus **avant** le `LIMIT`, avec ordre déterministe ; `abortSignal` de 30 s par requête et échéance globale de 5 min ; délais maximaux sur l'horloge, le canal Hub et la télémétrie ; champ `conflicts` du rapport ; `markSyncConflictResolved` et `listOpenSyncConflicts` |
| `apps/desktop/lib/repositories/InvoiceRepository.ts` | Retrait de `repairEmptyInvoicesIfNeeded` dans `findAll`. Ajout de `findInvoicesWithoutLines(tenantId)`, en lecture seule avec tenant obligatoire. Retrait des imports devenus inutiles, ce qui **supprime aussi le cycle d'import** `InvoiceRepository` ↔ `InvoiceService` relevé par l'audit 05 |
| `apps/desktop/lib/backup.ts` | Sauvegarde par `backup()` vers un fichier partiel, passage en mode `DELETE` (copie autonome), `integrity_check`, **comptages** (au moins les lignes présentes avant le début), puis renommage. Rotation **par la date du nom**, seulement après succès ; les fichiers d'un autre format ne sont jamais touchés. Ajout de `runDailyBackupIfNeeded` et de `resolveBackupDir` |
| `apps/desktop/lib/db/migrations/index.ts` | Enregistrement de la migration 0012. **Hors liste initiale, même fichier** : la sauvegarde pré-migration utilisait elle aussi une copie de fichier (même défaut WAL) ; elle utilise désormais `VACUUM INTO` |
| `apps/desktop/main/backup.js` | Electron ne copie plus la base ; la sauvegarde est déléguée au serveur |
| `apps/desktop/main/server.js` | `shutdownNextServer` : message `facturier:shutdown`, attente de 5 s au plus, arrêt forcé (`hardKill`) en dernier recours, journalisé |
| `apps/desktop/main.js` | `before-quit` attend l'arrêt propre (protégé contre la réentrance), puis quitte |
| `apps/desktop/components/cloud-sync-runner.tsx` | Notification lorsque `conflicts > 0`, une seule fois par nombre de conflits |

**`apps/desktop/lib/db.ts` n'a pas été modifié**, contrairement au plan. L'écoute de l'arrêt propre a été placée dans `instrumentation.ts`, qui s'exécute au démarrage du serveur même si la base n'a pas encore été ouverte. Le changement préexistant de `lib/db.ts` (+20 et −3 lignes) est intact.

### 3.2 Fichiers créés (11)

| Fichier | Rôle |
|---|---|
| `apps/desktop/instrumentation.ts` | Démarrage du serveur : arrêt propre (point de contrôle WAL, fermeture, sortie) et sauvegarde quotidienne en arrière-plan, 5 s après le démarrage |
| `apps/desktop/lib/db/migrations/0012_sync_conflicts.ts` | Table `sync_conflicts` (additive, idempotente) ; définition unique réutilisée par la synchronisation |
| `apps/desktop/scripts/diagnose-invoices-without-lines.ts` | Diagnostic en lecture seule (`node scripts/diagnose-invoices-without-lines.ts [base] [--json]`). Avertissement Node sans conséquence sur le type de module. Exécuté sur la copie de l'étape 0 : 0 facture sans ligne, empreinte inchangée |
| `apps/desktop/tests/helpers/fake-supabase.ts` | Cloud simulé (contrainte `UNIQUE`, curseur, `abortSignal`, blocage d'opérations) et installations temporaires |
| `apps/desktop/tests/unit/integrity/sync-two-installations.test.ts` | Test central : deux postes hors ligne, ordre A, B, B, A, A, B, répétitions, arbitrage puis reprise, isolation tenant |
| `apps/desktop/tests/unit/integrity/sync-non-destructive.test.ts` | Factures à 0 et `FAC-066`, séquence, audit, état « canonique + suffixé », tombstone bloquée |
| `apps/desktop/tests/unit/integrity/sync-quarantine-timeouts.test.ts` | 250 + 10 lignes, `upsert` figé, échéance globale |
| `apps/desktop/tests/unit/integrity/invoice-read-no-side-effects.test.ts` | Zéro écriture, deux tenants, détection en lecture seule |
| `apps/desktop/tests/unit/integrity/backup-wal-restore.test.ts` | WAL, arrêt brutal (`SIGKILL` d'un processus enfant), restauration, rotation par nom, sauvegarde quotidienne, pré-migration, arrêt propre et forcé |
| `docs/decisions/0089-integrite-synchronisation-et-sauvegardes.md` | ADR |
| `docs/audits/integrity/06-corrections.md` | Ce rapport |

## 4. Vérifications

| Contrôle | Résultat |
|---|---|
| Nouveaux tests d'intégrité | **19 sur 19** (un défaut trouvé et corrigé en cours de route : fichiers `-wal`/`-shm` résiduels à côté des sauvegardes) |
| `backup.test.ts` et `cloud-sync.test.ts` existants (verrou, délai d'attente, démarrage différé) | **8 sur 8**, inchangés |
| `tsc --noEmit` | **0 erreur** |
| `npm run quality:decisions` | **88 fiches valides** |
| Recherche dans le code | Plus aucun `DELETE` sur un document comptable, aucune écriture de séquence ni de numéro dans la synchronisation (seuls restent `sync_failures` et `sync_tombstones`) ; 0 écriture dans `findAll` ; plus aucune copie de fichier de la base vivante |
| Suite unitaire complète après correction | *voir §5* |

## 5. Suite complète : comparaison avec la référence

*Section complétée le 18 novembre 2026 au soir. Elle était restée vide à la fin de l'étape B. Les chiffres viennent des rapports JSON de Vitest produits pendant l'étape B, comparés test par test.*

Les deux exécutions utilisent la même configuration (`apps/desktop/vitest.config.ts`, périmètre `tests/unit/**`), lancée depuis PowerShell.

| | Référence, avant toute modification | Après correction |
|---|---|---|
| Date | 2026-11-17T23:54Z | 2026-11-18T01:55Z |
| Fichiers de test | 75 | 80 (+5 : `tests/unit/integrity/`) |
| Tests | 512 | 531 (+19) |
| Réussis | 483 | 502 (+19) |
| Échoués | 29 | 29 |
| Ignorés ou à faire | 0 | 0 |

**Comparaison test par test**, par chemin du fichier et nom complet du test :

- **Les échecs sont les mêmes** : 29 avant, 29 après.
  - 26 dans `tests/unit/security/tenant-isolation-hardening.test.ts` : tests rouges volontaires des failles F1, F2, F4, F5 et F6.
  - 1 dans chacun de `continuous-audit-ui-rbac-security.test.ts`, `generic-placeholders.test.ts` et `settings-validation.test.ts`, déjà en échec avant la mission.
- **Aucun test n'a disparu** : les 512 tests de la référence sont tous présents après.
- **Aucun statut n'a changé** : aucun test réussi n'est devenu rouge, aucun échec n'est devenu vert.
- **19 tests ajoutés, tous réussis** :
  - `backup-wal-restore` : 7 ;
  - `sync-non-destructive` : 4 ;
  - `sync-quarantine-timeouts` : 3 ;
  - `sync-two-installations` : 3 ;
  - `invoice-read-no-side-effects` : 2.

**Conclusion : aucune régression.** Les 29 échecs étaient déjà présents dans la référence et ne relèvent pas de cette mission.

**Sources** : `unit-before.json` et `unit-after.json`. Ils se trouvent dans le dossier temporaire de la session (volatil) : `C:\Users\LENOVO\AppData\Local\Temp\claude\4ba3686242c5ac0c\07167552-aa87-415b-aec5-d817b56d119c\scratchpad\06\baseline\`.

## 6. Effets sur ton environnement en cours

- **Le serveur `next dev` en cours** recompile le code modifié à la demande. La prochaine synchronisation de l'application ouverte utilisera donc déjà le code non destructif. Si la table `sync_conflicts` n'existe pas encore, elle est créée à la volée.
- **Au prochain redémarrage de `next dev`** :
  - la migration 0012 s'applique à ta base de développement (`user_version` passe de 11 à 12), précédée d'une sauvegarde pré-migration complète (`VACUUM INTO`) dans `apps/desktop/data/backups/` ;
  - la première sauvegarde quotidienne `backup_daily_<date>.sqlite` est créée dans le même dossier, 5 s après le démarrage.
- **L'Electron en cours** garde l'ancien `main.js` jusqu'à son redémarrage : l'arrêt propre ne s'appliquera qu'à partir du prochain lancement.
- **D3 reste ouverte** : le projet Supabase de `.env.local` est-il la production ?

## 7. Ce qui reste hors de cette étape

| Sujet | Statut |
|---|---|
| D1 : règle de numérotation entre installations | Décision métier et fiscale ; les conflits sont désormais sûrs et visibles |
| D4 : écran d'arbitrage des conflits | `markSyncConflictResolved` et `listOpenSyncConflicts` existent ; il manque l'interface |
| D6 : sortir la synchronisation de la file des Server Actions | Mission dédiée (les délais maximaux limitent déjà le blocage) |
| D7 : inventaire des données déjà supprimées dans le cloud | Procédure séparée sur la production |
| Fusion des clients ou services homonymes au pull | Comportement inchangé, signalé au préflight (§5, n° 16) |
| Restauration | Procédure manuelle du [préflight §19](06-preflight.md#19-procédure-de-restauration-manuelle--aucun-mécanisme-nexiste-aujourdhui) ; testée sur des copies par `backup-wal-restore.test.ts` |
