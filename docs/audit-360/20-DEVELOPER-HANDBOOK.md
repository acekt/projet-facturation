# 20 — Guide de prise en main pour un nouveau développeur

> **Audit statique du monorepo, 30/11/2026.** Ce guide décrit les commandes à titre **documentaire**. **Aucune n'a été exécutée** pendant cet audit.
>
> Les précautions ci-dessous viennent du code et des règles du projet (`PROJECT_BRIEF.md` §7-§8).

## 1. Le produit en bref

Facturier est un logiciel de facturation pour les PME du Gabon (DGI, XAF). Il se compose de deux applications.
- **Le poste desktop** (Electron et Next.js, SQLite local) sert à l'entreprise.
- **Le Hub web** sert à l'éditeur.

La synchronisation vers Supabase existe, mais elle est **désactivée par défaut**. Voir [01](01-PROJECT-OVERVIEW.md).

## 2. Prérequis

- Windows x64. better-sqlite3 est un module natif, et l'installeur ne vise que x64.
- Node 24 (version de la CI) et npm 11.15 (`packageManager`). **npm uniquement** : yarn et pnpm sont proscrits.
- PowerShell pour lancer Vitest du desktop. Sous Git Bash, Vitest est chargé en double et les suites échouent (rapporté dans `PROJECT_BRIEF.md`).
- Machine avec assez de mémoire : `next dev` est lancé avec `--max-old-space-size=2560`.

## 3. Structure

Voir [04](04-CODEBASE-STRUCTURE.md).

| Élément | Rôle |
|---|---|
| `apps/desktop` | Poste |
| `apps/web-hub` | Hub |
| `packages/database` | Types et moteur fiscal |
| `packages/ui` | Composants |
| `supabase/` | Migrations PostgreSQL |
| `docs/decisions` | ADR |

## 4. Installer les dépendances (instructions documentaires)

| Commande | Emplacement | Rôle | Précautions |
|---|---|---|---|
| `npm ci` | Racine | Installe tous les espaces de travail | Le binaire de better-sqlite3 est à la racine du `node_modules`. La CI utilise `npm ci` |
| `npm run rebuild:node --workspace=facturier-desktop` | — | Recompile better-sqlite3 pour Node (tests, `next dev`) | À relancer après `rebuild:electron` |
| `npm run rebuild:electron --workspace=facturier-desktop` | — | Recompile pour Electron (ABI différente) | **Supprime** le binaire Node : les tests échouent ensuite tant que `rebuild:node` n'a pas été relancé |

## 5. Environnements et configuration

- **Desktop (développement)** : `apps/desktop/.env.local`, jamais commité.
- **Hub** : `apps/web-hub/.env.local`.
- Les **modèles** sont `*.env.example`. Ceux-ci contiennent encore des variables PowerSync obsolètes ; celui du Hub contient une valeur `SESSION_SECRET` non générique ([SEC-20](21-EVIDENCE-REGISTER.md)).

## 6. Variables requises (noms seulement)

| Application | Variables | Remarque |
|---|---|---|
| Desktop | `SESSION_SECRET` (≥ 32 caractères), `PASSWORD_SALT` (≥ 16) | Obligatoires en développement. En production, générées par Electron dans `secrets.json` |
| Desktop | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Optionnelles. Intégrées au bundle à la construction |
| Desktop | `SMTP_*` ou `MAIL_*`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `OPENAI_API_KEY`, `FACTURIER_DEVICE_PREFIX`, `DB_FILE_NAME` | Optionnelles |
| Hub | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (**secrète, serveur uniquement**), `SUPERADMIN_EMAILS` | Sur `main`, `SUPERADMIN_EMAILS` a une valeur par défaut dangereuse ([SEC-13](21-EVIDENCE-REGISTER.md)) |

## 7. Commandes de développement

| Commande | Emplacement | Rôle | Précautions |
|---|---|---|---|
| `npm run dev` | Racine | Lance `next dev --webpack` du desktop (port 3000) | Utilise et **migre** `apps/desktop/data/database.sqlite`. Faire une copie avant de passer d'une version de migrations à une autre. **Une seule instance de `next dev`** |
| `npm run dev:electron --workspace=facturier-desktop` | — | Ouvre Electron sur le `next dev` détecté (ports 3000 à 3009) | Instance unique : fermer la version installée |
| `npm run dev:web` | Racine | Hub sur le port 4000 | Contacte le projet Supabase configuré |
| `npm run seed --workspace=facturier-desktop` | — | Données de démonstration | **Écrit dans la base de développement** |

## 8. Commandes de test

| Commande | Emplacement | Rôle | Précautions |
|---|---|---|---|
| `npx vitest run` | `apps/desktop` (PowerShell) | `tests/unit/**`. Résultat attendu (historique) : la suite d'isolation **rouge exprès**, plus 2 ou 3 échecs connus | Ne jamais modifier la suite d'isolation pour la rendre verte |
| `npx vitest run tests/unit/<fichier>` | idem | Exécution ciblée | — |
| `npm run typecheck` | Racine ou espace de travail | `tsc --noEmit` | — |
| `npm test` | Racine | Turbo : tests desktop et Hub | Dépend de `^typecheck` |
| `npm run quality:decisions` | Racine | Valide les ADR | À lancer après toute nouvelle ADR |
| Playwright `tests/e2e`, harnais `tests/audit-08` | `apps/desktop` | E2E | Configurations dédiées ; **toujours sur une base temporaire**, réseau limité au poste |
| pgTAP `supabase/tests` | — | RLS | **Labo Supabase local uniquement**, jamais sur un projet distant |

## 9. Organisation des modules

