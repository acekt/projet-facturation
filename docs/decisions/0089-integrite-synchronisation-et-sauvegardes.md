# ADR-0089: Intégrité des données — synchronisation non destructive, lectures pures et sauvegardes cohérentes

## Status

Accepted

## Scope

- Area: Synchronisation SQLite ↔ Supabase, lecture des factures, sauvegarde et arrêt du serveur local
- Library or platform: better-sqlite3 12 (WAL), @supabase/supabase-js / postgrest-js 2.117.3, Next.js 16.4.3 (instrumentation), Electron 42 (utilityProcess)
- Installed version: Next.js 16.4.3, better-sqlite3 12.x, Electron 42.11.2
- Related files:
  - `apps/desktop/lib/sync/CloudSyncService.ts`
  - `apps/desktop/lib/db/migrations/0012_sync_conflicts.ts`, `apps/desktop/lib/db/migrations/index.ts`
  - `apps/desktop/lib/repositories/InvoiceRepository.ts`, `apps/desktop/scripts/diagnose-invoices-without-lines.ts`
  - `apps/desktop/lib/backup.ts`, `apps/desktop/instrumentation.ts`, `apps/desktop/instrumentation-node.ts` (amendement 1)
  - `apps/desktop/main/backup.js`, `apps/desktop/main/server.js`, `apps/desktop/main.js`
  - `apps/desktop/components/cloud-sync-runner.tsx`
  - `apps/desktop/tests/unit/integrity/*.test.ts`, `apps/desktop/tests/helpers/fake-supabase.ts`

## Documentation Source

- Context7 source: non disponible dans la session
- Official fallback source: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation.md` (register appelé une fois par instance de serveur) ; `node_modules/next/dist/docs/01-app/02-guides/instrumentation.md`, § « Importing runtime-specific code » (register appelé dans tous les environnements ; code Node.js importé dans le bloc `NEXT_RUNTIME === 'nodejs'`, amendement 1) ; documentation SQLite « Online Backup API » et `VACUUM INTO` ; API better-sqlite3 `Database#backup()` ; postgrest-js 2.117.3 `abortSignal()` (code installé) ; Electron `utilityProcess` (`postMessage`, `process.parentPort`)
- Date checked: 2026-11-18

## Context

Le préflight de la mission 06 (`docs/audits/integrity/06-preflight.md`) a démontré, en exécutant le code réel sur des bases temporaires :

1. la synchronisation supprimait physiquement des factures, lignes, paiements, écritures du livre et traces d'audit, remettait la numérotation 2026 à 65 (règle codée en dur `FAC-066`), renumérotait silencieusement des documents (`-XXXX`) et propageait des suppressions au cloud par tombstones — en contradiction avec l'ADR-0035 (suppression logique uniforme) ;
2. la lecture de la liste des factures insérait des lignes inventées, y compris dans un autre tenant ;
3. la sauvegarde copiait le seul fichier `.sqlite` (perte des transactions du WAL, non détectée par `integrity_check`), le serveur était tué par `taskkill /F` (aucun point de contrôle), la rotation reposait sur une date de fichier conservée par la copie, et la sauvegarde pré-migration avait le même défaut ;
4. une requête réseau figée bloquait la synchronisation indéfiniment, et des lignes en quarantaine pouvaient bloquer définitivement l'envoi d'une table.

## Decision

