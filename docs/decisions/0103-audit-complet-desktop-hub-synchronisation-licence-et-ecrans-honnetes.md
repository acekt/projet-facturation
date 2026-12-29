# ADR-0103: Audit complet desktop + Hub du 24/12 — synchronisation réparée, suspension visible, écrans honnêtes

## Status

Accepted

## Scope

- Area: Desktop, Web Hub, Supabase. Concerne les documents PDF, les taux de taxe, les avoirs, la synchronisation Cloud (paramètres, livre des comptes, création du compte Cloud, état affiché), la licence et les annonces du Hub, les mises à jour, et plusieurs écrans du Hub (Centre de contrôle, Paramètres, MFA, connexion, entreprises).
- Library or platform: Next.js 16.4.3, React 19 (`useActionState`), Supabase Auth (MFA TOTP), PostgreSQL / Supabase, better-sqlite3, electron-builder 25
- Installed version: Next.js 16.4.3 (desktop et Hub), @supabase/supabase-js (version du dépôt), electron-builder ^25.1.8
- Related files:
  - Desktop, PDF et saisie : `components/pdf-document.tsx`, `components/printable-document.tsx`, `lib/constants/company.ts` (`deriveCompanyCity`), `lib/validations.ts`
  - Desktop, avoirs : `lib/services/CreditNoteService.ts` (`absorbRoundingGap`), `packages/ui/src/components/status-badge.tsx` (`creditedAmount`), `components/pages/invoices/InvoiceViews.tsx`
  - Desktop, synchronisation : `lib/sync/CloudSyncService.ts`, `lib/sync/localSchema.ts`, `lib/db/migrations/0015_ledger_entries_sync.ts` (nouveau), `lib/db/migrations/index.ts`, `lib/api/tenant.ts`, `app/actions/sync.actions.ts`, `app/login/login-client.tsx`, `components/cloud-sync-runner.tsx`, `components/features/settings/CloudSyncSettingsCard.tsx`, `components/features/settings/SyncIssuesCard.tsx`
  - Desktop, licence et annonces : `app/actions/hub.actions.ts`, `components/layout/license-banner.tsx` (nouveau), `components/layout/announcement-banner.tsx`, `components/pages/protected-app-shell.tsx`
  - Desktop, divers : `next.config.mjs` (CSP `worker-src`), `components/features/settings/UpdateManager.tsx`, `electron-builder.yml`, `components/pages/quotes/QuoteDetailsDialog.tsx`, `app/actions/client.actions.ts`, `packages/ui/src/components/data-table.tsx`, libellés accessibles (clients, services, utilisateurs, livre, paiement)
  - Supabase : `supabase/migrations/20261224120000_audit_ledger_sync_profile_trigger_country.sql` (nouveau)
  - Hub : `src/app/admin/page.tsx`, `src/lib/kpi/queries.ts`, `src/components/admin/header.tsx`, `packages/ui/src/components/kpi-card.tsx`, `src/app/admin/settings/page.tsx`, `src/app/mfa/enroll/page.tsx`, `src/app/login/actions.ts`, `src/app/login/login-form.tsx`, `next.config.ts`, `src/components/admin/tenant-360-view.tsx`, `src/lib/kpi/tenant360.ts`, `src/components/admin/tenants-table.tsx`, `src/app/admin/tenants/page.tsx`, `src/app/admin/tenants/actions.ts`
  - Tests : `apps/desktop/tests/unit/audit-complet-2026-12-24.test.ts` (nouveau), `apps/web-hub/tests/hub-pages-render.test.ts`

## Documentation Source