Voir [02](02-FUNCTIONAL-ANALYSIS.md) et [18](18-IMPLEMENTATION-STATUS.md). Pour ajouter un comportement métier :

1. Règle de droit dans `lib/permissions.ts`.
2. Validation dans `lib/validations.ts`.
3. Logique dans un service (`lib/services/*`), de préférence au SQL dans l'action.
4. Action dans `app/actions/*`, avec `getSession`, la règle de droit, `resolveActiveTenantId` et `logAudit`.
5. Écran dans `components/pages/*`, avec `toUserMessage` pour afficher les erreurs.
6. Tests dans `tests/unit/*`.
7. ADR dans `docs/decisions/` si la décision est structurante.

## 10. Parcours principaux

Diagrammes dans [02](02-FUNCTIONAL-ANALYSIS.md) §3 ; flux techniques dans [07](07-BACKEND-API-AUDIT.md) §4.

## 11. Architecture frontend

Application monopage sur `/`, avec 14 écrans chargés à la demande. L'état est dans Zustand, rempli à la connexion par `getInitialAppBootstrap`. Il n'y a pas de routage par URL. Voir [06](06-FRONTEND-AUDIT.md).

## 12. Architecture backend

20 fichiers de Server Actions, en architecture hybride (services ou SQL direct). Seule route HTTP : `/api/health`. 14 canaux IPC. Voir [03](03-TECHNICAL-ARCHITECTURE.md) et [07](07-BACKEND-API-AUDIT.md).

## 13. Base de données

SQLite en mode WAL, 14 migrations TypeScript. Côté cloud, 8 migrations SQL distinctes. Voir [08](08-DATABASE-AUDIT.md).

**Toute nouvelle migration doit être** :
- additive et idempotente ;
- enregistrée dans `migrations/index.ts` ;
- testée sur une **copie** de base.

**Interdits** : suppression physique d'un document comptable, renumérotation (ADR-0089).

## 14. Authentification et autorisations

Cookie HMAC, bcrypt, inactivité, table des droits. Les défauts connus F1 à F6 sont décrits dans [09](09-AUTHENTICATION-ACCESS-AUDIT.md) et [10](10-SECURITY-AUDIT.md).

## 15. Intégrations

Supabase (optionnel), SMTP (client écrit à la main), WhatsApp (IPC), IA (Gemini et OpenAI), GitHub Releases. Voir [13](13-INTEGRATIONS-SYNC-AUDIT.md).

## 16. Gestion des erreurs

Les actions renvoient `{ success, error }` en français. L'interface affiche ces erreurs par `toUserMessage` et des toasts. Ne jamais lever d'exception non gérée vers l'interface. Attention aux `catch {}` silencieux existants ([07](07-BACKEND-API-AUDIT.md) §6).

## 17. Construction et paquet

| Commande | Rôle | Précautions |
|---|---|---|
| `npm run build:electron --workspace=facturier-desktop` | Construction standalone complète, avec recompilation native et préparation | **Ne pas lancer dans la copie de travail de développement si `next dev` tourne** : écrasement de `.next/`. Les missions 08 et 09 ont construit dans une **copie isolée** du dépôt |
| `npm run dist:win --workspace=facturier-desktop` | Installeur NSIS | Deux configurations contradictoires ([DEV-02](21-EVIDENCE-REGISTER.md)) ; vérifier l'absence de `data/` dans le paquet |

## 18. Déploiement

- **Desktop** : par GitHub Releases, via la CI sur tag. Configuré mais jamais vérifié ([12](12-DEVOPS-INFRASTRUCTURE-AUDIT.md)).
- **Hub** : rien dans le dépôt.
- **Migrations Supabase** : manuelles. **Jamais** de `db push` contre un projet distant sans décision explicite.

## 19. Journaux et débogage

| Contexte | Où regarder |
|---|---|
| Poste installé | `%APPDATA%\Facturier\main.log` |
| Développement | Console de `next dev` et `main.log` du dossier de données de développement |
| Sécurité | `lib/logger.ts` masque les secrets |
| Électron | DevTools en développement (`OPEN_DEVTOOLS`) |

## 20. Sauvegarde et restauration

Voir [15](15-OPERATIONS-MAINTENANCE.md). Sauvegardes automatiques, **pas de restauration dans l'application**. Le RUNBOOK actuel est erroné.

## 21. Problèmes connus

- F1 à F6 ;
- mot de passe SMTP exposé ;
- aucune révocation de session ;
- multi-postes non opérationnel ;
- CI bloquée ;
- travail non versionné ;
- RUNBOOK erroné ;
- PowerSync cité à tort dans les consignes des agents.

Voir [17](17-TECHNICAL-DEBT-RISKS.md).

## 22. Points de vigilance

- **Next.js 16.4** diffère des versions connues : lire `apps/desktop/node_modules/next/dist/docs/` avant de coder (consigne d'`AGENTS.md`).
- **Ne jamais ouvrir la base réelle** (`%APPDATA%\Facturier`) en écriture. Travailler sur des copies.
- **Ne jamais toucher aux stashes, aux worktrees, ni à la branche F3** sans décision.
- **Fins de ligne** : `core.autocrlf=true`, desktop en CRLF.
- **Avant toute construction**, vérifier qu'aucun `next dev` n'utilise le même `.next/`.

## 23. Documentation complémentaire

- [`docs/decisions/`](../decisions/) : 97 ADR, dont 27 non versionnées.
- `docs/audits/` : missions 05, 06, 08 et 09.
- `docs/audits/mission-09-analyse-360/02-catalogue-modules-et-user-stories.md` : user stories.
- `PROJECT_BRIEF.md`, `CURRENT_STATE.md` : état au 18/11, à mettre à jour.
- Ce dossier `docs/audit-360/`.