1. **Aucune destruction ni renumérotation par la synchronisation.** Les routines « fantômes » et le dédoublonnage par suffixe sont supprimés. Une collision de numérotation est enregistrée dans la nouvelle table `sync_conflicts` (migration 0012, additive) : le document concerné est **conservé tel quel**, son envoi (et celui de ses lignes et paiements) est suspendu, le document distant en collision n'est pas importé. Les conflits sont comptés dans le rapport de synchronisation et signalés à l'utilisateur. Une fois arbitrés (`markSyncConflictResolved`), l'envoi reprend et les documents distants concernés sont réimportés avec leurs lignes et paiements. Les tombstones visant un document comptable sont refusées (conflit `tombstone_blocked`).
2. **La règle de numérotation entre installations n'est pas tranchée ici** (décision métier et fiscale D1 du préflight) : ce mécanisme rend les conflits sûrs et visibles en attendant.
3. **Lectures pures.** `InvoiceRepository.findAll` ne répare plus rien ; `findInvoicesWithoutLines` détecte en lecture seule ; le script `diagnose-invoices-without-lines.ts` produit un rapport sans jamais écrire.
4. **Sauvegarde par le processus propriétaire de la connexion.** Le serveur Next (via `instrumentation.ts`, qui charge `instrumentation-node.ts` dans le seul environnement Node.js, voir l'amendement 1) réalise une sauvegarde quotidienne par l'API `backup()` : fichier partiel, contrôle d'intégrité et de comptages (la copie doit contenir au moins ce que la source contenait avant la sauvegarde), puis renommage, et rotation par la date du **nom** uniquement après succès. La sauvegarde pré-migration utilise `VACUUM INTO`. Electron ne copie plus la base.
5. **Arrêt propre.** Electron envoie `facturier:shutdown` au processus serveur, qui fait un point de contrôle WAL et ferme la base ; arrêt forcé uniquement après 5 s.
6. **Délais maximaux.** 30 s par requête réseau de synchronisation (`abortSignal`), 5 min par synchronisation (aucune nouvelle requête après l'échéance) ; la quarantaine et les conflits sont exclus avant le `LIMIT` des lots d'envoi.

## Alternatives Considered

- Renommer automatiquement le document en collision (ancien comportement) : rejeté, modification silencieuse d'un numéro fiscal.
- Supprimer le doublon : rejeté, perte de ventes et de paiements démontrée.
- Copier le fichier avec son `-wal` et son `-shm` : rejeté, état incohérent possible pendant les écritures ; l'API `backup()` est faite pour cela.
- Sauvegarde par Electron en ouvrant la base : rejeté, double propriétaire de la connexion.
- Sortir la synchronisation de la file des Server Actions : reporté (nouvelle surface d'authentification, mission dédiée).

## Risks

- Risk: des documents en conflit restent non synchronisés tant qu'ils ne sont pas arbitrés.
- Mitigation: conflits visibles (rapport, notification) ; écran d'arbitrage à prévoir (décision D4).
- Risk: arrêt de l'application jusqu'à 5 s plus long.
- Mitigation: délai borné, arrêt forcé en dernier recours, journalisé.
- Risk: délais réseau trop courts sur connexion lente.
- Mitigation: reprise au cycle suivant, aucune perte (lignes restant « à envoyer »).
- Risk: la migration 0012 déclenche une sauvegarde pré-migration au prochain démarrage.
- Mitigation: sauvegarde désormais complète (`VACUUM INTO`).

## Verification

- Command: `npx vitest run tests/unit/integrity` (depuis PowerShell) et suite unitaire complète
- Test: `sync-two-installations`, `sync-non-destructive`, `sync-quarantine-timeouts`, `invoice-read-no-side-effects`, `backup-wal-restore` ; `tests/unit/cloud-sync.test.ts` inchangé
- Manual check: après redémarrage, présence de `backup_daily_<date>.sqlite` dans le dossier `backups` de la base utilisée ; arrêt de l'application sans « taskkill » dans `main.log`
- Amendement 1 : `tests/unit/integrity/instrumentation-runtime.test.ts` (aiguillage par environnement, forme du fichier, arrêt propre et sauvegarde quotidienne) ; lancement réel `next dev --webpack` sur base temporaire (`apps/desktop/tests/audit-08/tools/launch-app.mjs`) : `/api/health` répond 200, aucune erreur « Module not found » ; `next build` non encore vérifié

## Amendment 1 — 2026-11-18 (mission 08, anomalie M08-001)

- **Constat** : lancé pour la première fois dans un vrai serveur (`next dev --webpack`, mission 08, lot 0), `instrumentation.ts` faisait répondre **500 à toutes les pages** (« Module not found: Can't resolve 'fs' », chaîne `instrumentation.ts` → `lib/backup.ts` → `lib/db.ts` → `lib/api/logo-storage.ts`). Next.js compile `instrumentation.ts` pour chaque environnement, Edge compris ; le retour anticipé `if (NEXT_RUNTIME !== 'nodejs') return;` suivi d'un `import('./lib/backup')` n'empêchait pas webpack d'embarquer les modules Node.js dans le bundle Edge. Les tests Vitest ne compilent pas ce bundle, d'où l'absence de détection.
- **Décision** : le corps de `register` (arrêt propre, sauvegarde quotidienne) est déplacé **sans changement de comportement** dans `instrumentation-node.ts` (`registerNode()`), importé uniquement dans le bloc `if (process.env.NEXT_RUNTIME === 'nodejs')`, forme recommandée par la documentation Next 16.4. Les gardes build et Vitest sont conservées. Le retour anticipé est proscrit (commentaire en tête du fichier et test de forme).
- **Alternative écartée** : configurer webpack pour ignorer `fs` en Edge (`resolve.fallback`) : cela masquerait l'erreur sans retirer le code Node.js du bundle Edge, qui échouerait à l'exécution.
- **Vérification** : voir la section Verification ; rapport `docs/audits/mission-08/02-workflow-audit.md`, §0.7 et §0.11.
