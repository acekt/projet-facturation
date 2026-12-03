# 04 — Structure du code et organisation du dépôt

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).
>
> **Méthode** : `git ls-files` et `git status` (avec `GIT_OPTIONAL_LOCKS=0`), puis comptage des lignes. On ne compte que les extensions `ts`, `tsx`, `js`, `mjs`, `cjs`, `sql`, `yml` et `json`, hors `node_modules` et `package-lock`.

## 1. Vue chiffrée

**568 fichiers de code** recensés : 300 identiques à HEAD, 168 modifiés localement et 100 non suivis.

| Zone | [HEAD] | [LOCAL-MODIFIÉ] | [NON-SUIVI] |
|---|---:|---:|---:|
| `apps/desktop/app` | 6 | 27 | 2 |
| `apps/desktop/components` | 23 | 70 | 5 |
| `apps/desktop/lib` | 37 | 36 | 13 |
| `apps/desktop/main` et `main.js` | 3 | 5 | 0 |
| `apps/desktop/hooks` | 2 | 0 | 2 |
| `apps/desktop/tests` | 94 | 15 | 67 |
| `apps/desktop/scripts` | 6 | 0 | 7 |
| `apps/desktop`, fichiers racine (configuration, `proxy.ts`, `preload.js`, `instrumentation*.ts`) | 10 | 4 | 2 |
| `apps/web-hub` (src, tests, configuration) | 75 | 0 | 0 |
| `packages/database` | 4 | 1 | 0 |
| `packages/ui` | 27 | 11 | 0 |
| `supabase` | 9 | 0 | 1 |
| `scripts/` (racine) et `.github` | 3 | 0 | 1 |

**Lecture** :
- Le Hub web est entièrement identique à HEAD.
- Le desktop est majoritairement modifié localement.
- 67 fichiers de tests desktop n'ont jamais été commités.

## 2. Arborescence logique commentée

```text
fintech-invoicing-app/                 racine du monorepo (npm workspaces + Turborepo 2)
├── package.json                       scripts racine : dev, build:desktop, typecheck, test, quality
├── turbo.json                         tâches build, typecheck, test (test dépend de ^typecheck)
├── tsconfig.json                      alias globaux @/* → apps/desktop/*, @workspace/*
├── AGENTS.md / CLAUDE.md / .antigravity   consignes pour les agents IA (mentionnent PowerSync : obsolète)
├── PROJECT_BRIEF.md, CURRENT_STATE.md, LAST_SESSION.md   [NON-SUIVI] mémoire de passation au 18/11
├── AUDIT_360.md                       ancien audit, au commit 5a96de7
├── tree.txt, project_structure.txt    instantanés d'arborescence suivis (périmés)
├── .github/workflows/release.yml      SEUL pipeline CI : construction et publication sur tag v*
├── scripts/                           check-decision-records.js, check-desktop-health.mjs
├── docs/
│   ├── decisions/                     97 ADR (0001–0097, dont certaines non suivies)
│   ├── audits/                        rapports des missions 05, 06, 08, 09
│   ├── audit/, plans/, rapport/, uml/, archive/   rapports et plans antérieurs
│   │                                  (archive/sync_rules.yaml = règles PowerSync retirées)
│   └── ARCHITECTURE.md, RUNBOOK.md    du 28/10, en partie contredits par le code (voir 03 et 15)
├── supabase/
│   ├── migrations/                    8 migrations PostgreSQL (13/10 → 28/10)
│   ├── deploy_all_migrations.sql      bundle consolidé du 22/10 (4 migrations seulement)
│   └── tests/database/                pgTAP (tenant_isolation_rls.test.sql, NON-SUIVI)
├── packages/
│   ├── database/  (@workspace/database)  types partagés + moteur fiscal unique (src/fiscal)
│   └── ui/        (@workspace/ui)        35 composants Radix/Shadcn + theme.css
└── apps/
    ├── desktop/   (facturier-desktop)    client lourd Electron + Next.js
    │   ├── main.js, main/*.js, preload.js    processus principal Electron, IPC, serveur interne
    │   ├── proxy.ts                       contrôle de session des requêtes Next (convention Next 16)
    │   ├── instrumentation*.ts            arrêt propre + sauvegarde quotidienne (NON-SUIVI)
    │   ├── app/                           App Router : / (coquille), /login, /setup, /api/health
    │   │   └── actions/                   20 fichiers de Server Actions = « backend » du desktop
    │   ├── components/                    écrans (pages/), éléments (features/, editor/, layout/)
    │   ├── lib/
    │   │   ├── db.ts, db/migrations/      connexion SQLite + 14 migrations
    │   │   ├── repositories/              8 dépôts SQL
    │   │   ├── services/                  9 services métier (dont ExportService, mort)
    │   │   ├── api/                       session, tenant, licence, numérotation, audit, logique des statuts
    │   │   ├── sync/                      CloudSyncService, schéma de sync, télémétrie, membres cloud
    │   │   ├── store.ts, store/           Zustand (slices)
    │   │   └── permissions.ts, validations.ts, utils/, constants/
    │   ├── hooks/, lib/hooks/             hooks React (doublon useAnimatedNumber)
    │   ├── tests/                         unit (inclus par défaut), integration, security, e2e, performance, audit-08
    │   ├── scripts/                       seeds, préparation du standalone, icônes, outils de diagnostic
    │   ├── electron-builder.yml           configuration du paquet (contredit le bloc build de package.json)
    │   └── data/                          (ignoré) base de dev + 141 fichiers de sauvegarde
    └── web-hub/   (web-hub)                Hub super-administrateur Next.js + Supabase SSR
        ├── src/app/                       /login, /mfa/*, /admin/* (9 écrans)
        ├── src/lib/kpi/                   requêtes et actions (clé service_role)
        ├── src/lib/auth/dal.ts            garde requireSuperadmin
        └── tests/                         8 suites Vitest
```

