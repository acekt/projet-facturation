# 08 — Plan de commits proposé

> **Proposition seulement. Rien n'a été exécuté.** Aucune branche, aucun ajout à l'index, aucun commit et aucun push n'ont été faits. Chaque commande ci-dessous est indiquée avec son effet. Elle ne doit être lancée qu'après **autorisation explicite** de l'utilisateur et la résolution des décisions de [10](10-USER-DECISIONS.md). `git add .`, `git add -A` et tout ajout global sont **exclus**.

## 1. Stratégie retenue

### 1.1 Principe : tout passe par l'index, la copie de travail reste intacte

1. **Créer une branche dédiée** à partir de l'état actuel, sans toucher aux fichiers. HEAD reste `cabf247` ; seul le nom de branche change.
2. **Série S (V01 à V06)** : l'état **exact du 17/11** est placé dans l'index à partir des archives vérifiées de `facturier-backups\2026-11-17\work\`, avec `git hash-object -w --path` et `git update-index --cacheinfo`. Les fichiers de travail **ne sont jamais réécrits**.
3. **Série C (V07 à V17)** : `git add -- <liste explicite>` place le **contenu actuel**. Pour les 57 fichiers mixtes, le commit C ne montre alors que l'apport de Claude.
4. **Contrôle final** : après le dernier commit, `git status` ne doit plus montrer que les fichiers volontairement écartés, et `git diff HEAD` doit être vide pour tous les fichiers intégrés. C'est la preuve que **rien n'a été perdu ni altéré**.

**Pourquoi c'est réversible.** Tant que rien n'est poussé, revenir à l'état de départ consiste à se replacer sur `main` (`git switch main`) puis à supprimer la branche (`git branch -D …`). La copie de travail n'a jamais été modifiée. Une seconde sécurité existe : les archives du 17/11 et les copies « avant lot » restent intactes dans `facturier-backups`.

### 1.2 Pourquoi pas un commit par mission

Les missions se recouvrent dans les mêmes fichiers. Par exemple, `InvoiceRepository.ts` a été touché par M06, M08 et les lots 4 et 5 de M09, sans que tous les états intermédiaires soient conservés. Un commit par mission obligerait à **fabriquer** des versions intermédiaires jamais exécutées. Le plan s'en tient donc à deux états réels : celui du 17/11 et celui d'aujourd'hui.

### 1.3 Commits intermédiaires

Les commits intermédiaires ne sont **pas destinés à être construits ni livrés**. Ils servent à la lisibilité, à la revue et à l'attribution. Le typecheck de chaque commit est recommandé (§4) ; en cas d'échec, l'option prévue est de **fusionner le groupe avec le suivant avant tout push** (décision D-01).

## 2. Préalables obligatoires (avant la première commande)

| # | Préalable | Qui |
|---|---|---|
| P1 | Décisions D-01 à D-12 tranchées ([10](10-USER-DECISIONS.md)) | Utilisateur |
| P2 | Nouvelle empreinte de la copie de travail, comparée à celle de cette mission ([11](11-PRESERVATION-REPORT.md)) : aucun changement intervenu entre-temps | Session d'intégration |
| P3 | Copie de sauvegarde complète du dossier du dépôt (y compris `.git`) **hors du dépôt**, par exemple `Downloads\facturier-backups\AAAA-MM-JJ-avant-integration\` | Session d'intégration, avec autorisation |
| P4 | Extraction des deux archives du 17/11 dans un dossier **hors du dépôt**, après un nouveau contrôle `sha256sum -c` du manifeste (sans l'archive `ignored-local-SECRETS`) | idem |
| P5 | Aucun processus `next dev` ni application Facturier ouvert sur le dépôt : `next dev` recrée `AGENTS.md` et peut modifier `.next` | Utilisateur |

## 3. Commandes et effets

```powershell
# Toutes les commandes Git avec : $env:GIT_OPTIONAL_LOCKS = '0'  (sauf celles qui écrivent, qui prennent le verrou normalement)

# 0. Branche dédiée — EFFET : crée la branche locale au commit cabf247 et s'y place ;
#    ni l'index, ni les fichiers de travail ne changent (même commit de départ).
git switch -c integration/patrimoine-2026-11

# 1. Série S, pour chaque fichier d'un groupe (liste exacte en annexe) :
#    $src = dossier d'extraction hors dépôt ; $p = chemin relatif dans le dépôt
#    EFFET : écrit le contenu du 17/11 comme objet Git (.git/objects), puis l'inscrit dans l'index ;
#    le fichier de travail N'EST PAS modifié.
$blob = git hash-object -w --path="$p" "$src\$p"
git update-index --add --cacheinfo "100644,$blob,$p"

# 2. Série C — EFFET : copie dans l'index le contenu ACTUEL des seuls fichiers listés.
git add -- <fichier1> <fichier2> ...

# 3. Avant chaque commit — EFFET : aucun (lecture). Vérifier que la liste et le volume sont attendus.
git diff --cached --name-status
git diff --cached --stat

# 4. Commit — EFFET : crée un commit local sur la branche d'intégration. Rien n'est envoyé.
git commit -F <fichier-message>

# 5. Contrôle final — EFFET : aucun (lecture).
git status --porcelain=v2 --untracked-files=all   # ne doit lister que les fichiers volontairement écartés
git diff HEAD --stat                               # doit être vide

