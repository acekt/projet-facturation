# 21 — Registre des constats et des preuves

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).
>
> Chaque constat important a un identifiant unique. Les lignes citées ont été lues pendant l'audit : elles renvoient à la **copie de travail du 30/11**, avec l'origine indiquée entre crochets.
>
> **Ce registre ne contient pas de correctif.** La colonne « Recommandation » est une proposition, pas une anomalie supplémentaire.

## Familles d'identifiants

| Préfixe | Domaine | Détail complet dans |
|---|---|---|
| ARC | Architecture | [03](03-TECHNICAL-ARCHITECTURE.md) |
| SYN | Synchronisation | [13](13-INTEGRATIONS-SYNC-AUDIT.md) |
| LIC | Licence | [13](13-INTEGRATIONS-SYNC-AUDIT.md) |
| SEC | Sécurité | [10](10-SECURITY-AUDIT.md) (24 constats, SEC-01 à SEC-24) |
| AUTH | Authentification | [09](09-AUTHENTICATION-ACCESS-AUDIT.md) |
| API | Backend | [07](07-BACKEND-API-AUDIT.md) |
| DAT | Données | [08](08-DATABASE-AUDIT.md) (DAT-01 à DAT-11) |
| DEV | DevOps | [12](12-DEVOPS-INFRASTRUCTURE-AUDIT.md) |
| OPS | Exploitation | [15](15-OPERATIONS-MAINTENANCE.md) |
| INT | Intégrations | [13](13-INTEGRATIONS-SYNC-AUDIT.md) §6 (INT-01 à INT-09) |
| UI | Interface | [06](06-FRONTEND-AUDIT.md) §5 (UI-01 à UI-09) |
| PERF | Performance | [14](14-PERFORMANCE-SCALABILITY.md) §2 (PERF-01 à PERF-10) |
| DET | Dette | [17](17-TECHNICAL-DEBT-RISKS.md) |
| GIT | Dépôt | [16](16-GIT-PROJECT-HISTORY.md) |
| DOC | Documentation | ci-dessous |

## Registre détaillé

