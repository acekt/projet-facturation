# ADR-0108: Hébergement du Hub sur Vercel — région de la base, clé de service saisie à la main, accès protégé

## Status

Accepted

## Scope

- Area: Web Hub (hébergement), Supabase Cloud
- Library or platform: Vercel (projet `facturier-hub`), Next.js 16.4.3 (Cache Components), Node.js 24, monorepo npm
- Installed version: voir ci-dessus (versions du dépôt au 29/12/2026)
- Related files:
  - `apps/web-hub/next.config.ts`, `apps/web-hub/.env.example`
  - `apps/web-hub/src/utils/supabase/admin.ts` (client à droits de service)
  - `package-lock.json` (binaires Linux de Next.js, Tailwind et lightningcss présents)

## Documentation Source

- Context7 source: documentation Vercel (index Context7, 29/12/2026) : déploiement depuis un dépôt GitHub, dossier racine d'un monorepo, variables d'environnement ; description des réglages de projet de l'API Vercel
- Official fallback source: Vercel Terms of Service §4 (plan Hobby), réponses de l'API Vercel lors de la création du projet
- Date checked: 2026-12-29

## Context

Le Hub n'était hébergé nulle part. Il lui faut une adresse HTTPS (double authentification) et trois variables : l'adresse Supabase, la clé publique et la clé de service. Cette dernière contourne les règles d'accès de la base ; tous les tableaux de bord en dépendent. La base est à Paris (`eu-west-3`).

## Decision

- **Projet `facturier-hub`**, dossier racine `apps/web-hub`, Node.js 24, fonctions à Paris (`cdg1`), au plus près de la base.
- **Valeurs publiques** enregistrées par l'API ; **`SUPABASE_SERVICE_ROLE_KEY` saisie par le propriétaire** dans l'écran Vercel, en type « Sensitive », jamais transmise à un outil ni écrite dans le dépôt.
- **Production seulement** : les prévisualisations sont coupées, car elles liraient la base réelle à chaque branche poussée.
- **Accès protégé par Vercel** tant qu'aucun domaine n'est ajouté : l'adresse `*.vercel.app` demande une connexion au compte Vercel, en plus de celle du Hub.

## Alternatives Considered

- Envoi des fichiers sans GitHub : pas de mise à jour automatique et pas de lien entre un déploiement et un commit.
- Railway ou serveur dédié : possible (rien dans le code ne dépend de Vercel), utile si le plan Pro n'est pas retenu.

## Risks

- **Plan Hobby** : réservé à un usage non commercial. Convient à un essai ; plan Pro ou autre hébergeur avant l'exploitation commerciale.
- **Next.js 16.4.3** : avis de sécurité modérés corrigés en 16.5.3, dont certains sur Cache Components. À mettre à jour avant de retirer la protection Vercel.
- **Branche de production** : `main` a 48 commits de retard au 29/12/2026. Elle doit être mise à jour, ou la branche de production changée, avant tout déploiement automatique.

## Verification

- Command: `npm run quality:decisions`
- Test: `npx vitest run` dans `apps/web-hub`
- Manual check: projet et deux variables publiques créés et relus le 29/12/2026. Déploiement non effectué : le compte Vercel n'est pas relié à GitHub et la clé de service n'est pas saisie.