- Context7 source : `/supabase/supabase` (auth-mfa : `mfa.listFactors`, `mfa.unenroll`).
- Official fallback source : documentation electron-builder (le fichier `electron-builder.yml` prime sur la clé `build` de `package.json` : **inexact, corrigé par l'ADR-0107**) ; React 19 `useActionState` (connaissances du modèle, non revérifié via Context7).
- Date checked: 2026-12-24

## Context

L'audit fonctionnel du 24/12 a fait tourner le desktop et le Hub contre une pile Supabase locale (Docker : Postgres, GoTrue avec MFA, PostgREST), chargée avec le schéma de production et les migrations F3. Constats :

- **Desktop, documents** : le séparateur de milliers s'imprimait « / » dans le PDF (D1, U+202F absent des polices). La ligne de date prenait la rue au lieu de la ville (D2). Un faux code « DGI-VAL-… » laissait croire à une certification fiscale (D3). Le PDF affichait un cadre « LOGO » au lieu du logo par défaut des Paramètres (D4).
- **Desktop, saisie** : une TVA de 250 % était acceptée (D5). Un avoir « solde restant » pouvait laisser 1 FCFA dû, et le badge comptait l'avoir comme un paiement (D6).
- **Synchronisation** :
  - D7 : les colonnes SMTP partaient vers `tenant_settings`, qui ne les a pas, et la ligne était refusée à chaque cycle.
  - D8 : au rattachement Cloud, `settings`, `ledger_entries` et `stock_movements` gardaient l'organisation locale. Les paramètres n'étaient jamais synchronisés, et les écritures et mouvements devenaient invisibles.
  - D9 : activer la synchronisation après le setup ne créait jamais le compte Cloud, et l'écran affichait « Activée / Aucun problème ».
  - D10 : le livre des comptes n'avait pas de table Cloud.
- **Licence** : une suspension par le Hub était bloquée côté serveur mais invisible (D13). Les annonces n'étaient pas lues pendant une suspension, et le bandeau n'apparaissait qu'au rechargement (D14).
- **Divers desktop** :
  - D11 : hors d'Electron, l'écran des mises à jour affichait « à jour », et la publication était commentée dans `electron-builder.yml`.
  - D12 : la fiche d'un devis brouillon proposait « Convertir en facture ».
  - D15 : un client ayant des factures soldées était supprimable. Après vérification, c'est une règle voulue et testée (`module1-correctif`, `module1-preventif`) : suppression logique, factures intactes. Elle est conservée.
  - Autres : colonne Actions hors de l'écran à 1280 px, boutons sans libellé, annonce « Bienvenue » répétée.
- **Hub** :
  - H1 : graphiques et variations du Centre de contrôle inventés, faux badge « Hub Synchro Actif », titres des KPI tronqués.
  - H2 : page Paramètres statique, avec les URL de production par défaut.
  - H3 : inscription MFA bloquée pour la journée (500 puis 422).
  - H4 : CSP limitée à `*.supabase.co`.
  - H5 : « Plan : Starter » et « ( XAF/an) » sans plan, et formulaire de création sans vrai plan.
  - H6 : pays par défaut Cameroun.
  - H7 : trigger `on_auth_user_created` absent du dépôt.
  - H8 : aucune confirmation, et liste figée après une suspension.
  - H9 : e-mail effacé après un échec de connexion, et adresse « / » sur l'écran MFA.

## Decision

- **Documents** :
  - `formatCurrencyPDF` remplace U+00A0 et U+202F.
  - `deriveCompanyCity` cherche une ville connue, sinon prend le dernier segment de l'adresse, sinon Libreville.
  - L'empreinte devient « Empreinte interne (non fiscale) : … », et la fonction morte de `printable-document.tsx` est supprimée.
  - Le PDF utilise `DEFAULT_COMPANY_LOGO_DATA_URI` à défaut de logo importé, comme l'impression A4.
  - La CSP du desktop ajoute `worker-src 'self' blob:`. pdfkit (via fflate) décompresse les images PNG dans un worker `blob:`. Sans cette directive, `script-src` s'appliquait, le worker était bloqué et la génération du PDF restait figée sur « Génération du PDF... », sans erreur. Cela touchait déjà tout logo importé, et le logo par défaut l'aurait étendu à tous les documents. Seuls les workers créés par la page elle-même sont admis.
- **Taux** : `settingsSchema` et le schéma d'API bornent TVA, TPS et CSS à 100 %.
- **Avoirs** :
  - `absorbRoundingGap` absorbe exactement 1 FCFA d'écart avec le reste à couvrir, dans la TVA, sinon la TPS, sinon la CSS, sans jamais dépasser le reste. Les totaux imposés par une annulation ne sont pas concernés.
  - Le badge « Partiel » distingue « Payé » et « Avoir ».
- **Synchronisation** :
  - Les colonnes SMTP (hors secret, déjà exclu) deviennent locales au poste.
  - `TENANT_TABLES` inclut `settings`, `ledger_entries` et `stock_movements`.
  - Une réparation ré-étiquette les lignes de ces trois tables dont l'organisation n'est portée par aucun utilisateur du poste. Cela corrige les postes rattachés avant ce correctif.
  - `ledger_entries` rejoint `SYNC_TABLES`, avec une table Cloud créée par la migration du 24/12 (RLS par organisation, index, horodatage serveur). `updatedAt` et le justificatif restent locaux.
  - Migration locale 0015 : `ensureSyncSchema` n'était appelée que par la migration 0003, antérieure à la création de `ledger_entries` (0005). La table n'avait donc ni `updated_at`, ni `synced_at`, ni triggers, et la synchronisation échouait (« no such column: updated_at »). La migration 0015 rejoue `ensureSyncSchema`, qui est idempotente.
  - Les mouvements de stock restent locaux, parce que le stock (`services.stock_quantity`) est propre au poste par conception : synchroniser l'historique seul le rendrait incohérent. Un stock partagé est une évolution à décider à part.
- **Compte Cloud (D9)** : quand la connexion Cloud est refusée pour un administrateur, `ensureCloudAccountAction` est appelée. Elle vérifie le mot de passe local, refuse si le poste a déjà été synchronisé (un nouvel administrateur doit être invité, jamais créer une seconde organisation), puis appelle `provisionCloudAccount`. Tout autre refus produit un avertissement visible.
- **État affiché** :
  - `recordSyncOutcome` conserve la dernière erreur dans `sync_meta`.
  - La carte « Synchronisation Cloud » affiche la session Cloud, la dernière synchronisation et la dernière erreur.
  - Le lanceur émet `facturier:hub-refresh` après chaque cycle, réussi ou non.
- **Licence et annonces** :
  - `LicenseBanner` (suspension, expiration, échéance proche) est relu à chaque cycle.
  - `resolveContext` lit le canal Hub avant de refuser une organisation suspendue ou expirée.
  - Le bandeau d'annonce écoute `facturier:hub-refresh`.
- **Divers desktop** :
  - L'écran des mises à jour affiche « Vérification impossible ici » hors application installée.
  - `electron-builder.yml` publie sur GitHub, comme `package.json`.
  - La fiche devis applique les règles de conversion de la liste.
  - La suppression d'un client porte maintenant le filtre d'organisation (la règle « pas d'impayé » est inchangée).
  - La colonne Actions est figée à droite (`ActionsCell`, `stickyEnd`).
  - Libellés accessibles ajoutés, et le titre de la fenêtre suit la section.
- **Supabase** : migration idempotente `20261224120000` avec la table `ledger_entries`, le trigger `on_auth_user_created` et le pays par défaut Gabon. Elle n'utilise que des fonctions présentes en production. Elle reste distincte du script consolidé `deploy_all_migrations.sql`, figé au 22/10.
- **Hub** :
  - `getHubOverview` fournit `trend` (7 jours : `kpi_tenant_daily` et `sync_runs`) et `tenantsCreatedThisMonth`. Plus aucun coefficient, valeur par défaut ni variation inventée, et le faux badge est retiré.
  - Les titres des KPI passent sur deux lignes, et la grille compte 3 colonnes jusqu'à 2xl.
  - La page Paramètres n'affiche que la configuration lue, sans URL de production par défaut.
  - L'inscription MFA est protégée contre la double exécution, supprime les facteurs non vérifiés, renvoie vers la vérification si un facteur vérifié existe, et nomme chaque facteur à l'horodatage.
  - La connexion passe par `useActionState`, sans rechargement en cas d'échec, et redirige directement vers `/mfa/verify` ou `/mfa/enroll`.
  - La CSP ajoute l'origine `NEXT_PUBLIC_SUPABASE_URL` et son WebSocket.
  - « Aucun plan » remplace « Starter », et le formulaire de création liste les plans actifs.
  - Le pays par défaut est Gabon.
  - Le statut est mis à jour aussitôt dans la liste, avec une confirmation.

## Alternatives Considered

- Synchroniser aussi `stock_movements` : écarté. Sans synchroniser `services.stock_quantity`, exclue par conception, l'historique reçu contredirait le stock affiché.
- Mettre les colonnes SMTP dans `tenant_settings` : écarté. La configuration d'envoi est propre au poste, et le mot de passe ne quitte jamais le poste (R1).
- Tolérer 1 FCFA d'écart dans le calcul du statut de facture : écarté. L'avoir doit couvrir exactement la facture, pour que les documents restent justes.
- Créer le compte Cloud au moment où l'on active la bascule : écarté. Le mot de passe n'est pas disponible à ce moment-là, contrairement à la connexion.

## Risks

- La réparation des organisations orphelines suppose qu'un poste n'héberge qu'une organisation, ce qui est la règle `tenant_strict`. Une ligne portant l'organisation d'un utilisateur du poste n'est jamais déplacée.
- Premier cycle après mise à jour : tout l'historique du livre des comptes est envoyé, ce qui peut être volumineux. La migration Supabase doit être appliquée **avant** le déploiement du desktop. Sans elle, le livre est refusé et visible dans « Problèmes de synchronisation », sans perte locale.
- `electron-builder.yml` publie sur GitHub : il faut un dépôt de releases accessible à l'application installée. Pour un dépôt privé, prévoir un jeton ou un autre fournisseur.
- Les écarts d'arrondi supérieurs à 1 FCFA, impossibles avec les taux actuels, ne sont pas absorbés et restent visibles.
- La migration n'a pas été appliquée à la base Cloud réelle : son application revient à l'utilisateur.

## Verification

- `apps/desktop/tests/unit/audit-complet-2026-12-24.test.ts` : PDF, ville, empreinte, taux, écart d'arrondi, ré-étiquetage (premier rattachement et réparation), état de synchronisation, bandeau de licence, garde de création du compte Cloud, migration 0015 (base neuve et base en version 14). Résultat : 15 tests réussis.
- Vérification dans l'application (Supabase local Docker, desktop `next dev` sur une copie de base, Hub sur :4000) :
  - paramètres ré-étiquetés et ligne `tenant_settings` créée ;
  - migration v15 appliquée au démarrage, puis les deux écritures du livre envoyées dans `ledger_entries` Cloud ;
  - carte Système avec session, dernière synchronisation et dernière erreur ;
  - PDF généré en 4 s, avec « 29 795 FCFA », le logo par défaut et l'empreinte non fiscale ;
  - bandeau rouge et dernière erreur après suspension SQL, puis retirés après réactivation ;
  - déconnexion puis reconnexion.
- Hub : `npx vitest run` (9 fichiers, 76 tests) et `npx tsc --noEmit`, avec une assertion ajoutée sur la tendance de 7 jours.
- Desktop : `npx tsc --noEmit` (0 erreur) ; suite Vitest complète : 864 tests, dont 2 échecs dus à la règle D15 retirée, puis `module1-correctif`, `module1-preventif` et le nouveau fichier relancés : 27/27.
- `npm run quality:decisions`.