# 6. Publication (décision D-12) — EFFET : envoie la branche sur origin. IRRÉVERSIBLE en pratique.
git push -u origin integration/patrimoine-2026-11
```

**Mode des fichiers.** Sous Windows, tous les fichiers sont en `100644`. Les fichiers déjà suivis et modifiés gardent leur mode dans HEAD (vérifier avec `git ls-files -s <p>` avant `update-index`).

## 4. Contrôles à chaque étape

| Moment | Contrôle | Critère |
|---|---|---|
| Avant chaque commit | `git diff --cached --name-status` | Exactement la liste du groupe : ni plus, ni moins |
| Après chaque commit S | `git diff <commit> -- <fichiers du groupe>` comparé à l'archive du 17/11 | Identique |
| Après V04 (fin du socle) | Dans un **worktree de vérification séparé** (`git worktree add ..\facturier-verif <commit>`, puis `npm ci`, ce qui demande un accès réseau à autoriser) : `npm run typecheck` et la suite unitaire | Comparable au relevé historique du 17/11 à 23:54Z : 512 tests, 483 réussis, 29 échecs connus. Les 26 échecs volontaires n'existent pas encore, puisque V15 viendra plus tard. Tout écart est à analyser **avant** de continuer |
| Après V07 à V12 | Même worktree de vérification : typecheck, puis tests ciblés du groupe ([05](05-MIGRATIONS-AND-TESTS-MAPPING.md)) | Typecheck sans erreur. En cas d'échec d'un commit intermédiaire : fusionner avec le groupe suivant (D-01) |
| Après V12 | Suite unitaire complète ; harnais 08 (`vitest.audit-08.config.ts`) | Aucun échec hors échecs connus et documentés |
| Après V15 | Suite unitaire complète | Échecs = exactement les tests rouges volontaires F1 à F6 (25 au dernier relevé), plus les échecs connus |
| Fin | `git diff HEAD` vide ; `npm run quality:decisions` ; **construction de l'installeur depuis le commit final, dans une copie isolée**, puis vérification de démarrage sur une **copie** de la base | Vert ; l'application démarre et la connexion fonctionne |

## 5. Détail des groupes

Origines : **S** = préexistant au 17/11, auteur non déterminé, **non attribué à Claude Code** ; **C** = travail de mission de Claude Code. Les listes exactes figurent en annexe (§7).

### Série S : socle préexistant (état exact du 17/11 à 02:46)

**V01 — Fondations au 17/11** (69 fichiers)
- Objectif : versionner les actions, dépôts, services, le magasin, les migrations 0010 (modifiée) et 0011 avec leur registre au 17/11, la configuration (`package.json` racine et desktop, `tsconfig.json`, `next.config.mjs`, `.env.example`), `main/ipc.js` et `packages/ui`, `packages/database`.
- Dépendances : aucune.
- Risques : migration 0010 modifiée (D-06) ; script npm `seed:4years` (D-05).
- Tests : aucun isolément (typecheck au point de contrôle V04).
- Critère : contenu identique à l'archive.
- Message :
  ```
  chore(desktop): snapshot pre-existing foundations (working copy of 2026-11-17)

  Travail préexistant, réalisé entre le 10/11 et le 17/11/2026 hors des sessions
  Claude Code ; auteur à confirmer par l'utilisateur. Contenu identique à la
  photographie du 17/11 02:46 (facturier-backups/2026-11-17, manifeste vérifié).
  Inclut les migrations 0010 (2 index ajoutés après publication) et 0011.
  ```

**V02 — Copilot au 17/11** (6 fichiers)
- Contenu : `ai-copilot.actions.ts`, `FacturierCopilotDrawer.tsx`, `ai-copilot.test.tsx`, ADR 0083, 0085 et 0086.
- Dépendances : V01 (`lib/env.ts`).
- Risques : **F6 présent** ; données envoyées à un fournisseur d'IA (D-03).
- Message :
  ```
  feat(copilot): snapshot pre-existing AI copilot (2026-11-17)

  Travail préexistant, auteur à confirmer. Défaut connu non corrigé : F6
  (actions sans session, SEC-05). Ne pas construire pour un utilisateur avant
  la correction R-03.
  ```

**V03 — Interface au 17/11** (80 fichiers) : pages, éditeurs, assistant de configuration, tableaux, A4, paramètres, `globals.css`, `notifications.tsx` (alors non suivi).
- Dépendances : V01, V02.
- Risque : `admin.tsx` contient une donnée personnelle (D-04).
- Message : `feat(desktop-ui): snapshot pre-existing UI rework (2026-11-17)`, avec le même paragraphe de provenance.

**V04 — Tests au 17/11** (21 fichiers)
- Dépendances : V01 à V03.
- Critère : point de contrôle du socle (§4).
- Message : `test(desktop): snapshot pre-existing tests (2026-11-17)`.

**V05 — ADR 0070 à 0082 et 0084** (14 fichiers)
- Contrôle : `quality:decisions`.
- Risque : e-mail d'un tiers dans l'ADR-0072 (D-04).
- Message : `docs(adr): add pre-existing decisions 0070-0084`.

**V06 — Scripts de maintenance et de données** (4 fichiers) : **selon D-05**.
- Risques : données d'apparence réelle ; deux scripts écrivent en base.
- Message : `chore(scripts): add pre-existing maintenance and seed scripts (2026-11-17)`.

### Série C : travail de mission de Claude Code (contenu actuel)

Chaque message de la série C se termine par la ligne :
`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

**V07 — Migrations locales 0012 à 0014, registre et types** (5 fichiers)
- Contenu : `0012_sync_conflicts`, `0013_settings_tenant_id`, `0014_normalize_document_statuses`, `migrations/index.ts`, `packages/database/src/types/index.ts`.
- Dépendances : V01 (0011).
- Risque : 0014 réécrit des statuts (R2).
- Tests : `m08-018-settings-tenant`, `m09-lot2-cycle-commercial`, au point de contrôle V12.
- Critère : registre 0001 à 0014 continu, sans trou.
- Message :
  ```
  feat(db): add local migrations 0012-0014 and register them

  0012 sync_conflicts (mission 06, ADR-0089) ; 0013 settings.tenant_id
  (mission 08, ADR-0091) ; 0014 normalisation des statuts (mission 09 lot 2,
  ADR-0096). Sauvegarde vérifiée avant chaque migration. Les commits
  intermédiaires jusqu'au groupe métier ne doivent pas être construits.
  ```

**V08 — Intégrité et sauvegardes** (16 fichiers)
- Contenu : `lib/backup.ts`, `instrumentation*.ts`, diagnostic, `fake-supabase`, 3 tests d'intégrité, `docs/audits/integrity/**`, ADR-0089.
- Dépendances : V07.
- Tests : `integrity/backup-wal-restore`, `instrumentation-runtime`, `invoice-read-no-side-effects`.
- Message : `fix(integrity): consistent WAL backups, clean shutdown and side-effect-free reads (mission 06)`.

