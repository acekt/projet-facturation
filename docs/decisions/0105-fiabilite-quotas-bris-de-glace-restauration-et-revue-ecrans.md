# ADR-0105: Fiabilité du 28/12 — prolongation sans réactivation, quotas des formules appliqués, bris de glace réel en lecture seule, restauration de sauvegarde et revue des écrans

## Status

Accepted

## Scope

- Area: Web Hub, Supabase, Desktop (Next.js et Electron).
- Library or platform:
  - Next.js 16.4.3 (App Router, server actions, `revalidatePath`, `searchParams` asynchrones)
  - React 19, Radix UI (Dialog, AlertDialog) via `@workspace/ui`, sonner
  - PostgreSQL / Supabase (PL/pgSQL, RLS, déclencheurs, verrous consultatifs)
  - better-sqlite3 (`backup`, `integrity_check`, `user_version`)
  - Electron 42 (`app.relaunch`, `ipcMain.handle`)
- Installed version: Next.js 16.4.3 (Hub et desktop), Electron 42.11.2
- Related files:
  - **Prolongation** : `apps/web-hub/src/lib/kpi/licenceActions.ts`, `apps/web-hub/src/components/admin/tenant-360-view.tsx`
  - **Quotas, côté Cloud** : `supabase/migrations/20261228120000_plan_quotas.sql` (nouveau)
  - **Quotas, côté desktop** :
    - `apps/desktop/lib/api/license.ts` (quota en cache)
    - `apps/desktop/lib/sync/CloudSyncService.ts` (`claimDeviceSeat`)
    - `apps/desktop/lib/sync/cloudMembers.ts`
    - `apps/desktop/app/actions/user.actions.ts`
  - **Quotas, côté Hub** : `apps/web-hub/src/app/admin/tenants/actions.ts` (`releaseDeviceAction`), `src/app/admin/tenants/[id]/page.tsx`, `src/components/admin/tenant-360-view.tsx`
  - **Bris de glace, côté Cloud** : `supabase/migrations/20261228130000_break_glass_grants.sql` (nouveau)
  - **Bris de glace, côté Hub** :
    - `apps/web-hub/src/lib/breakGlass.ts` (nouveau)
    - `src/app/admin/tenants/actions.ts` (`breakGlassAccessAction`, `revokeBreakGlassAction`)
    - `src/components/admin/break-glass-banner.tsx` (nouveau)
    - `src/app/admin/layout.tsx`
    - `src/app/admin/tenants/[id]/support/page.tsx` (nouveau)
    - `src/lib/kpi/securityQueries.ts`
    - `src/components/admin/breadcrumb.tsx`
  - **Restauration** :
    - `apps/desktop/lib/db/restore-apply.ts`, `lib/restore.ts`, `lib/restore-shared.ts`, `app/actions/restore.actions.ts`, `components/features/settings/BackupRestoreCard.tsx` (nouveaux)
    - `lib/db.ts`, `lib/permissions.ts`, `components/pages/settings.tsx`
    - `main/ipc.js`, `preload.js`, `types/electron.d.ts`
    - `lib/utils/auditFormatter.ts`
  - **Revue des écrans et nettoyage** :
    - `apps/desktop/next.config.mjs` (CSP)
    - `lib/device/deviceId.ts`, `main/server.js` (version de l'application)
    - `lib/services/ExportService.ts`, `lib/utils/excel-export.ts`, `components/features/export/DataExportModal.tsx`, `app/actions/ai-copilot.actions.ts`
    - `components/pages/stock/StockMovementDialog.tsx`, `components/theme-toggle.tsx`
    - `apps/web-hub/src/components/admin/tenants-table.tsx`
    - Fichiers orphelins supprimés : `components/features/{invoices,quotes}/*`, `components/printable-document.tsx`, `hooks/useAnimatedNumber.ts`
  - **Catalogues** : `docs/audits/fiabilite-2026-12-28/01-catalogue-scenarios-hub.md`, `docs/audits/fiabilite-2026-12-28/02-complement-catalogue-desktop.md`
  - **Tests** :
    - `apps/web-hub/tests/security-licences.test.ts`, `tests/tenant-management.test.ts`
    - `apps/web-hub/tests/plan-quota-hub.test.ts`, `tests/break-glass.test.ts` (nouveaux)
    - `apps/desktop/tests/unit/plan-quota-2026-12-28.test.ts`, `tests/unit/integrity/restore-backup-2026-12-28.test.ts` (nouveaux)
    - `apps/desktop/tests/unit/l3-table-unique-droits.test.ts`

## Documentation Source

- Context7 sources :
  - `/websites/radix-ui_primitives` : un Dialog a toujours un titre, et une description ou `aria-describedby={undefined}` ; le focus est piégé puis rendu ; Échap ferme la fenêtre.
  - `/shadcn-ui/ui` : champ avec `aria-invalid` et message d'erreur relié.
  - `/websites/sonner_emilkowal_ski` : une notification de chargement est mise à jour par son identifiant, en succès ou en échec.
- Official fallback sources :
  - `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/page.md` (`searchParams` est une promesse).
  - Documentation Electron de `app.relaunch()` : la relance a lieu à la sortie de l'instance courante. Elle est suivie ici de `app.quit()`, qui passe par l'arrêt propre du serveur et de SQLite déjà en place (`before-quit`).
- Date checked: 2026-12-28

## Context

Demande du 28/12 : analyser tous les points ouverts du Hub et du desktop et les corriger, pour une application fiable et cohérente. Quatre décisions ont été prises par l'utilisateur ce jour-là :

1. **Prolongation** : une prolongation remet en service une organisation expirée, mais pas une organisation suspendue. Jusque-là, elle ne changeait jamais le statut.
2. **Quotas** : les formules annoncent `max_users` et `max_devices`, mais rien ne les appliquait. Désormais, tout dépassement est bloqué.
3. **Bris de glace** : c'est désormais un vrai accès en lecture seule, limité dans le temps, gardé en base, avec un bandeau persistant et chaque consultation auditée. Avant, il écrivait une ligne d'audit et affichait un bandeau qui disparaissait au rechargement, sans rien ouvrir.
4. **Restauration** : il existe désormais un écran de restauration (lot L6 de la mission 09). Avant, les sauvegardes quotidiennes vérifiées existaient sans aucun moyen de les restaurer.

D'autres constats ont été faits pendant les vérifications :

- **Écritures partielles** : sur le desktop, « désactiver son propre compte » n'était refusé qu'après avoir déjà écrit le nom, le rôle ou le mot de passe.
- **Marque d'un autre client** : les exports Excel de toutes les organisations portaient « Global Maintenance » (auteur et pied de page). C'était aussi la valeur de repli du nom d'entreprise.
- **CSP** : la politique de sécurité du contenu bloquait le WebAssembly de react-pdf, chargé en `data:`.
- **Version** : la version remontée au Hub était codée en dur.
- **Hub** :
  - un poste réservé apparaissait « Erreur » ;
  - les échecs d'enregistrement des notes et de changement de statut n'étaient pas affichés dans la vue 360 ;
  - le filtre des organisations n'avait pas « expirées » ;
  - le compteur de bris de glace aurait compté chaque consultation.

## Decision

- **Prolongation** :
  - `extendLicenseAction` n'accepte qu'un nombre entier de jours, de 1 à 3650.
  - Elle remet le statut à `active` seulement si l'organisation est `expired`.
  - L'audit garde l'ancien statut et indique s'il y a eu réactivation.
- **Quotas, côté Cloud** :
  - Les quotas sont garantis par la base, quel que soit le chemin d'écriture : déclencheurs sur `sync_devices` et `profiles`, verrou consultatif par organisation.
  - Un poste réserve sa place avant de synchroniser (`claim_device_seat`, réponse `{allowed, used, max, plan}`).
  - Une organisation déjà au-delà de son quota garde l'existant ; seuls les ajouts sont refusés.
- **Quotas, côté desktop** :
  - Le desktop garde le dernier quota connu, pour refuser hors ligne la création ou la réactivation d'un utilisateur de trop.
  - Il refuse de synchroniser un poste sans place, avec le motif.
  - La connexion locale n'est jamais bloquée.
- **Quotas, côté Hub** :
  - La vue 360 affiche l'utilisation (« 4 / 5 », « 2 / 2 quota atteint »).
  - Un poste peut être libéré, avec un motif et un audit.
  - Le Hub prévient quand une nouvelle formule est déjà dépassée.
- **Bris de glace, côté base** :
  - La table `hub_break_glass_grants` (RLS en lecture pour le super-administrateur, aucune écriture directe) garde chaque accès : motif d'au moins 10 caractères, durée de 15 à 240 minutes, un seul accès actif par administrateur et par organisation.
  - La lecture des factures, devis et clients passe uniquement par `hub_break_glass_documents` (liste paginée, recherche) et `hub_break_glass_document` (détail, avec lignes et règlements).
  - Ces fonctions exigent un accès actif du super-administrateur qui appelle, et écrivent l'audit dans la même transaction : l'écran ne peut rien montrer sans trace.
- **Bris de glace, côté Hub** :
  - Le bandeau est lu en base dans le layout d'administration, donc visible sur toutes les pages. Il montre le temps restant et permet « Consulter » et « Fermer l'accès ».
  - La page `/admin/tenants/[id]/support` est sans aucune action d'écriture.
- **Restauration** :
  - L'écran (administrateur seulement) contrôle la sauvegarde : intégrité, schéma non plus récent, même organisation, au moins un administrateur actif, et fichier uniquement dans le dossier des sauvegardes.
  - Il copie ensuite la sauvegarde à part, pour que la rotation ne puisse plus l'effacer, puis fait une sauvegarde de sécurité vérifiée de l'état courant, sans supprimer de sauvegarde existante, et écrit un marqueur.
  - L'échange a lieu au démarrage suivant, dans `lib/db.ts` avant l'ouverture de la base. La copie est vérifiée de nouveau, et l'ancienne base est mise de côté avec son WAL, jamais supprimée. En cas d'échec, la base courante reste.
  - Le compte rendu est affiché, puis audité une seule fois dans la base restaurée.
  - Le redémarrage se fait par IPC (`app:relaunch`). Hors Electron, l'écran demande de relancer l'application.
  - Un bouton « Sauvegarder maintenant » permet une sauvegarde manuelle avant une opération risquée.
- **Revue des écrans** :
  - `connect-src data:` ajouté à la CSP.
  - Version réelle de l'application passée par Electron (`FACTURIER_APP_VERSION`).
  - Marque « Facturier » et repli « Votre entreprise ».
  - Description ajoutée à la fenêtre de mouvement de stock, nom accessible au bouton de thème.
  - Messages d'échec affichés dans la vue 360, filtre « Expirés ».
  - Fichiers orphelins supprimés.
  - L'analyse statique (fenêtres sans description, boutons sans nom, notifications de chargement non résolues, résultats d'actions ignorés, actions destructrices sans confirmation) n'a pas trouvé d'autre cas.

