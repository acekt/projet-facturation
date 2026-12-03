# 10 — Registre des preuves

> **Audit statique, 03/12/2026.** Chemins desktop relatifs à `apps/desktop/`. Origine Git du fichier : `[H]` = identique à HEAD, `[M]` = modifié localement, `[N]` = non suivi.
>
> **Statut** : CONFIRMÉ = constaté dans le code ; DÉDUIT = conséquence logique, non exécutée ; NV = non vérifié.

| ID | Constat | Fichier et lignes | Origine | Statut | Utilisé dans |
|---|---|---|---|---|---|
| E01 | Valeurs de rôle acceptées à la création d'un utilisateur : `admin`, `user` | `lib/validations.ts:363, 400` | [M] | CONFIRMÉ | 01 |
| E02 | Constantes `ROLES` (`ADMIN`, `USER`, `OPERATOR`) | `lib/constants.ts:1-5` | [M] | CONFIRMÉ | 01, 06 |
| E03 | Alias `user`/`operator` lu dans les indicateurs | `lib/repositories/MetricsRepository.ts:209` | [M] | CONFIRMÉ | 06 |
| E04 | Correspondance des rôles à la connexion Cloud ; rôle fourni par l'appelant | `app/actions/auth.actions.ts:477-507` | [M] | CONFIRMÉ (F1) | 01, 07 |
| E05 | Rôle Cloud lu dans le profil au rattachement | `lib/services/EnrollmentService.ts:35` | [H] | CONFIRMÉ | 01 |
| E06 | Premier administrateur créé à l'installation | `app/actions/setup.actions.ts:62` ; `lib/services/SetupService.ts:28-37` | [M] | CONFIRMÉ | 01 |
| E07 | Refus du super-administrateur sur le Desktop | `auth.actions.ts:212-218, 484` ; `app/page.tsx:32` ; `login-client.tsx:130, 186` ; `lib/sync/CloudSyncService.ts:286` | [M] et [H] | CONFIRMÉ | 01, 05 |
| E08 | Table `Permissions` (8 règles, `isAdmin`, `isStaff`) | `lib/permissions.ts:12-35` | [N] | CONFIRMÉ | 03 |
| E09 | Consommateurs de `Permissions` (5 côté serveur, 5 côté interface) | `invoice.actions.ts:188, 191` ; `payment.actions.ts:54, 157` ; `credit-note.actions.ts:125` ; `InvoiceViews.tsx:174, 179, 180` ; `invoices.tsx:420` ; `EditorItemsTable.tsx` | [M] | CONFIRMÉ | 03 |
| E10 | `manageOwnQuote` et `refundCreditNote` jamais appelées | Recherche de `Permissions.` dans `app/`, `components/` et `lib/` | — | CONFIRMÉ | 03, 06 |
| E11 | 17 drapeaux `RolePermissions` calculés, jamais lus | `lib/store/types.ts:65-126` ; `lib/store/slices/authSlice.ts:29` | [M] ; [H] | CONFIRMÉ | 03, 06 |
| E12 | Listes administrateur du proxy visant des routes inexistantes | `proxy.ts:12-15, 85-98` ; `app/` ne contient que `/`, `/login`, `/setup` et `/api/health` | [H] | CONFIRMÉ | 03, 05, 06 |
| E13 | Navigation par rôle et `ADMIN_ONLY_PAGES` | `components/layout/navigation.tsx:68-86` ; `components/pages/protected-app-shell.tsx:116, 184` | [M] | CONFIRMÉ | 03 |
| E14 | Contrôles réservés à l'administrateur dans les actions (18 opérations) | `user.actions.ts:22, 51, 128, 212` ; `audit.actions.ts:11, 49` ; `settings.actions.ts:34` ; `share.actions.ts:84` ; `cloud-preference.actions.ts:25` ; `service.actions.ts:63, 117, 175` ; `client.actions.ts:149` ; `quote.actions.ts:390` ; `invoice.actions.ts:191` ; `payment.actions.ts:157` ; `credit-note.actions.ts:149, 255` | [M], [H], [N] | CONFIRMÉ | 02, 04 |
| E15 | Contrôles « personnel » (admin ou user) | `client.actions.ts:52, 91` ; `credit-note.actions.ts:28, 67, 100` ; `ledger.actions.ts:98, 136` ; `settings.actions.ts:16` ; `stock.actions.ts:55` ; `quote.actions.ts:97, 452` | [M], [H] | CONFIRMÉ | 04, 06 |
| E16 | Rôle relu en base (devis seulement), sans vérification de `is_active` | `quote.actions.ts:96-97, 419, 451-452` | [M] | CONFIRMÉ | 04, 06 |
| E17 | Deux sources du rôle dans une même action | `quote.actions.ts:419` (base), puis l. 423 (cookie) | [M] | CONFIRMÉ | 06 |
| E18 | Filtres par auteur dans les dépôts | `InvoiceRepository.ts:67, 86, 102` ; `QuoteRepository.ts:47, 65, 80, 95` | [M] | CONFIRMÉ | 04, 05 |
| E19 | Règles d'auteur dans les services | `QuoteService.ts:80` ; `InvoiceService.ts:204` | [M] | CONFIRMÉ | 03 |
| E20 | `duplicateQuote` : règle inversée, aucun appelant | `QuoteService.ts:254-275` | [M] | CONFIRMÉ | 06 |
| E21 | Page Avoirs : création ouverte à tout le personnel ; le serveur exige l'auteur | `components/pages/credit-notes.tsx:71` ; `CreateCreditNoteModal.tsx:62-72` ; `credit-note.actions.ts:125` | [M] | CONFIRMÉ | 05, 06, 07 |
| E22 | `getSettings` ouvert au personnel, `SELECT *` (dont `smtpPass`) | `settings.actions.ts:16-22` | [H] | CONFIRMÉ (SEC-06) | 04, 07 |
| E23 | `smtpPass` chargé dans la fenêtre de partage | `ShareDocumentModal.tsx:98, 181, 692` | [M] | CONFIRMÉ | 07 |
| E24 | Envoi d'e-mail par le SMTP du serveur | `share.actions.ts:150-190` (`getServerEnv`) | [M] | CONFIRMÉ | 04 |
| E25 | Listes personnalisables sans contrôle de rôle | `custom-options.actions.ts:72, 138` | [H] | CONFIRMÉ (API-01) | 04, 07 |
| E26 | Copilot : repli sur le premier utilisateur actif, puis `system-copilot` en `admin` | `ai-copilot.actions.ts:130-158` | [N] | CONFIRMÉ (F6) | 01, 07 |
| E27 | Tableau de bord : repli sur le premier administrateur | `dashboard.actions.ts:33-37` | [M] | CONFIRMÉ | 07 |
| E28 | Attribution au premier administrateur si l'auteur est inconnu | `lib/services/InvoiceService.ts:20-25` | [M] | CONFIRMÉ | 07 |
| E29 | Garde-fous « dernier administrateur » et « pas soi-même » | `user.actions.ts:143-160, 189-193, 216-232` | [M] | CONFIRMÉ | 04, 09 |
| E30 | Désactivation ou rétrogradation sans effet sur la session | `user.actions.ts:178-198` ; `lib/api/auth.ts:87-118` | [M] | CONFIRMÉ (AUTH-01) | 07 |
| E31 | Contrainte Cloud sur les rôles : six orthographes | `supabase/migrations/20261013_desktop_sync.sql:37-40` | [H] | CONFIRMÉ | 01, 06 |
| E32 | `is_superadmin()` fondé sur `profiles.role` | même fichier, l. 50-53 | [H] | CONFIRMÉ | 01, 07 |
| E33 | Politiques RLS des tables métier : tenant seul, sans rôle | même fichier, l. 293-294 | [H] | CONFIRMÉ ; effet DÉDUIT | 04, 07 |
| E34 | Claim `user_role` copié depuis `profiles.role` | `20261020_hub_security.sql:10-37` | [H] | CONFIRMÉ | 01 |
| E35 | `attach_member` réservé à l'administrateur du tenant | `20261013_attach_member.sql:9-28` | [H] | CONFIRMÉ | 04 |
| E36 | Hub : super-administrateur par trois sources, adresse par défaut codée en dur, MFA facultative | `apps/web-hub/src/lib/auth/dal.ts:45-79` | [H] | CONFIRMÉ | 01, 07 |
| E37 | Branche F3 : `platform_admins`, AAL2 obligatoire | Commit `a153637` ; ADR-0087 (branche) | Autre worktree | CONFIRMÉ (lecture `git show`) | 01, 08 |
| E38 | Type partagé mélangeant plateforme et entreprise | `packages/database/src/types/index.ts:6` | [M] | CONFIRMÉ | 06, 08 |
| E39 | Tests de la table des droits | `tests/unit/m09-lot4-corrections-droits.test.ts:52-160` | [N] | CONFIRMÉ (écrits) ; résultat historique du 24/11 : 149 sur 151, avec 2 échecs dans un autre fichier (ADR-0094) | 03 |
| E40 | Journal de la suppression d'une écriture du livre | `lib/repositories/LedgerRepository.ts:236` | [M] | CONFIRMÉ | 05, 07 |
| E41 | Rattachement Cloud sans garde « déjà installé » dans l'action | `setup.actions.ts:102-107` | [M] | CONFIRMÉ dans l'action ; NV ailleurs | 04, 07 |
| E42 | Libellés « Administrateur » et « Opérateur » | `topbar.tsx:460` ; `UserSummaryCard.tsx:67` ; `user-editor.tsx:457` | [M] ; [H] ; [M] | CONFIRMÉ | 01 |