**V09 — Processus Electron, démarrage et paquet** (13 fichiers)
- Contenu : `main.js`, `main/server.js`, `main/window.js`, `main/backup.js`, `next.config.mjs`, `apps/desktop/package.json` (`main/**/*` dans `build.files`), pages de connexion et de configuration, 5 tests.
- Dépendances : V08.
- Risque : R7.
- Tests : `packaging-*`, `main-*`, `pages-no-db-at-prerender`.
- Message : `fix(electron): single instance, splash, own-health check and standalone tracing (missions 06, 08)`.

**V10 — Synchronisation Cloud et session Supabase** (16 fichiers), dont l'ADR-0092.
- Dépendances : V07 (0012), V08.
- Tests : `cloud-sync`, `cloud-sync-preference`, `supabase-session-logout`, `integrity/sync-*`.
- Critère : la synchronisation reste **désactivée par défaut**. **F2 n'est pas corrigé.**
- Message : `feat(sync): non-destructive sync with quarantine and conflicts, per-device cloud opt-in (missions 06, 08)`.

**V11 — Navigation, session et droits** (14 fichiers)
- Contenu : connexion, cadre de l'application, `session-activity`, `session-idle-guard`, `permissions.ts`, `action-error`, ADR-0088.
- Dépendances : V02, V03, V10.
- Risque : **F1 reste présent** dans `auth.actions.ts`.
- Tests : `session-idle-guard`.
- Message : `feat(auth): idle session timeout, single permission table, faster login/logout (ADR-0088, mission 09)`.

**V12 — Métier** (72 fichiers)
- Contenu : stock, livre, factures, paiements, avoirs, devis, numérotation, visibilité de l'équipe, création visible, ainsi que 17 fichiers de test et les ADR 0090, 0091, 0093 à 0097.
- Dépendances : V07, V11.
- Tests : tous les `m08-*`, `m09-lot*`, `module3-*` et `CreditNoteService`.
- Critère : suite unitaire et harnais 08 sans nouvel échec.
- Message :
  ```
  feat(desktop): business fixes from missions 08 and 09

  Stock et livre tenus par l'opérateur avec traçabilité (ADR-0090),
  settings.tenant_id et démo (ADR-0091), remboursement plafonné (ADR-0093),
  droits et encaissement (ADR-0094), numérotation à l'émission (ADR-0095),
  cycle commercial (ADR-0096), visibilité de l'équipe (ADR-0097).
  ```

**V13 — Base de démonstration** (5 fichiers) : **selon D-04**.
- Message : `chore(demo): add demo seed (mission 08)`.

**V14 — Outillage d'audit** (34 fichiers) : **selon D-11**.
- Message : `test(audit): add mission 08 harness and mission 05 performance bench`.

**V15 — Tests de sécurité multi-tenant** (2 fichiers) : **selon D-07 et D-08**, après la fusion de F3.
- Message :
  ```
  test(security): add multi-tenant regression suite F1-F6 (expected to fail)

  Tests rouges volontaires tant que F1 à F6 ne sont pas corrigés (mission 03).
  ```

**V16 — Documentation** (31 fichiers, plus les 13 de `docs/mission-10-preparation/`) : **selon D-10**.
- Message : `docs: add mission reports, 360 audit and integration preparation`.

**V17 — `apps/desktop/AGENTS.md`** : **selon D-09**.
- Message : `chore(desktop): add Next.js-managed AGENTS.md`.

## 6. Ordre recommandé et intégration de F3

1. **Série S** : V01 → V02 → V03 → V04 (point de contrôle) → V05 → V06.
2. **Série C** : V07 → V08 → V09 → V10 → V11 → V12 (point de contrôle) → V13 → V14.
3. **F3** : pull request séparée `security/f3-rls-platform-admins` → `main`, revue indépendante, **sans déploiement Supabase** (D-14, D3).
4. **Après F3** : V15, avec la version **F3** du fichier pgTAP (D-07).
5. Puis V16, V17, le contrôle final, et enfin la publication (D-12).

## 7. Annexe : listes exactes de fichiers par groupe

Pour la série S, le contenu est celui de l'archive du 17/11 : `work/tracked-modified-raw.tar` pour les fichiers alors suivis, `work/untracked.tar` pour les autres. Pour la série C, le contenu est celui de la copie de travail actuelle. Les chemins sont donnés depuis la racine du dépôt.

### V01 (série S) : 69 fichiers, dont 0 de test et 0 ADR