## Alternatives Considered

- Quotas vérifiés seulement par le desktop : rejeté. Un autre chemin (rattachement Cloud, écriture directe) les contournerait.
- Bris de glace par simple filtre côté écran, avec les lectures super-administrateur existantes : rejeté. L'audit de chaque consultation dépendrait de l'écran.
- Remplacer la base ouverte « à chaud » : rejeté. Les connexions et le WAL du processus serveur rendent l'échange dangereux. Il est fait à froid, au démarrage.

## Risks

- **Migrations non appliquées** : tant que les migrations 20261228120000 et 20261228130000 ne sont pas appliquées en production, le desktop ignore la réservation de place et le Hub affiche un message nommant la migration à appliquer.
  - Mitigation : appliquer les deux migrations (elles peuvent être rejouées sans risque).
- **Super-administrateur et RLS** : un super-administrateur garde, par les politiques existantes, un accès en lecture aux tables métier. Les indicateurs en ont besoin. Le bris de glace garantit l'audit de ce que montre l'écran, pas d'une requête manuelle.
  - Mitigation : point inscrit au catalogue Hub ; à durcir en servant les indicateurs par des fonctions dédiées.
- **Restauration d'un poste rattaché au Cloud** : la synchronisation suivante ramène les documents déjà envoyés.
  - Mitigation : prévenu dans la fenêtre de confirmation ; ancienne base et sauvegarde de sécurité conservées.
