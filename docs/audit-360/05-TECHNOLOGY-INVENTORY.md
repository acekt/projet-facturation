# 05 — Stack technique et dépendances

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production.
>
> **Méthode** :
> - versions **déclarées** lues dans les `package.json` ;
> - versions **installées** lues dans `node_modules/<paquet>/package.json` : simple lecture, sans `npm ls` ni installation ;
> - **utilisation** mesurée en comptant les fichiers sources qui importent le paquet (`app`, `components`, `lib`, `hooks`, `main`, `main.js`, `preload.js` du desktop).
>
> **Aucune vulnérabilité n'a été vérifiée en ligne** : pas d'accès réseau.

## 1. Langages et outillage

| Technologie | Version | Rôle | Emplacement | Utilisation observée | Remarque |
|---|---|---|---|---|---|
| TypeScript | déclarée 5.9.3 (desktop, Hub) et ^5.9.3 (racine) ; **installée 6.0.3 à la racine**, 5.9.3 dans `apps/desktop/node_modules` | Langage principal | `package.json` | Tout le code applicatif sauf `main/*.js` | **Écart** entre la version déclarée et la version installée à la racine : CONTRADICTOIRE, à confirmer par `npm ls` |
| JavaScript (CommonJS) | — | Processus principal Electron | `apps/desktop/main.js`, `main/*.js`, `preload.js` | 9 fichiers | — |
| SQL (PostgreSQL) | PG 15+ selon les commentaires | Schéma cloud, RLS | `supabase/migrations/*.sql` | 8 migrations | — |
| Node.js | 24 en CI | Exécution | `.github/workflows/release.yml` | — | Version locale non relevée |
| npm workspaces | npm 11.15.0 (`packageManager`) | Gestion des paquets | `package.json` | — | Seul gestionnaire autorisé (`.antigravity` §2) |
| Turborepo | ^2.11.9, installée 2.11.9 | Orchestration des tâches | `turbo.json` | `typecheck`, `test`, `build`, `lint` | `test` dépend de `^typecheck` |

## 2. Desktop (`apps/desktop`)

| Technologie | Déclarée | Installée | Rôle | Fichiers qui l'importent | Remarque |
|---|---|---|---|---:|---|
| Electron | 42.11.2 (exacte) | 42.11.2 | Coquille desktop | `main*.js` | Mise à jour 42.11.18 recommandée par l'audit 05 (historique, 18/11) : NON VÉRIFIÉ |
| Next.js | 16.4.3 (exacte) | 16.4.3 | Interface et « backend » (Server Actions), sortie standalone | — | Bundler **webpack** (`--webpack`), pas Turbopack. Avis de sécurité signalé dans `CURRENT_STATE.md` §4 (18/11) : NON VÉRIFIÉ |
| React / React DOM | ^19.2.0 | 19.3.0 | Interface | — | — |
| better-sqlite3 | ^12.10.0 | 12.11.1 | Base locale synchrone | 21 | Module natif : reconstruit pour Electron (`rebuild:electron`) |
| @supabase/supabase-js | ^2.117.3 | 2.117.3 | Synchronisation, authentification cloud | 5 | Utilisé seulement si le Cloud est activé |
| zod | ^3.24.1 (forcée par `overrides`) | 3.25.76 | Validation serveur | 4 | — |
| zustand | ^5.0.13 | 5.0.15 | État client | 17 | — |
| bcryptjs | ^3.0.3 | 3.0.3 | Hachage des mots de passe | 4 | Coût 10 |
| exceljs | ^4.4.0 | 4.4.0 | Exports Excel | 2 | — |
| @react-pdf/renderer | ^4.5.1 | 4.9.0 | PDF | 2 | `@react-pdf/font` et `@react-pdf/primitives` sont déclarés mais **jamais importés** directement |
| electron-updater | ^6.8.9 | 6.8.9 | Mises à jour | 1 (`main/updater.js`) | `autoDownload = false` |
| framer-motion | ^12.43.0 | 12.43.0 | Animations | 22 | — |
| lucide-react | ^0.564.0 | — | Icônes | 79 | — |
| sonner | ^1.7.1 | — | Notifications toast | 34 | — |
| react-hook-form + @hookform/resolvers | ^7.54.1 / ^3.9.1 | — | Formulaires | 1 / 1 | Peu utilisés : la plupart des formulaires gèrent leur état à la main |
| recharts | 2.15.0 | 2.15.0 | Graphiques | 2 | — |
| next-themes | ^0.4.6 | — | Thème clair/sombre | 2 | — |
| react-error-boundary | ^6.1.5 | — | Gestion des erreurs | 1 | — |
| class-variance-authority | ^0.7.1 | — | Variantes CSS | **0** dans le desktop | Sans doute utilisé via `packages/ui` : SUPPOSITION |
| clsx, tailwind-merge | — | — | Classes CSS | 1 / 1 | — |
| autoprefixer | ^10.4.20 | — | PostCSS | — | Avec Tailwind 4 et `@tailwindcss/postcss`, probablement superflu : SUPPOSITION |
| **nodemailer** | **non déclaré** | **absent** | SMTP | Chargé par `eval("require")` dans `lib/services/SmtpMailer.ts:122-126` | Faute de nodemailer, c'est le **client SMTP écrit à la main** du même fichier qui s'exécute (constat [INT-03](21-EVIDENCE-REGISTER.md)) |
| Gemini / OpenAI (API HTTP) | — | — | Copilot IA | `app/actions/ai-copilot.actions.ts` [NON-SUIVI] | `fetch` direct, sans SDK |