```text
apps/desktop/.env.example   [archive : suivi]
apps/desktop/app/actions/audit.actions.ts   [archive : suivi]
apps/desktop/app/actions/auth.actions.ts   [archive : suivi]
apps/desktop/app/actions/client.actions.ts   [archive : suivi]
apps/desktop/app/actions/credit-note.actions.ts   [archive : suivi]
apps/desktop/app/actions/dashboard.actions.ts   [archive : suivi]
apps/desktop/app/actions/invoice.actions.ts   [archive : suivi]
apps/desktop/app/actions/ledger.actions.ts   [archive : suivi]
apps/desktop/app/actions/payment.actions.ts   [archive : suivi]
apps/desktop/app/actions/quote.actions.ts   [archive : suivi]
apps/desktop/app/actions/service.actions.ts   [archive : suivi]
apps/desktop/app/actions/setup.actions.ts   [archive : suivi]
apps/desktop/app/actions/share.actions.ts   [archive : suivi]
apps/desktop/app/actions/sync.actions.ts   [archive : suivi]
apps/desktop/app/actions/user.actions.ts   [archive : suivi]
apps/desktop/app/setup/hooks/useSetupWizard.ts   [archive : suivi]
apps/desktop/hooks/useAnimatedNumber.ts   [archive : non suivi]
apps/desktop/lib/backup.ts   [archive : suivi]
apps/desktop/lib/command-navigation.ts   [archive : suivi]
apps/desktop/lib/constants/company-logo.ts   [archive : non suivi]
apps/desktop/lib/constants/company.ts   [archive : non suivi]
apps/desktop/lib/db.ts   [archive : suivi]
apps/desktop/lib/db/migrateLegacy.ts   [archive : suivi]
apps/desktop/lib/db/migrations/0010_high_load_indexes.ts   [archive : suivi]
apps/desktop/lib/db/migrations/0011_smtp_from_email.ts   [archive : non suivi]
apps/desktop/lib/db/migrations/index.ts   [archive : suivi]
apps/desktop/lib/electron-print.ts   [archive : suivi]
apps/desktop/lib/env.ts   [archive : non suivi]
apps/desktop/lib/hooks/useAnimatedNumber.ts   [archive : non suivi]
apps/desktop/lib/repositories/InvoiceRepository.ts   [archive : suivi]
apps/desktop/lib/repositories/LedgerRepository.ts   [archive : suivi]
apps/desktop/lib/repositories/MetricsRepository.ts   [archive : suivi]
apps/desktop/lib/repositories/QuoteRepository.ts   [archive : suivi]
apps/desktop/lib/repositories/SettingsRepository.ts   [archive : suivi]
apps/desktop/lib/repositories/StockRepository.ts   [archive : suivi]
apps/desktop/lib/services/CreditNoteService.ts   [archive : suivi]
apps/desktop/lib/services/InvoiceService.ts   [archive : suivi]
apps/desktop/lib/services/QuoteService.ts   [archive : suivi]
apps/desktop/lib/services/SetupService.ts   [archive : suivi]
apps/desktop/lib/services/ShareService.ts   [archive : suivi]
apps/desktop/lib/services/SmtpMailer.ts   [archive : suivi]
apps/desktop/lib/store.ts   [archive : suivi]
apps/desktop/lib/store/slices/operationsCacheSlice.ts   [archive : suivi]
apps/desktop/lib/store/slices/settingsSlice.ts   [archive : suivi]
apps/desktop/lib/store/types.ts   [archive : suivi]
apps/desktop/lib/sync/CloudSyncService.ts   [archive : suivi]
apps/desktop/lib/types/api.ts   [archive : suivi]
apps/desktop/lib/utils.ts   [archive : suivi]
apps/desktop/lib/utils/auditFormatter.ts   [archive : suivi]
apps/desktop/lib/utils/counters.ts   [archive : suivi]
apps/desktop/lib/validations.ts   [archive : suivi]
apps/desktop/main/ipc.js   [archive : suivi]
apps/desktop/next.config.mjs   [archive : suivi]
apps/desktop/package.json   [archive : suivi]
apps/desktop/tsconfig.json   [archive : suivi]
package.json   [archive : suivi]
packages/database/src/types/index.ts   [archive : suivi]
packages/ui/src/components/data-table.tsx   [archive : suivi]
packages/ui/src/components/date-picker.tsx   [archive : suivi]
packages/ui/src/components/dialog.tsx   [archive : suivi]
packages/ui/src/components/empty-state.tsx   [archive : suivi]
packages/ui/src/components/kpi-card.tsx   [archive : suivi]
packages/ui/src/components/pagination-custom.tsx   [archive : suivi]
packages/ui/src/components/search-bar.tsx   [archive : suivi]
packages/ui/src/components/select.tsx   [archive : suivi]
packages/ui/src/components/sonner.tsx   [archive : suivi]
packages/ui/src/components/table.tsx   [archive : suivi]
packages/ui/src/lib/utils.ts   [archive : suivi]
packages/ui/src/styles/theme.css   [archive : suivi]
```

### V02 (série S) : 6 fichiers, dont 1 de test et 3 ADR

```text
apps/desktop/app/actions/ai-copilot.actions.ts   [archive : non suivi]
apps/desktop/components/ai/FacturierCopilotDrawer.tsx   [archive : non suivi]
apps/desktop/tests/unit/ai-copilot.test.tsx   [archive : non suivi]
docs/decisions/0083-eradication-jargon-technique-et-suggestions-dynamiques-copilot.md   [archive : non suivi]
docs/decisions/0085-gemini-2-5-flash-endpoint-and-404-resilience.md   [archive : non suivi]
docs/decisions/0086-resilience-and-error-handling-ai.md   [archive : non suivi]
```

### V03 (série S) : 80 fichiers, dont 0 de test et 0 ADR