## 3. Fichiers structurants à lire en priorité

| Pour comprendre… | Fichiers |
|---|---|
| Le démarrage | `apps/desktop/main.js` → `main/server.js` → `main/window.js` ; `instrumentation-node.ts` |
| La session et les droits | `lib/api/auth.ts`, `app/actions/auth.actions.ts`, `lib/permissions.ts`, `lib/api/session-activity.ts`, `proxy.ts` |
| Les données locales | `lib/db.ts`, `lib/db/migrations/index.ts` et `0001…0014` |
| Le métier | `lib/services/InvoiceService.ts`, `QuoteService.ts`, `CreditNoteService.ts`, `app/actions/payment.actions.ts`, `lib/api/numbering.ts` |
| La synchronisation | `lib/sync/CloudSyncService.ts`, `localSchema.ts`, `lib/cloud/cloudSyncPreference.ts`, `components/cloud-sync-runner.tsx` |
| L'interface | `components/pages/protected-app-shell.tsx`, `components/layout/navigation.tsx`, `components/data-sync.tsx`, `lib/store.ts` |
| Le Hub | `apps/web-hub/src/lib/auth/dal.ts`, `utils/supabase/*.ts`, `lib/kpi/*.ts` |
| Le cloud | `supabase/migrations/*.sql` |

## 4. Conventions observées

| Convention déclarée (`.antigravity` §5) | Observation | Statut |
|---|---|---|
| Composants en PascalCase, utilitaires en camelCase | **Mixte** : `components/pages/*.tsx` en kebab-case (`invoice-editor.tsx`), sous-composants en PascalCase | PARTIELLEMENT CONFIRMÉ |
| Interfaces préfixées par `I` | Mixte : `ILicenseStatus` et `IEnrollmentInput` cohabitent avec `DbInvoice` et `SyncReport` | PARTIELLEMENT CONFIRMÉ |
| `any` interdit sans justification | 36 occurrences de `: any` ou `as any` dans `app/`, 78 dans `components/`, 38 dans `lib/`, 36 dans `web-hub/src`, 7 dans `packages/*/src` | Convention **non respectée** (CONFIRMÉ) |
| Fins de ligne CRLF dans `apps/desktop` | Git signale de nombreux fichiers en LF (« LF will be replaced by CRLF ») | CONFIRMÉ (incohérence sans effet fonctionnel) |
| Alias | `@/*` pointe vers la racine de `apps/desktop` dans les deux `tsconfig` ; `@workspace/ui/*` et `@workspace/database` pointent vers les sources des packages | CONFIRMÉ |

## 5. Fichiers générés, temporaires et encombrants