### Outils de développement du desktop

| Outil | Déclaré | Installé | Remarque |
|---|---|---|---|
| Vitest | ^4.1.12 (desktop) et **^5.1.0 (racine)** | **4.1.11** à la racine | La version installée ne satisfait aucune des deux déclarations : CONTRADICTOIRE |
| Playwright | `@playwright/test` ^1.61.1, `playwright` ^1.60.0 | 1.63.0 (`playwright-core`, `@playwright/test`) | Tests E2E hors de la CI |
| jsdom, Testing Library | ^29 / ^16 | — | Tests de composants |
| electron-builder | ^25.1.8 | 25.1.8 | Installeur NSIS |
| Tailwind CSS 4, `@tailwindcss/postcss` | ^4.3.3 | 4.3.3 | Styles |
| babel-plugin-react-compiler | ^1.0.0 | — | Compilateur React : activation non vérifiée dans `next.config.mjs` |

## 3. Hub web (`apps/web-hub`)

| Technologie | Version | Rôle | Remarque |
|---|---|---|---|
| Next.js | 16.4.3 | Application Hub | `eslint-config-next` est en 16.4.0 : léger écart de version |
| @supabase/ssr | ^0.12.7 | Session Supabase côté serveur | — |
| @supabase/supabase-js | ^2.117.3 | Client, et client `service_role` | — |
| recharts | ^2.15.0 | Graphiques | — |
| ESLint | ^9 | Lint | Seul paquet du monorepo doté d'une configuration ESLint |
| Vitest | non déclaré dans le Hub | — | `vitest.config.mts` existe et dépend de l'installation à la racine |

## 4. Packages partagés

| Package | Contenu | Consommateurs |
|---|---|---|
| `@workspace/database` (`main: ./src/index.ts`, sans build) | Types canoniques (462 lignes) ; moteur fiscal (`calculateFiscalCascade`, `computeTotals`, `computeTotalsByRegime`, `formatDocNumber`) | Desktop (via `lib/fiscal/index.ts` et `lib/math-logic.ts`, qui le ré-exportent) ; Hub |
| `@workspace/ui` | 35 composants Radix/Shadcn, `theme.css` | Desktop et Hub |

## 5. Services externes