```text
apps/desktop/app/globals.css   [archive : suivi]
apps/desktop/app/login/login-client.tsx   [archive : suivi]
apps/desktop/app/setup/components/SetupLeftPanel.tsx   [archive : suivi]
apps/desktop/app/setup/components/StepAdmin.tsx   [archive : suivi]
apps/desktop/app/setup/components/StepBank.tsx   [archive : suivi]
apps/desktop/app/setup/components/StepBilling.tsx   [archive : suivi]
apps/desktop/app/setup/components/StepCompany.tsx   [archive : suivi]
apps/desktop/app/setup/components/StepIdentity.tsx   [archive : suivi]
apps/desktop/app/setup/components/StepSecurity.tsx   [archive : suivi]
apps/desktop/app/setup/setup-client.tsx   [archive : suivi]
apps/desktop/components/cloud-sync-runner.tsx   [archive : suivi]
apps/desktop/components/dashboard/DashboardRevenueChart.tsx   [archive : suivi]
apps/desktop/components/dashboard/admin.tsx   [archive : suivi]
apps/desktop/components/dashboard/user.tsx   [archive : suivi]
apps/desktop/components/data-sync.tsx   [archive : suivi]
apps/desktop/components/document-a4.tsx   [archive : suivi]
apps/desktop/components/editor/DocumentCommercialHeader.tsx   [archive : suivi]
apps/desktop/components/editor/EditorItemsTable.tsx   [archive : suivi]
apps/desktop/components/editor/FiscalSummaryCard.tsx   [archive : suivi]
apps/desktop/components/editor/QuoteEditorHeader.tsx   [archive : suivi]
apps/desktop/components/editor/QuoteInfoCard.tsx   [archive : suivi]
apps/desktop/components/error-boundary.tsx   [archive : suivi]
apps/desktop/components/features/common/CreationSuccessModal.tsx   [archive : suivi]
apps/desktop/components/features/common/DocumentSuccessModal.tsx   [archive : non suivi]
apps/desktop/components/features/common/EditableSelect.tsx   [archive : suivi]
apps/desktop/components/features/common/PageHeader.tsx   [archive : suivi]
apps/desktop/components/features/common/SortSelect.tsx   [archive : suivi]
apps/desktop/components/features/credit-notes/CreateCreditNoteModal.tsx   [archive : suivi]
apps/desktop/components/features/credit-notes/CreditNoteDetailsDialog.tsx   [archive : suivi]
apps/desktop/components/features/credit-notes/CreditNoteViews.tsx   [archive : suivi]
apps/desktop/components/features/document-a4/A4FiscalSummary.tsx   [archive : suivi]
apps/desktop/components/features/document-a4/A4Footer.tsx   [archive : suivi]
apps/desktop/components/features/document-a4/A4Header.tsx   [archive : suivi]
apps/desktop/components/features/export/DataExportModal.tsx   [archive : suivi]
apps/desktop/components/features/invoices/InvoiceFilters.tsx   [archive : suivi]
apps/desktop/components/features/quotes/QuoteFilters.tsx   [archive : suivi]
apps/desktop/components/features/settings/BankSettingsTab.tsx   [archive : suivi]
apps/desktop/components/features/settings/BillingSettingsTab.tsx   [archive : suivi]
apps/desktop/components/features/settings/CompanySettingsTab.tsx   [archive : suivi]
apps/desktop/components/features/settings/SecuritySettingsTab.tsx   [archive : suivi]
apps/desktop/components/features/settings/UpdateManager.tsx   [archive : suivi]
apps/desktop/components/features/share/ShareDocumentModal.tsx   [archive : suivi]
apps/desktop/components/fullscreen-document-viewer.tsx   [archive : suivi]
apps/desktop/components/layout/command-menu.tsx   [archive : suivi]
apps/desktop/components/layout/navigation.tsx   [archive : suivi]
apps/desktop/components/layout/topbar.tsx   [archive : suivi]
apps/desktop/components/pages/audit-logs.tsx   [archive : suivi]
apps/desktop/components/pages/clients.tsx   [archive : suivi]
apps/desktop/components/pages/clients/ClientDetailsDialog.tsx   [archive : suivi]
apps/desktop/components/pages/clients/ClientFormDialog.tsx   [archive : suivi]
apps/desktop/components/pages/clients/ClientViews.tsx   [archive : suivi]
apps/desktop/components/pages/credit-notes.tsx   [archive : suivi]
apps/desktop/components/pages/invoice-editor.tsx   [archive : suivi]
apps/desktop/components/pages/invoices.tsx   [archive : suivi]
apps/desktop/components/pages/invoices/InvoiceDetailsDialog.tsx   [archive : suivi]
apps/desktop/components/pages/invoices/InvoiceFilterBar.tsx   [archive : suivi]
apps/desktop/components/pages/invoices/InvoiceViews.tsx   [archive : suivi]
apps/desktop/components/pages/invoices/PaymentDialog.tsx   [archive : suivi]
apps/desktop/components/pages/ledger.tsx   [archive : suivi]
apps/desktop/components/pages/ledger/LedgerEntryDetailsDialog.tsx   [archive : suivi]
apps/desktop/components/pages/ledger/LedgerEntryDialog.tsx   [archive : suivi]
apps/desktop/components/pages/ledger/LedgerKPIs.tsx   [archive : suivi]
apps/desktop/components/pages/notifications.tsx   [archive : non suivi]
apps/desktop/components/pages/protected-app-shell.tsx   [archive : suivi]
apps/desktop/components/pages/quote-editor.tsx   [archive : suivi]
apps/desktop/components/pages/quotes.tsx   [archive : suivi]
apps/desktop/components/pages/quotes/QuoteDetailsDialog.tsx   [archive : suivi]
apps/desktop/components/pages/quotes/QuoteViews.tsx   [archive : suivi]
apps/desktop/components/pages/services.tsx   [archive : suivi]
apps/desktop/components/pages/services/ServiceDetailsDialog.tsx   [archive : suivi]
apps/desktop/components/pages/services/ServiceFormDialog.tsx   [archive : suivi]
apps/desktop/components/pages/services/ServiceViews.tsx   [archive : suivi]
apps/desktop/components/pages/settings.tsx   [archive : suivi]
apps/desktop/components/pages/stock.tsx   [archive : suivi]
apps/desktop/components/pages/stock/StockHistoryDialog.tsx   [archive : suivi]
apps/desktop/components/pages/stock/StockMovementDialog.tsx   [archive : suivi]
apps/desktop/components/pages/user-editor.tsx   [archive : suivi]
apps/desktop/components/pages/users.tsx   [archive : suivi]
apps/desktop/components/pages/users/UserTableRow.tsx   [archive : suivi]
apps/desktop/components/providers.tsx   [archive : suivi]
```

### V04 (série S) : 21 fichiers, dont 21 de test et 0 ADR

```text
apps/desktop/tests/integration/quote-editor-mount.test.tsx   [archive : suivi]
apps/desktop/tests/unit/animated-number-and-dashboard-motion.test.ts   [archive : non suivi]
apps/desktop/tests/unit/audit-remediation-lots-1-4.test.ts   [archive : suivi]
apps/desktop/tests/unit/cloud-sync.test.ts   [archive : non suivi]
apps/desktop/tests/unit/components/page-headers-audit-export-service-picker.test.tsx   [archive : suivi]
apps/desktop/tests/unit/components/pages/clients.test.tsx   [archive : suivi]
apps/desktop/tests/unit/components/pages/document-filters-and-sort.test.tsx   [archive : non suivi]
apps/desktop/tests/unit/components/pages/invoices.test.tsx   [archive : suivi]
apps/desktop/tests/unit/components/pages/select-mutual-exclusion.test.tsx   [archive : non suivi]
apps/desktop/tests/unit/components/pages/services.test.tsx   [archive : suivi]
apps/desktop/tests/unit/components/toast-stock-empty-state.test.tsx   [archive : non suivi]
apps/desktop/tests/unit/dashboard-executive-360.test.ts   [archive : suivi]
apps/desktop/tests/unit/date-unification.test.ts   [archive : non suivi]
apps/desktop/tests/unit/desktop-phase1-correctif.test.ts   [archive : suivi]
apps/desktop/tests/unit/document-a4-single-page-and-logo.test.tsx   [archive : non suivi]
apps/desktop/tests/unit/draft-and-item-service-link.test.ts   [archive : non suivi]
apps/desktop/tests/unit/edit-prefill-ui.test.tsx   [archive : non suivi]
apps/desktop/tests/unit/generic-placeholders.test.ts   [archive : non suivi]
apps/desktop/tests/unit/onboarding-settings-parity.test.tsx   [archive : non suivi]
apps/desktop/tests/unit/settings-layout-and-company-tab.test.tsx   [archive : suivi]
apps/desktop/tests/unit/share-document.test.ts   [archive : suivi]
```