- **Aucun passage automatique au statut `expired`** : décision produit à prendre (voir le catalogue Hub).

## Verification

- Commands :
  - `npx tsc --noEmit` (desktop) : 0 erreur.
  - `npx tsc --noEmit -p .` (Hub) : 0 erreur.
  - `npx vitest run --maxWorkers=1` (Hub) : 11 fichiers, 92 tests réussis.
  - Desktop : `npx vitest run tests/unit/plan-quota-2026-12-28.test.ts tests/unit/integrity/restore-backup-2026-12-28.test.ts tests/unit/integrity/backup-wal-restore.test.ts tests/unit/backup.test.ts tests/unit/l3-table-unique-droits.test.ts tests/unit/l2-revocation-session.test.ts tests/unit/l8-tracabilite-et-secret-smtp.test.ts tests/unit/security --maxWorkers=1`.
  - Desktop, suite unitaire complète (`npx vitest run --maxWorkers=1`) : 115 fichiers, 904 tests réussis.
- Migrations rejouées deux fois sur PostgreSQL 17 local (image Supabase) :
  - quotas : 8 scénarios ;
  - bris de glace : 17 scénarios (refus sans accès, motif, durée, révocation, échéance, membre, RLS, insertion directe, audit = 5 lignes attendues).
- Écrans réels :
  - Hub sur :4000 contre la pile Supabase locale : quotas affichés, libération d'un poste, ouverture du bris de glace, bandeau sur une autre page, liste, recherche, détail d'une facture, onglet Clients, fermeture, compteurs du journal de sécurité.
  - Desktop (renderer, base jetable) : « Sauvegarder maintenant », vérification, confirmation par « RESTAURER », sauvegarde de sécurité, arrêt forcé du serveur, redémarrage. Au redémarrage : restauration appliquée, client ajouté après la sauvegarde absent, audit « Sauvegarde restaurée » unique, ancienne base conservée.
- Expected result : tout ce qui précède est réussi ; les deux migrations restent à appliquer en production par l'utilisateur.