| Service | Usage | Fichiers | État |
|---|---|---|---|
| Supabase (Postgres, Auth, Storage, RPC) | Synchronisation, connexion cloud, Hub | `lib/sync/*`, `lib/auth/supabaseSession.ts`, `apps/web-hub/src/utils/supabase/*` | Configuré ; désactivé par défaut sur le desktop |
| GitHub Releases | Publication des mises à jour | `package.json` (bloc `build.publish`), `release.yml` | Configuré, contredit par `electron-builder.yml` (`publish: null` en commentaire) |
| SMTP de l'entreprise | Envoi de documents | `lib/services/SmtpMailer.ts`, `app/actions/share.actions.ts` | Implémenté : client SMTP maison |
| WhatsApp Web | Partage | `main/ipc.js:444+` (fenêtre `persist:facturier-whatsapp`) | Implémenté |
| Google Gemini / OpenAI | Copilot | `ai-copilot.actions.ts` | Implémenté ; aucune clé dans l'installeur, d'après la mission 09 (historique) |
| **PowerSync** | **Retiré** (ADR-0038) | Aucun import | Reste mentionné dans `.env.example` (`NEXT_PUBLIC_POWERSYNC_URL`, `POWERSYNC_URL`), dans `apps/web-hub/src/app/admin/settings/page.tsx`, `docs/archive/sync_rules.yaml`, `.antigravity` et `AGENTS.md` |

## 6. Variables d'environnement

Seuls les **noms** sont donnés ; aucune valeur n'a été lue.

| Variable | Où | Usage |
|---|---|---|
| `SESSION_SECRET`, `PASSWORD_SALT` | desktop | Signature HMAC de session et ancien hachage. En production, générées par `main/secrets.js` et transmises au serveur interne |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | desktop, Hub | Client Supabase (intégrées au bundle client) |
| `SUPABASE_SERVICE_ROLE_KEY` | Hub | Client administrateur. **Repli sur la clé anon, puis sur une clé factice** (`apps/web-hub/src/utils/supabase/admin.ts`) |
| `SUPERADMIN_EMAILS` | Hub | Liste d'e-mails super-administrateurs, avec une **valeur par défaut codée en dur** ([SEC-13](21-EVIDENCE-REGISTER.md)) |
| `SMTP_*`, `MAIL_*` | desktop | SMTP par défaut |
| `GEMINI_API_KEY`, `NEXT_PUBLIC_GEMINI_API_KEY`, `GEMINI_MODEL`, `OPENAI_API_KEY` | desktop | Copilot. La variante `NEXT_PUBLIC_` est lue dans `lib/env.ts:93` ; renseignée, elle serait intégrée au bundle client (SUPPOSITION liée au fonctionnement de Next) |
| `FACTURIER_DEVICE_PREFIX` | desktop | Préfixe de numérotation multi-caisses |
| `ELECTRON_USERDATA_PATH`, `DB_FILE_NAME` | desktop | Emplacement de la base |
| `NEXT_PUBLIC_POWERSYNC_URL`, `POWERSYNC_URL` | `.env.example` | **Obsolètes**, aucun usage dans le code |

## 7. Synthèse des dépendances

| Catégorie | Éléments |
|---|---|
| Déclarées mais non importées par le desktop | `@react-pdf/font`, `@react-pdf/primitives`, `class-variance-authority` (probablement via `packages/ui`), `autoprefixer` (probablement superflu) |
| Importées mais non déclarées | `nodemailer`, chargé dynamiquement et absent |
| Versions installées en désaccord avec les déclarations | `vitest` (racine), `typescript` (racine) |
| Dépendances critiques | `better-sqlite3` (natif, ABI Electron), `next` (version exacte, avis de sécurité signalé), `electron` |
| Obsolètes ou vulnérables | **NON VÉRIFIABLE** sans accès réseau. Les signalements historiques de `CURRENT_STATE.md` (18/11) sont rapportés tels quels |