### V05 (série S) : 14 fichiers, dont 0 de test et 14 ADR

```text
docs/decisions/0070-unification-architecture-tableaux-desktop.md   [archive : non suivi]
docs/decisions/0071-deduplication-donnees-sqlite-et-pagination-tableaux.md   [archive : non suivi]
docs/decisions/0072-a4-single-page-logo-base64-smtp-separation.md   [archive : non suivi]
docs/decisions/0073-viewport-locked-table-architecture-and-whitespace-elimination.md   [archive : non suivi]
docs/decisions/0074-stabilisation-typographique-fintech.md   [archive : non suivi]
docs/decisions/0075-architecture-unified-table-card-et-dedoublonnage-donnees.md   [archive : non suivi]
docs/decisions/0076-parite-onboarding-et-parametres-fintech-gabon.md   [archive : non suivi]
docs/decisions/0077-unicite-services-anti-nan-et-toast-design-system.md   [archive : non suivi]
docs/decisions/0078-recentrage-modale-succes-design-toast-sonner-courbe-trimestre.md   [archive : non suivi]
docs/decisions/0079-dynamique-temporelle-modes-de-paiement-dashboard.md   [archive : non suivi]
docs/decisions/0080-fluidification-transitions-graphiques-dashboard.md   [archive : non suivi]
docs/decisions/0081-unification-gestion-dates-jj-mm-aaaa-et-tri-sqlite.md   [archive : non suivi]
docs/decisions/0082-devsecops-12factor-env-et-retrait-secrets-ui.md   [archive : non suivi]
docs/decisions/0084-epuration-lexicale-administrative-et-sobriete-metier.md   [archive : non suivi]
```

### V06 (série S) : 4 fichiers, dont 0 de test et 0 ADR

```text
apps/desktop/scripts/clean-db-anomalies.js   [archive : non suivi]
apps/desktop/scripts/deduplicate-database.js   [archive : non suivi]
apps/desktop/scripts/seed-history-4years.ts   [archive : non suivi]
scripts/generate-logo-constant.js   [archive : non suivi]
```

### V07 (série C) : 5 fichiers, dont 0 de test et 0 ADR

```text
apps/desktop/lib/db/migrations/0012_sync_conflicts.ts
apps/desktop/lib/db/migrations/0013_settings_tenant_id.ts
apps/desktop/lib/db/migrations/0014_normalize_document_statuses.ts
apps/desktop/lib/db/migrations/index.ts   [mixte : part 17/11 en S]
packages/database/src/types/index.ts   [mixte : part 17/11 en S]
```

### V08 (série C) : 16 fichiers, dont 5 de test et 1 ADR

```text
apps/desktop/instrumentation-node.ts
apps/desktop/instrumentation.ts
apps/desktop/lib/backup.ts   [mixte : part 17/11 en S]
apps/desktop/scripts/diagnose-invoices-without-lines.ts
apps/desktop/tests/helpers/fake-supabase.ts
apps/desktop/tests/unit/integrity/backup-wal-restore.test.ts
apps/desktop/tests/unit/integrity/instrumentation-runtime.test.ts
apps/desktop/tests/unit/integrity/invoice-read-no-side-effects.test.ts
docs/audits/integrity/06-corrections.md
docs/audits/integrity/06-preflight.md
docs/audits/integrity/experiments/harness.ts
docs/audits/integrity/experiments/p0-1-sync.exp.ts
docs/audits/integrity/experiments/p0-2-read.exp.ts
docs/audits/integrity/experiments/p0-3-backup.mjs
docs/audits/integrity/experiments/vitest.preflight-06.config.ts
docs/decisions/0089-integrite-synchronisation-et-sauvegardes.md
```

### V09 (série C) : 13 fichiers, dont 5 de test et 0 ADR

```text
apps/desktop/app/login/page.tsx
apps/desktop/app/setup/page.tsx
apps/desktop/main.js
apps/desktop/main/backup.js
apps/desktop/main/server.js
apps/desktop/main/window.js
apps/desktop/next.config.mjs   [mixte : part 17/11 en S]
apps/desktop/package.json   [mixte : part 17/11 en S]
apps/desktop/tests/unit/main-server-own-health.test.ts
apps/desktop/tests/unit/main-single-instance-splash.test.ts
apps/desktop/tests/unit/packaging-main-process-files.test.ts
apps/desktop/tests/unit/packaging-standalone-tracing.test.ts
apps/desktop/tests/unit/pages-no-db-at-prerender.test.ts
```

### V10 (série C) : 16 fichiers, dont 6 de test et 1 ADR

```text
apps/desktop/app/actions/cloud-preference.actions.ts
apps/desktop/app/actions/setup.actions.ts   [mixte : part 17/11 en S]
apps/desktop/app/actions/sync.actions.ts   [mixte : part 17/11 en S]
apps/desktop/components/cloud-sync-runner.tsx   [mixte : part 17/11 en S]
apps/desktop/components/features/settings/CloudSyncSettingsCard.tsx
apps/desktop/components/pages/settings.tsx   [mixte : part 17/11 en S]
apps/desktop/lib/auth/supabaseSession.ts
apps/desktop/lib/cloud/cloudSyncPreference.ts
apps/desktop/lib/sync/CloudSyncService.ts   [mixte : part 17/11 en S]
apps/desktop/tests/unit/cloud-sync-preference.test.ts
apps/desktop/tests/unit/cloud-sync.test.ts   [mixte : part 17/11 en S]
apps/desktop/tests/unit/integrity/sync-non-destructive.test.ts
apps/desktop/tests/unit/integrity/sync-quarantine-timeouts.test.ts
apps/desktop/tests/unit/integrity/sync-two-installations.test.ts
apps/desktop/tests/unit/supabase-session-logout.test.ts
docs/decisions/0092-synchronisation-cloud-activable-par-poste-instance-unique-et-splash.md
```

