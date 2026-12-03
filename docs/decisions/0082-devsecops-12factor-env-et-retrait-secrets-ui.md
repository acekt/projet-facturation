# ADR-0082: Architecture DevSecOps 12-Factor App : Variables d'Environnement et Retrait des Secrets de l'Interface Utilisateur

## Status

Accepted

## Scope

- Area: Security, Configuration, Architecture, Copilot AI, Company Settings, SMTP Mailer
- Library or platform: Next.js 16, React 19, TypeScript, Node.js, SQLite (better-sqlite3)
- Installed version: React 19.2.0, Next.js 16.4.3
- Related files:
  - `apps/desktop/lib/env.ts`
  - `apps/desktop/.env.example`
  - `apps/desktop/.env.local`
  - `apps/desktop/app/actions/ai-copilot.actions.ts`
  - `apps/desktop/components/ai/FacturierCopilotDrawer.tsx`
  - `apps/desktop/components/features/settings/CompanySettingsTab.tsx`
  - `apps/desktop/app/actions/share.actions.ts`
  - `apps/desktop/lib/services/SmtpMailer.ts`
  - `apps/desktop/tests/unit/settings-layout-and-company-tab.test.tsx`
  - `apps/desktop/tests/unit/ai-copilot.test.tsx`

## Documentation Source

- Context7 source: `/12factor/config`, `/owasp/asvs`
- Official fallback source: https://12factor.net/config, https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html
- Date checked: 2026-11-16

## Context

1. **Exposition non sécurisée de secrets techniques dans l'UI** : Les clés API IA (`GEMINI_API_KEY`, `OPENAI_API_KEY`) et les identifiants d'infrastructure SMTP (`smtpHost`, `smtpUser`, `smtpPass`) étaient saisis directement dans des champs de formulaire UI (`FacturierCopilotDrawer.tsx` et `CompanySettingsTab.tsx`) et stockés en clair dans la table SQLite locale `settings`.
2. **Compression visuelle de l'onglet Paramètres Entreprise** : L'onglet `Entreprise` était divisé en deux colonnes (`xl:col-span-7` pour l'identité et `xl:col-span-5` pour le SMTP), provoquant une compression de l'adresse postale et de l'email commercial.
3. **Risque de fuite de secrets (DevSecOps / OWASP)** : Un utilisateur de l'application ou une capture d'écran pouvait révéler des jetons SMTP de production ou des clés LLM payantes.

## Decision

1. **Module Centralisé de Configuration Serveur (`lib/env.ts`)** :
   - Création de `apps/desktop/lib/env.ts` avec la fonction strictement typée `getServerEnv()` qui lit en priorité `process.env.*` (`SMTP_*`, `GEMINI_API_KEY`, `OPENAI_API_KEY`) avec un fallback transparent vers la base de données SQLite locale pour garantir la continuité opérationnelle.
   - Documentation complète dans `apps/desktop/.env.example` et persistance des secrets d'infrastructure dans `apps/desktop/.env.local` (strictement ignoré par Git via `.gitignore`).

2. **Éradication des Secrets dans Facturier Copilot** :
   - Suppression du formulaire de saisie de clé API (`showKeyForm`, `apiKeyInput`, bouton d'enregistrement et icône `KeyRound`) dans `FacturierCopilotDrawer.tsx`.
   - Suppression de l'action serveur non sécurisée `saveCopilotApiKeyAction`.
   - Si aucune clé n'est configurée sur le serveur, l'agent renvoie un message explicite invitant l'administrateur système à renseigner `GEMINI_API_KEY` dans `.env.local`.

3. **Refonte & Élargissement Pleine Largeur de l'Onglet Entreprise** :
   - Suppression intégrale de la carte de formulaire SMTP dans `CompanySettingsTab.tsx`.
   - Extension de la carte « Identité de l'entreprise » à 100% de la largeur disponible (`xl:col-span-12`), avec une grille responsive généreuse éliminant toute troncature d'adresse ou d'email.
   - Ajout d'un badge de statut discret et élégant : `🟢 Service d'expédition Email transactionnel (SMTP) : Configuré via l'environnement serveur (.env)`.

4. **Compatibilité et Envoi d'Emails Sécurisé (`share.actions.ts`)** :
   - `testSmtpConnectionAction` et `sendDocumentEmailInAppAction` consomment directement la configuration SMTP validée via `getServerEnv().smtp`.

## Consequences

- **Positives** :
  - Conformité stricte aux principes 12-Factor App et aux recommandations OWASP Secrets Management.
  - Zéro secret sensible dans le bundle client ou visible dans l'interface graphique.
  - Ergonomie de l'onglet Paramètres Entreprise grandement améliorée (lisibilité totale des coordonnées).
  - 100% des tests unitaires et de non-régression validés avec succès.
- **Négatives** :
  - Les modifications de relais SMTP ou de clés IA nécessitent désormais une modification du fichier `.env.local` ou des variables d'environnement du serveur.

## Alternatives Considered

- Chiffrer les clés dans SQLite avec une clé de déchiffrement dynamique : Rejeté car la clé de déchiffrement doit elle-même provenir d'une variable d'environnement, ajoutant de la complexité sans avantage par rapport à un `.env.local` standard.
- Conserver le formulaire SMTP avec un mot de passe masqué : Rejeté pour respecter le principe 12-Factor App d'isolation stricte entre la configuration d'infrastructure et l'interface utilisateur métier.

## Risks

- Risk : Une instance où `.env.local` n'a pas encore été configuré après déploiement.
- Mitigation : `getServerEnv()` implémente un fallback gracieux vers les paramètres pré-existants de la table SQLite `settings`, garantissant une continuité immédiate sans rupture de service pour l'envoi d'emails.

## Verification

- Command: `npx tsc --noEmit --project apps/desktop/tsconfig.json`
- Governance: `npm run quality:decisions`
- Tests: `npx vitest run tests/unit/settings-layout-and-company-tab.test.tsx tests/unit/ai-copilot.test.tsx tests/unit/share-document.test.ts --root apps/desktop`