| ID | Domaine | Constat (fait observé) | Preuve | Statut | Attendu → démontré | Impact métier / technique | Gravité | Recommandation |
|---|---|---|---|---|---|---|---|---|
| ARC-01 | Architecture | 14 fichiers d'actions sur 20 exécutent du SQL directement | Comptage de `db.prepare`, `db.transaction` et `db.exec` dans `app/actions/*.ts` ; par exemple `payment.actions.ts` (15), `quote.actions.ts` (17), `client.actions.ts` (14) [M] | CONFIRMÉ | Couches actions → services → dépôts → hybride | Règles transverses répétées à la main ; écarts de contrôle | Moyenne | Extraire progressivement des dépôts ou services pour les clients, paiements et utilisateurs |
| ARC-02 | Architecture | La page racine lit `users` directement | `app/page.tsx:24` [H] | CONFIRMÉ | Aucun accès à la base depuis une page → accès direct | Faible | Faible | — |
| ARC-03 | Architecture | `proxy.ts` réserve à l'administrateur des routes inexistantes (`/api/users`, `/api/clients`, `/api/audit-logs`, `/users`, `/clients`, `/settings`) | `proxy.ts:10-16` [H] ; seule route : `app/api/health/route.ts` | CONFIRMÉ | Contrôle des rôles par route → sans effet (application monopage) | Fausse impression de sécurité | Faible | Retirer, ou documenter comme sans effet |
| SYN-01 | Synchronisation | PowerSync absent du code ; `CloudSyncService` est le seul mécanisme | Recherche de « powersync » dans le code : un seul commentaire (`lib/auth/supabaseSession.ts:29`) ; ADR-0038 | CONFIRMÉ (code) / **CONTRADICTOIRE** (documentation : `.antigravity`, `AGENTS.md`, `.env.example`) | — | Consignes erronées pour les agents et les nouveaux développeurs | Moyenne | Mettre `.antigravity`, `AGENTS.md` et les `.env.example` à jour |
| SYN-02 | Synchronisation | 11 tables synchronisées. Le livre, le stock, les listes, les compteurs et les utilisateurs ne le sont pas | `lib/sync/localSchema.ts:19-29` [H] | CONFIRMÉ | Multi-postes → données propres à chaque poste | Multi-postes impossible pour la trésorerie et le stock | Élevée (multi-postes) | Décider du périmètre de synchronisation |
| SYN-03 | Synchronisation | Désactivée par défaut, réglage par poste | `lib/cloud/cloudSyncPreference.ts` [N] ; `sync.actions.ts:43` [M] ; `cloud-sync.json` absent de `%APPDATA%\Facturier` (métadonnées) | CONFIRMÉ | — | Aucun contact avec le cloud sur le poste installé | Information | — |
| SYN-04 | Synchronisation | Déclenchement après 8 s puis toutes les 5 min ; délai minimal de 60 s ; verrou | `cloud-sync-runner.tsx:10,127-129` [M] ; `CloudSyncService.ts:28` | CONFIRMÉ | — | — | Information | — |
| SYN-05 | Synchronisation | La version non destructive (`sync_conflicts`) n'existe que dans la copie locale | `git show HEAD:apps/desktop/lib/sync/CloudSyncService.ts` : 0 occurrence de `sync_conflicts` ; copie de travail : 14 [M] | PARTIELLEMENT CONFIRMÉ (le comportement de HEAD n'a pas été relu en détail) | Intégrité ADR-0089 dans `main` → seulement en local | Une construction depuis `main` n'aurait pas cette protection | **Élevée** | Commiter après relecture |
| SYN-06 | Synchronisation | LWW sur `updated_at`, local et serveur (déclencheur `sync_lww_guard`) ; dérive d'horloge seulement signalée | `CloudSyncService.ts:584-590, 221-243` ; `supabase/migrations/20261028_correctif_sync_lww_and_kpis.sql` | CONFIRMÉ (code) | — | Horloge de poste fausse → écrasements | Moyenne | Bloquer au-delà d'une dérive seuil |
| SYN-07 | Synchronisation | Suppressions physiques locales des clients et services → `DELETE` physique distant ; documents comptables protégés (`tombstone_blocked`) | `CloudSyncService.ts:498-540` [M] | CONFIRMÉ | « Hard delete interdit » (`.antigravity` §4) → partiel | Perte distante possible de fiches clients ou services | Moyenne | Suppression logique distante |
| SYN-08 | Synchronisation | Fusion implicite des clients et services homonymes à la réception | `CloudSyncService.ts:571-582` [M] | CONFIRMÉ | — | Deux clients distincts de même nom fusionnés | Moyenne | Arbitrage explicite |
| SYN-09 | Synchronisation | Colonnes SMTP de `settings` (dont `smtpPass`) non exclues de l'envoi | `CloudSyncService.ts:421-431` [M] | CONFIRMÉ (code) ; effet distant = SUPPOSITION | Secrets locaux → potentiellement copiés dans le cloud | Fuite d'un secret | Moyenne | Exclure les colonnes sensibles |
| SYN-10 | Synchronisation | Ré-étiquetage de toutes les tables locales au tenant cloud | `lib/api/tenant.ts:75-101` [H] ; `CloudSyncService.ts:344` | CONFIRMÉ | — | Voir SEC-02 | Élevée si le Cloud est activé | — |
| SYN-11 | Synchronisation | Compteurs locaux, `UNIQUE(tenant_id, number)` dans le cloud : collisions entre postes mises de côté sans arbitrage | `sequences` (0001) ; `CloudSyncService.ts:170-215` ; aucun appelant d'interface pour `listOpenSyncConflicts` | CONFIRMÉ | — | Documents d'un poste invisibles pour les autres | Élevée (multi-postes) | Décision D1, puis écran D4 |
| LIC-01 | Licence | Aucune limite hors connexion ; licence « active » par défaut ; `last_checked_at` écrit, jamais lu | `lib/api/license.ts:60, 66-100` [H] | CONFIRMÉ | « 14 jours » (audit 05) → absent | Modèle de licence contournable en restant hors ligne | Moyenne | Règle métier à décider |
| LIC-02 | Licence | `max_users` et `max_devices` définis dans le cloud, jamais appliqués | `supabase/migrations/20261021_hub_telemetry_kpis.sql:16-17` ; aucune utilisation dans `apps/desktop` ni dans les fonctions SQL | CONFIRMÉ (recherche) | Limites d'offre → affichage seulement | Offres non contraignantes | Moyenne | Appliquer à l'enrôlement et à la création d'utilisateurs |
| LIC-03 | Licence | La lecture seule ne bloque que la création de factures, devis et avoirs | `invoice.actions.ts:115`, `quote.actions.ts:111`, `credit-note.actions.ts:114` | CONFIRMÉ | — | Clients, paiements et livre restent modifiables | Faible | — |
| LIC-04 | Licence | `enrollExistingTenant` sans appelant dans l'interface | Recherche des appels | CONFIRMÉ | — | Second poste impossible à rattacher | Moyenne | Écran, ou retrait |
| AUTH-01 | Session | `getSession` ne relit pas l'utilisateur en base : rôle figé dans le cookie (7 jours), pas de révocation | `lib/api/auth.ts:87-118` [M] ; seule `app/page.tsx:24-27` revérifie | CONFIRMÉ | Désactivation immédiate → différée | Un compte désactivé ou rétrogradé agit encore | Moyenne | Relire `users` (actif, rôle) dans `getSession` |
| API-01 | Backend | Listes personnalisables sans contrôle de rôle ni trace d'audit | `app/actions/custom-options.actions.ts` [H] | CONFIRMÉ | — | Un opérateur modifie des listes partagées sans trace | Faible | Droit administrateur et audit |
| API-02 | Backend | `enrollExistingTenant` sans garde d'initialisation ni session | `app/actions/setup.actions.ts:102-112` [M] | PARTIELLEMENT CONFIRMÉ | — | Dépend de l'authentification cloud | Moyenne | Garde d'initialisation |
| DEV-01 | CI | `npm test` (CI, job `verify`) inclut la suite d'isolation volontairement rouge : la publication serait bloquée | `.github/workflows/release.yml` [H] ; `vitest.config.ts:8` | INTERPRÉTATION (fondée sur des résultats historiques) | — | Aucune publication possible par la CI | Moyenne | Corriger F1 à F6, ou isoler la suite dans un job séparé assumé |
| DEV-02 | Paquet | Deux configurations electron-builder contradictoires (`oneClick`, `publish`) | `electron-builder.yml` [H] et `package.json` → `build` [M] | CONTRADICTOIRE | — | Comportement d'installation et de mise à jour imprévisible | Moyenne | Une seule source |
| DEV-03 | Paquet | Aucune signature de code | idem | CONFIRMÉ (absence) | — | SmartScreen ; confiance de la mise à jour | Moyenne | Certificat Authenticode |
| DEV-04 | Versions | Version 1.0.0 dans `package.json`, tag `v1.0.2` | `apps/desktop/package.json:3` ; `git tag` | CONTRADICTOIRE | — | Mise à jour automatique ambiguë | Faible | Aligner |
| DEV-05 | Tests | `npm test` n'exécute que `tests/unit/**` : intégration et sécurité jamais exécutées | `vitest.config.ts:8` [H] | CONFIRMÉ | — | Faux sentiment de couverture | Moyenne | Remettre en état ou retirer |
| DEV-06 | Dépendances | Avis de sécurité sur Next 16.4.3 et Electron 42.11.2 signalés le 18/11 | `CURRENT_STATE.md` §4 et §5.3 [N] | NON VÉRIFIÉ (historique) | — | — | NON ÉVALUABLE | Vérifier |
| DEV-07 | Poste | Dossier `standalone\` dans `%APPDATA%\Facturier`, non expliqué par le code actuel | Métadonnées ; `main/server.js:94-121` | NON VÉRIFIÉ | — | Espace disque ; confusion de version | Faible | Identifier l'origine |
| OPS-01 | Exploitation | Sauvegardes quotidiennes vérifiées, 7 conservées, avant chaque migration | `lib/backup.ts:38-150` [M] ; `migrations/index.ts:40-80` [M] | CONFIRMÉ (code) | — | — | Information | — |
| OPS-02 | Exploitation | **Aucune restauration dans l'application** | Recherche de « restore » : aucun résultat pertinent | ABSENT | Restauration guidée → aucune | Reprise après incident risquée, dépendante d'un technicien | **Élevée** | Écran de restauration (lot L6 de la mission 09) |
| OPS-03 | Exploitation | `docs/RUNBOOK.md` contredit le code (chemins, tables, secrets, WAL) | Voir [15](15-OPERATIONS-MAINTENANCE.md) §3 | CONTRADICTOIRE | — | Procédures dangereuses | Élevée | Réécrire le RUNBOOK |
| OPS-04 | Exploitation | Aucune rotation de `main.log` | `main/logging.js` [H] | PARTIELLEMENT CONFIRMÉ | — | Croissance du fichier | Faible | Rotation |
| GIT-01 | Dépôt | 172 fichiers modifiés et 150 non suivis, dont 4 migrations, 27 ADR, 67 tests et le Copilot | Empreinte `02-status-v2.txt` ; [16](16-GIT-PROJECT-HISTORY.md) | CONFIRMÉ | — | Perte possible de trois semaines de travail ; une construction depuis la CI les ignore | **Critique** (organisationnel) | Versionner sur une branche, après relecture |
| DOC-01 | Documentation | `docs/ARCHITECTURE.md` : lots de 50 (réalité : 200), « 43 ADR » (réalité : 97 fichiers), « `buildTenantFilter` interdit… » (faux), « secrets chiffrés par machine » (faux) | `ARCHITECTURE.md` §2-§4 ; `CloudSyncService.ts:25` ; `tenant.ts:62-64` ; `main/secrets.js` | CONTRADICTOIRE | — | Décisions prises sur une base fausse | Moyenne | Mettre à jour |
| DOC-02 | Documentation | `.antigravity` : PowerSync, Turbopack (réalité : `--webpack`), interfaces en `I` et `any` interdit (non respectés) | `.antigravity` ; `package.json` (scripts) | CONTRADICTOIRE | — | Consignes d'agents erronées | Moyenne | Mettre à jour |
| DOC-03 | Documentation | `PROJECT_BRIEF.md` et `CURRENT_STATE.md` (18/11) non suivis par Git et antérieurs aux missions 08 et 09 | `git status` | CONFIRMÉ | — | Mémoire du projet périmée | Faible | Mettre à jour et versionner |
| DOC-04 | Documentation | Rectification de l'analyse de la mission 09 (24/11) : les partages **sont** tracés au journal d'audit | `share.actions.ts:50, 209` [M] | CONFIRMÉ | — | — | Information | Corriger `01-analyse-360-desktop.md` |

## Constats détaillés ailleurs

- **SEC-01 à SEC-24** : voir [10](10-SECURITY-AUDIT.md) §2, avec fichier, lignes, origine, scénario, gravité et recommandation.
- **DAT-01 à DAT-11** : voir [08](08-DATABASE-AUDIT.md) §6.
- **UI-01 à UI-09** : voir [06](06-FRONTEND-AUDIT.md) §5.
- **PERF-01 à PERF-10** : voir [14](14-PERFORMANCE-SCALABILITY.md) §2.
- **INT-01 à INT-09** : voir [13](13-INTEGRATIONS-SYNC-AUDIT.md) §6.
- **DET-01 à DET-15** : voir [17](17-TECHNICAL-DEBT-RISKS.md).