### V11 (série C) : 14 fichiers, dont 1 de test et 1 ADR

```text
apps/desktop/app/actions/auth.actions.ts   [mixte : part 17/11 en S]
apps/desktop/app/login/login-client.tsx   [mixte : part 17/11 en S]
apps/desktop/components/auth/force-password-change-dialog.tsx
apps/desktop/components/auth/session-idle-guard.tsx
apps/desktop/components/layout/navigation.tsx   [mixte : part 17/11 en S]
apps/desktop/components/layout/topbar.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/protected-app-shell.tsx   [mixte : part 17/11 en S]
apps/desktop/lib/api/auth.ts
apps/desktop/lib/api/session-activity.ts
apps/desktop/lib/db.ts   [mixte : part 17/11 en S]
apps/desktop/lib/permissions.ts
apps/desktop/lib/utils/action-error.ts
apps/desktop/tests/unit/components/session-idle-guard.test.tsx
docs/decisions/0088-navigation-login-logout-latency.md
```

### V12 (série C) : 72 fichiers, dont 17 de test et 7 ADR

```text
apps/desktop/app/actions/client.actions.ts   [mixte : part 17/11 en S]
apps/desktop/app/actions/credit-note.actions.ts   [mixte : part 17/11 en S]
apps/desktop/app/actions/invoice.actions.ts   [mixte : part 17/11 en S]
apps/desktop/app/actions/ledger.actions.ts   [mixte : part 17/11 en S]
apps/desktop/app/actions/payment.actions.ts   [mixte : part 17/11 en S]
apps/desktop/app/actions/quote.actions.ts   [mixte : part 17/11 en S]
apps/desktop/app/actions/service.actions.ts   [mixte : part 17/11 en S]
apps/desktop/app/actions/stock.actions.ts
apps/desktop/components/editor/EditorItemsTable.tsx   [mixte : part 17/11 en S]
apps/desktop/components/features/credit-notes/CreateCreditNoteModal.tsx   [mixte : part 17/11 en S]
apps/desktop/components/features/credit-notes/CreditNoteViews.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/clients.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/clients/ClientViews.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/credit-notes.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/invoice-editor.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/invoices.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/invoices/InvoiceCancelDialog.tsx
apps/desktop/components/pages/invoices/InvoiceDetailsDialog.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/invoices/InvoiceViews.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/ledger.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/ledger/LedgerEntryDetailsDialog.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/notifications.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/quote-editor.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/quotes.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/quotes/QuoteViews.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/services.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/services/ServiceViews.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/stock.tsx   [mixte : part 17/11 en S]
apps/desktop/components/pages/stock/StockHistoryDialog.tsx   [mixte : part 17/11 en S]
apps/desktop/hooks/use-reveal-created.ts
apps/desktop/lib/api/numbering.ts
apps/desktop/lib/constants.ts
apps/desktop/lib/repositories/InvoiceRepository.ts   [mixte : part 17/11 en S]
apps/desktop/lib/repositories/LedgerRepository.ts   [mixte : part 17/11 en S]
apps/desktop/lib/repositories/MetricsRepository.ts   [mixte : part 17/11 en S]
apps/desktop/lib/repositories/QuoteRepository.ts   [mixte : part 17/11 en S]
apps/desktop/lib/repositories/StockRepository.ts   [mixte : part 17/11 en S]
apps/desktop/lib/services/CreditNoteService.ts   [mixte : part 17/11 en S]
apps/desktop/lib/services/InvoiceService.ts   [mixte : part 17/11 en S]
apps/desktop/lib/services/QuoteService.ts   [mixte : part 17/11 en S]
apps/desktop/lib/store.ts   [mixte : part 17/11 en S]
apps/desktop/lib/store/insertByName.ts
apps/desktop/lib/store/slices/clientsSlice.ts
apps/desktop/lib/store/slices/invoicesSlice.ts
apps/desktop/lib/store/slices/settingsSlice.ts   [mixte : part 17/11 en S]
apps/desktop/lib/utils/counters.ts   [mixte : part 17/11 en S]
apps/desktop/lib/utils/quote-validity.ts
apps/desktop/lib/validations.ts   [mixte : part 17/11 en S]
apps/desktop/tests/unit/CreditNoteService.test.ts
apps/desktop/tests/unit/components/invoice-cancel-payment.test.tsx
apps/desktop/tests/unit/components/stock-history-isolation.test.tsx
apps/desktop/tests/unit/components/toast-stock-empty-state.test.tsx   [mixte : part 17/11 en S]
apps/desktop/tests/unit/continuous-audit-ui-rbac-security.test.ts
apps/desktop/tests/unit/m08-007-008-016.test.ts
apps/desktop/tests/unit/m08-018-settings-tenant.test.ts
apps/desktop/tests/unit/m08-024-creation-visible.test.ts
apps/desktop/tests/unit/m08-correctifs-stock-annulation.test.ts
apps/desktop/tests/unit/m09-lot1-securite-tresorerie.test.ts
apps/desktop/tests/unit/m09-lot2-cycle-commercial.test.ts
apps/desktop/tests/unit/m09-lot3-numerotation.test.ts
apps/desktop/tests/unit/m09-lot4-corrections-droits.test.ts
apps/desktop/tests/unit/m09-lot5-visibilite-equipe.test.ts
apps/desktop/tests/unit/module3-correctif.test.ts
apps/desktop/tests/unit/module3-curative.test.ts
apps/desktop/tests/unit/module3-preventif.test.ts
docs/decisions/0090-stock-trace-et-annulation-de-facture-par-statut.md
docs/decisions/0091-migration-settings-tenant-id-et-base-de-demonstration.md
docs/decisions/0093-delai-inactivite-session-et-remboursement-avoir-plafonne.md
docs/decisions/0094-table-unique-des-droits-annulation-de-paiement-et-encaissement.md
docs/decisions/0095-numerotation-des-factures-a-l-emission-et-garde-chronologique.md
docs/decisions/0096-cycle-commercial-validite-des-devis-conversion-et-statuts.md
docs/decisions/0097-visibilite-equipe-brouillons-serveur-et-donnees-du-poste.md
```

