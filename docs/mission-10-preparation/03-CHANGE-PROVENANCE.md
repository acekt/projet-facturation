# 03 — Origine des modifications et niveau de confiance

> **Préparation documentaire, en lecture seule.** Aucune attribution n'est fondée sur le seul nom d'un fichier. En cas de doute, la règle appliquée est : **ORIGINE INCONNUE — NE PAS CLASSER COMME TRAVAIL DE CLAUDE CODE.**

## 1. Méthode : trois preuves indépendantes, croisées

| # | Preuve | Ce qu'elle établit | Fiabilité |
|---|---|---|---|
| P1 | **Photographie Git du 17/11 à 02:46** (`Downloads\facturier-backups\2026-11-17\work\`) : liste et correctif des 151 fichiers suivis modifiés, archive de leur contenu, liste et archive des 45 fichiers non suivis | L'état exact de la copie de travail **avant** la quasi-totalité des interventions de Claude Code | Élevée. Archives vérifiées contre `MANIFEST.sha256` (11/11). Les 151 pré-images du correctif sont égales aux blobs de HEAD ; les 151 post-images égales au contenu archivé |
| P2 | **Journaux de session Claude Code** (4 sessions, du 17/11 00:17 UTC au 01/12, plus 1 sous-agent) : écritures Write/Edit (chemin, horodatage, contenu avant/après) et commandes PowerShell, Bash ou Node qui écrivent | Ce que Claude a écrit, quand, et dans quelle mission (consignes datées) | Élevée pour Write/Edit. Pour les commandes, chaque cas a été recoupé un à un avec la date de modification du fichier (écart inférieur à 2 minutes) |
| P3 | **Rejeu et dates de modification** : les écritures de Claude sont annulées, de la plus récente à la plus ancienne, à partir du fichier actuel ; on compare ensuite le résultat à HEAD ou à l'état du 17/11. Pour chaque fichier, la date de modification est aussi comparée à la dernière intervention de Claude | Aucune modification postérieure de source inconnue | Élevée. **Un seul écart**, expliqué : le logo PNG copié par `Copy-Item`, qui conserve la date d'origine |

**Limite.** Les journaux d'Antigravity et de Codex sont des bases `.db` et `.sqlite`. Ils n'ont **pas été ouverts** (règle 4.3), seules leurs dates ont été relevées. Aucun journal Claude Code antérieur au 17/11 n'existe pour ce projet.

## 2. Résultat global (346 entrées)

| Qualification | Fichiers | Preuve | Confiance |
|---|---:|---|---|
| **TRAVAIL DE MISSION IDENTIFIÉ (Claude Code), entièrement** | **151** | | |
| — créés par Claude après le 17/11 | 128 | P2 (Write de type « création » ; pour 2 fichiers, commande `Copy-Item` ou Bash), et absents de P1 | Confirmée |
| — créés par Claude le 17/11, avant la photographie | 2 | P2 : `tenant-isolation-hardening.test.ts` (00:56 UTC) et `tenant_isolation_rls.test.sql` (01:01 UTC) | Confirmée |
| — fichiers suivis, intacts au 17/11, modifiés ensuite par Claude seul | 21 | Absents des modifications de P1 ; écritures dans P2 ; rejeu P3 sans résidu | Confirmée |
| **MIXTE : modification préexistante, puis travail de mission** | **57** | P1 donne l'état exact au 17/11 ; P2 et P3 attribuent la différence entre le 17/11 et aujourd'hui à Claude | Séparation **confirmée et exacte**. Auteur de la part antérieure : **non déterminé** |
| **MODIFICATION PRÉEXISTANTE, inchangée depuis le 17/11** | **137** | Contenu identique à P1 (97 suivis, 40 non suivis) ; aucune écriture de Claude, sauf `lib/types/api.ts`, modifié puis rétabli à l'identique le 24/11 | Préexistence **confirmée**. Auteur : **NON DÉTERMINÉ** |
| **GÉNÉRÉ** (`apps/desktop/AGENTS.md`) | **1** | Contient le bloc `nextjs-agent-rules` écrit par `next dev` (`node_modules/next/dist/server/lib/generate-agent-files.js`) ; daté du 18/11 à 22:49, pendant la mission 08 | Probable |
| **Total** | **346** | | |

**À qui appartient le travail préexistant (137 fichiers et la part antérieure des 57 mixtes) ?**
- Il a été produit entre le **10/11 à 15:42** et le **17/11 à 00:26**, heure locale, après le commit `cabf247` du 09/11.
- Ce n'est pas du travail de Claude Code : il est antérieur à la première session et ne figure dans aucun journal.
- Deux conversations Antigravity (Gemini) étaient actives sur cette période, l'une jusqu'au 16/11 à 01:24, l'autre jusqu'au 17/11 à 00:27. De plus, le Copilot a été modifié pour la dernière fois à 00:26.
- C'est un **indice temporel**, pas une preuve de contenu. Ce travail est donc classé « **MODIFICATION PRÉEXISTANTE — utilisateur ou outil piloté par l'utilisateur, auteur non déterminé** ». Il ne doit pas être attribué à Claude Code dans les messages de commit (décision [D-02](10-USER-DECISIONS.md)).

## 3. Attribution par mission (travail de Claude Code)

Les fenêtres de mission sont reconstituées à partir des consignes datées des journaux (UTC).

| Mission | Période (UTC) | Fichiers concernés (principaux) | Preuve | Confiance |
|---|---|---|---|---|
| **M03** : tests de sécurité multi-tenant (F1 à F6) | 17/11, 00:49 → 01:15 | `tests/unit/security/tenant-isolation-hardening.test.ts`, `supabase/tests/database/tenant_isolation_rls.test.sql` | Write à 00:56 et 01:01 ; consigne « MISSION 03 » | Élevée |
| **M04B à M04L** : série F3 | 17/11, 01:43 → 18:34 | **Aucun fichier de `main`** : travail fait dans le worktree `facturier-sec-f3`, commité puis poussé (`a153637`) | Consignes ; commit | Élevée |
| **Latence de navigation et de connexion** (ADR-0088) | 17/11, 21:32 → 21:57 | `login-client.tsx`, `protected-app-shell.tsx`, `navigation.tsx`, `topbar.tsx`, `force-password-change-dialog.tsx`, `supabaseSession.ts`, `supabase-session-logout.test.ts`, ADR-0088 | Edit/Write | Élevée |
| **M05** : audit de performance | 17/11, 21:57 → 23:21 | `tests/performance/audit-05/*`, `docs/audits/performance/*` (dont `scripts/rls_explain.sql`, écrit par une commande Bash à 23:04) | Write ; commande | Élevée |
| **M06** : intégrité, synchronisation, sauvegardes | 17/11, 23:21 → 18/11, 18:59 | Migration `0012`, `CloudSyncService.ts`, `lib/backup.ts`, `main/backup.js`, `main/server.js`, `main.js`, `cloud-sync-runner.tsx`, `InvoiceRepository.ts`, `migrations/index.ts`, `instrumentation.ts`, `tests/unit/integrity/*`, `tests/helpers/fake-supabase.ts`, `docs/audits/integrity/*`, ADR-0089 | Write/Edit, et scripts `patch-electron.mjs`, `patch-backup-2.mjs`, `patch-backup-3.mjs` lancés sur ces fichiers (00:11 et 01:54-01:55) | Élevée |
| **Passation** | 18/11, 18:59 → 20:04 | `PROJECT_BRIEF.md`, `CURRENT_STATE.md`, `LAST_SESSION.md`, `06-corrections.md` | Write | Élevée |
| **M08** : audit fonctionnel, lots 0 à 1B, M08-001 | 18/11, 20:21 → 19/11, 08:12 | `tests/audit-08/*`, `instrumentation-node.ts`, `docs/audits/mission-08/*` | Write/Edit | Élevée |
| **M08, corrections du 20/11** : stock et livre (opérateur), démonstration, M08-018, M08-020, M08-023 | 19/11, 23:54 → 20/11, 11:38 | Migration `0013`, ADR-0090 et 0091, `scripts/demo-seed/*` (dont le logo, copié par `Copy-Item`), `next.config.mjs` (copié depuis la copie de construction après vérification), `StockRepository.ts`, `LedgerRepository.ts`, pages stock et livre, tests `m08-*`, `packaging-*`, `pages-no-db-at-prerender` | Write/Edit ; commandes | Élevée |
| **M08-024** : création invisible | 20/11, 11:38 → 23/11 | `ClientViews.tsx`, `ServiceViews.tsx` (PowerShell, 23/11 à 18:49), `use-reveal-created.ts`, `insertByName.ts`, slices | Commande et Edit | Élevée |
| **M08, 23/11** : splash, instance unique, Cloud par poste (ADR-0092) | 23/11, 18:13 → 24/11, 00:36 | `main.js`, `main/window.js`, `cloudSyncPreference.ts`, `cloud-preference.actions.ts`, `CloudSyncSettingsCard.tsx`, `sync.actions.ts`, `setup.actions.ts`, `settings.tsx`, tests associés | Write/Edit | Élevée |
| **M09** : analyse 360 et lots 1 à 5 (ADR-0093 à 0097) | 24/11, 00:36 → 15:37 | Migration `0014`, `permissions.ts`, `session-activity.ts`, `session-idle-guard.tsx`, `quote-validity.ts`, numérotation, devis, avoirs, droits, visibilité de l'équipe, tests `m09-lot*`, `module3-*` | Write/Edit et **remplacements PowerShell** (`ReadAllText`/`WriteAllText`), chacun recoupé avec la date du fichier | Élevée |
| **Catalogue et audit 360** | 30/11 | `docs/audits/mission-09-analyse-360/02-catalogue…`, `docs/audit-360/*` (24) | Write | Élevée |

La mission de chaque fichier figure dans la colonne « Missions » de [02](02-MODIFIED-FILES-INVENTORY.md).

## 4. Fichiers dont la part préexistante est la plus importante (MIXTES)

Pour ces fichiers, l'essentiel du changement par rapport à HEAD **ne vient pas de Claude**. Le nombre de lignes résiduelles provient du rejeu P3.

| Fichier | Lignes changées depuis HEAD | Dont part préexistante (estimée par rejeu) | Missions de Claude |
|---|---:|---:|---|
| `components/pages/quotes.tsx` | 495 | 489 | M09 L2 |
| `components/pages/ledger.tsx` | 467 | 453 | M08 (corrections 20/11) |
| `components/pages/stock.tsx` | 416 | 411 | M08 (corrections 20/11) |
| `components/layout/topbar.tsx` | 399 | 388 | ADR-0088 |
| `lib/services/InvoiceService.ts` | 406 | 361 | M08, M09 L2 et L3 |
| `components/pages/services.tsx` | 361 | 346 | M08-024 |
| `components/pages/clients.tsx` | 294 | 285 | M08-024 |
| `components/pages/credit-notes.tsx` | 296 | 280 | M09 L1 |
| `components/pages/invoices.tsx` | 220 | 200 | M09 L2 et L4 |

Pour ces fichiers, le plan de commit **sépare exactement** la part préexistante (état du 17/11, série S) de la part de Claude (série C). C'est possible parce que la photographie P1 contient leur contenu intégral au 17/11.

## 5. Cas particuliers

| Fichier | Constat | Qualification |
|---|---|---|
| `apps/desktop/lib/types/api.ts` | Modifié puis **rétabli à l'identique** par Claude le 24/11 (« identique à la sauvegarde »). Sa date change, son contenu non | Préexistant |
| `apps/desktop/AGENTS.md` | Bloc géré par Next.js, régénéré par `next dev` s'il est supprimé | Généré (décision D-09) |
| `apps/desktop/scripts/demo-seed/assets/logo-global-maintenance.png` | Daté du 19/11 à 20:15 ; copié par Claude le 20/11 depuis une image extraite d'un document de la soutenance | Travail de mission (M08). Contient le logo d'une entreprise réelle (décision D-04) |
| `apps/desktop/next.config.mjs` | Partie préexistante (17/11), puis correctif M08-020 appliqué par copie depuis `Downloads\facturier-build`, après comparaison des empreintes | Mixte |
| `tests/unit/cloud-sync.test.ts`, `components/pages/notifications.tsx`, `tests/unit/components/toast-stock-empty-state.test.tsx` | Fichiers **non suivis préexistants** (présents dans P1), complétés ensuite par Claude | Mixte |
| `docs/audit-360/04-…` et `21-…` | Corrigés par `sed` sur les seuls documents d'audit, le 30/11 | Travail de mission |

## 6. Ce qui n'a pas pu être établi

- **L'auteur réel du travail préexistant** : l'utilisateur, Antigravity ou un autre outil. Seul l'utilisateur peut le confirmer ([D-02](10-USER-DECISIONS.md)).
- **Le déclencheur exact de la génération d'`AGENTS.md`** : un `next dev` lancé le 18/11 vers 22:49 (heure locale), sans doute par le harnais de la mission 08 ou par l'utilisateur.
- **Les 9 modifications non commitées du worktree `.gemini/fix_playwright_storage_state`** : elles datent d'août et sont étrangères à la période. Elles ne sont pas attribuées.