| Élément | État Git | Remarque |
|---|---|---|
| `release/` (racine) | ignoré | Ancien build : `release/win-unpacked/.../standalone/data/` contient `database.sqlite` et `test.sqlite` (constat [DAT-08](21-EVIDENCE-REGISTER.md), métadonnées seulement) |
| `data/` (racine), `apps/desktop/data/` | ignorés | Bases de dev, 141 fichiers de sauvegarde |
| `apps/desktop/facturier.db` | ignoré par motif | Fichier vide (0 octet), résidu |
| `dist/`, `test-results/`, `.turbo/`, `sceenshorts/`, `.idea/` | ignorés | Artefacts locaux |
| `tree.txt`, `project_structure.txt` | **suivis** | Instantanés figés, sans valeur de référence |
| `apps/desktop/build/` | suivi | Icônes et ressources d'installeur |
| `apps/desktop/scripts/seed-history-4years.ts` (3 202 lignes, NON-SUIVI), `seed_multiyear.ts` | — | Générateurs de données de démonstration |

## 6. Code mort, orphelins et doublons

Le détail et les preuves sont dans [17](17-TECHNICAL-DEBT-RISKS.md) (DET-01 à DET-15).

- **Code mort** : `lib/services/ExportService.ts` [HEAD], importé mais jamais appelé, et `lib/api/permissions.ts` [HEAD], sans aucun import.
- **Composants orphelins** : `components/features/invoices/InvoiceFilters.tsx`, `features/quotes/QuoteFilters.tsx`, `components/printable-document.tsx`.
- **Doublons** :
  - `hooks/useAnimatedNumber.ts` et `lib/hooks/useAnimatedNumber.ts` (tous deux non suivis) ;
  - `InvoiceDeleteDialog` et `QuoteDeleteDialog` présents en deux exemplaires (`features/` et `pages/`).
- **Code vestigial dans `proxy.ts`** : il protège des routes `/api/users`, `/api/clients`, `/api/audit-logs` qui n'existent plus. La seule route API restante est `/api/health` (constat [ARC-03](21-EVIDENCE-REGISTER.md)).

## 7. Fichiers surdimensionnés (plus de 750 lignes, hors tests)

| Lignes | Fichier | Origine |
|---:|---|---|
| 3 202 | `apps/desktop/scripts/seed-history-4years.ts` | NON-SUIVI |
| 1 395 | `apps/desktop/app/actions/ai-copilot.actions.ts` | NON-SUIVI |
| 1 150 | `apps/desktop/components/features/export/DataExportModal.tsx` | LOCAL-MODIFIÉ |
| 955 | `apps/desktop/lib/sync/CloudSyncService.ts` | LOCAL-MODIFIÉ |
| 893 | `apps/desktop/components/dashboard/admin.tsx` | LOCAL-MODIFIÉ |
| 879 | `apps/desktop/lib/repositories/MetricsRepository.ts` | LOCAL-MODIFIÉ |
| 869 | `apps/desktop/components/features/share/ShareDocumentModal.tsx` | LOCAL-MODIFIÉ |
| 860 | `apps/desktop/components/pages/ledger.tsx` | LOCAL-MODIFIÉ |
| 818 | `apps/web-hub/src/components/admin/sync-fleet-view.tsx` | HEAD |
| 811 | `apps/desktop/components/pages/invoice-editor.tsx` | LOCAL-MODIFIÉ |
| 764 | `apps/desktop/components/pages/quote-editor.tsx` | LOCAL-MODIFIÉ |
| 758 | `apps/web-hub/src/components/admin/announcements-alerts-view.tsx` | HEAD |

## 8. Dossiers indispensables

| Pour… | Dossiers |
|---|---|
| **Comprendre** | `docs/decisions/`, `apps/desktop/lib/`, `apps/desktop/app/actions/`, `supabase/migrations/` |
| **Développer** | `apps/desktop/{app,components,lib,main}`, `packages/*/src`, `apps/web-hub/src` |
| **Tester** | `apps/desktop/tests/unit` (seul périmètre par défaut), `apps/web-hub/tests`, `supabase/tests` |
| **Livrer** | `apps/desktop/{electron-builder.yml,package.json,scripts/prepare-standalone.js,next.config.mjs,build/}`, `.github/workflows/release.yml` |