### V13 (série C) : 5 fichiers, dont 1 de test et 0 ADR

```text
apps/desktop/scripts/demo-seed/README.md
apps/desktop/scripts/demo-seed/assets/logo-global-maintenance.png
apps/desktop/scripts/demo-seed/global-maintenance.seed.ts
apps/desktop/scripts/demo-seed/setup.ts
apps/desktop/scripts/demo-seed/vitest.demo-seed.config.ts
```

### V14 (série C) : 34 fichiers, dont 28 de test et 0 ADR

```text
apps/desktop/tests/audit-08/harness/fixtures.ts
apps/desktop/tests/audit-08/harness/setup.ts
apps/desktop/tests/audit-08/lot-0/00-harness-smoke.audit.test.ts
apps/desktop/tests/audit-08/lot-0/01-app-launch-smoke.audit.spec.ts
apps/desktop/tests/audit-08/lot-1a/10-clients.audit.test.ts
apps/desktop/tests/audit-08/lot-1a/20-services.audit.test.ts
apps/desktop/tests/audit-08/lot-1a/30-options.audit.test.ts
apps/desktop/tests/audit-08/lot-1a/40-stock.audit.test.ts
apps/desktop/tests/audit-08/lot-1a/50-perf-observations.audit.test.ts
apps/desktop/tests/audit-08/lot-1a/60-ui-referentiels.audit.spec.ts
apps/desktop/tests/audit-08/lot-1b/10-devis.audit.test.ts
apps/desktop/tests/audit-08/lot-1b/20-factures.audit.test.ts
apps/desktop/tests/audit-08/lot-1b/30-paiements-avoirs.audit.test.ts
apps/desktop/tests/audit-08/lot-1b/50-perf-observations.audit.test.ts
apps/desktop/tests/audit-08/lot-1b/60-ui-cycle.audit.spec.ts
apps/desktop/tests/audit-08/lot-1b/_helpers.ts
apps/desktop/tests/audit-08/playwright.audit-08.config.ts
apps/desktop/tests/audit-08/tools/launch-app.mjs
apps/desktop/tests/audit-08/tools/net-guard.cjs
apps/desktop/tests/audit-08/tools/seed-app-db-1b.seed.ts
apps/desktop/tests/audit-08/tools/seed-app-db.seed.ts
apps/desktop/tests/audit-08/vitest.audit-08.config.ts
apps/desktop/tests/performance/audit-05/backend.audit.perf.ts
apps/desktop/tests/performance/audit-05/fiscal.audit.perf.ts
apps/desktop/tests/performance/audit-05/seed.ts
apps/desktop/tests/performance/audit-05/stats.ts
apps/desktop/tests/performance/audit-05/vitest.audit-05-existing.config.ts
apps/desktop/tests/performance/audit-05/vitest.audit-05.config.ts
docs/audits/performance/05-benchmarks.md
docs/audits/performance/05-optimization-roadmap.md
docs/audits/performance/05-performance-audit.md
docs/audits/performance/scripts/analyze-electron-log.mjs
docs/audits/performance/scripts/import-cycles.mjs
docs/audits/performance/scripts/rls_explain.sql
```

### V15 (série C) : 2 fichiers, dont 2 de test et 0 ADR

```text
apps/desktop/tests/unit/security/tenant-isolation-hardening.test.ts
supabase/tests/database/tenant_isolation_rls.test.sql
```

### V16 (série C) : 31 fichiers, dont 0 de test et 0 ADR

```text
CURRENT_STATE.md
LAST_SESSION.md
PROJECT_BRIEF.md
docs/audit-360/00-EXECUTIVE-SUMMARY.md
docs/audit-360/01-PROJECT-OVERVIEW.md
docs/audit-360/02-FUNCTIONAL-ANALYSIS.md
docs/audit-360/03-TECHNICAL-ARCHITECTURE.md
docs/audit-360/04-CODEBASE-STRUCTURE.md
docs/audit-360/05-TECHNOLOGY-INVENTORY.md
docs/audit-360/06-FRONTEND-AUDIT.md
docs/audit-360/07-BACKEND-API-AUDIT.md
docs/audit-360/08-DATABASE-AUDIT.md
docs/audit-360/09-AUTHENTICATION-ACCESS-AUDIT.md
docs/audit-360/10-SECURITY-AUDIT.md
docs/audit-360/11-TESTING-QUALITY-AUDIT.md
docs/audit-360/12-DEVOPS-INFRASTRUCTURE-AUDIT.md
docs/audit-360/13-INTEGRATIONS-SYNC-AUDIT.md
docs/audit-360/14-PERFORMANCE-SCALABILITY.md
docs/audit-360/15-OPERATIONS-MAINTENANCE.md
docs/audit-360/16-GIT-PROJECT-HISTORY.md
docs/audit-360/17-TECHNICAL-DEBT-RISKS.md
docs/audit-360/18-IMPLEMENTATION-STATUS.md
docs/audit-360/19-RECOMMENDED-ROADMAP.md
docs/audit-360/20-DEVELOPER-HANDBOOK.md
docs/audit-360/21-EVIDENCE-REGISTER.md
docs/audit-360/22-AUDIT-COVERAGE.md
docs/audit-360/AUDIT-SESSION-HANDOFF.md
docs/audits/mission-08/00-inventory.md
docs/audits/mission-08/02-workflow-audit.md
docs/audits/mission-09-analyse-360/01-analyse-360-desktop.md
docs/audits/mission-09-analyse-360/02-catalogue-modules-et-user-stories.md
```

### V17 (série C) : 1 fichiers, dont 0 de test et 0 ADR

```text
apps/desktop/AGENTS.md
```

### Hors groupes : fichiers volontairement non intégrés

Aucun fichier de l'inventaire n'est écarté d'office. Les seuls fichiers qui peuvent rester hors du dépôt sont ceux des groupes soumis à décision (V06, V13, V14, V15, V16, V17), selon les réponses de l'utilisateur. Les 155 fichiers sensibles restent ignorés par `.gitignore`.
