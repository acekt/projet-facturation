# 04 — Groupes cohérents d'intégration et dépendances

> **Préparation documentaire, en lecture seule.** Les dépendances d'import ont été calculées sur le contenu réel des fichiers : contenu du 17/11 pour la série S, contenu actuel pour la série C. Les dépendances de signature entre fichiers suivis (une fonction dont les paramètres ont changé, par exemple) **ne sont pas détectables statiquement de façon sûre** : elles seront contrôlées par le typecheck de chaque groupe.

## 1. Principe : deux séries, sans mélange d'origine

Le travail existant se compose de deux couches superposées.

1. **Série S, le socle préexistant** (groupes V01 à V06). C'est l'état **exact** de la copie de travail au 17/11 à 02:46, tiré de la photographie vérifiée.
   - Il ne contient aucune écriture de Claude.
   - Son auteur n'est pas déterminé.
2. **Série C, le travail de mission de Claude Code** (groupes V07 à V17). C'est le **contenu actuel**, regroupé par domaine fonctionnel. Pour les 57 fichiers mixtes, la série C n'apporte que la différence entre le 17/11 et aujourd'hui.

Les 57 fichiers mixtes figurent donc **deux fois** : leur état du 17/11 dans S, leur état actuel dans C. Les 346 entrées sont toutes affectées à au moins un groupe.

**Pourquoi des groupes par domaine, et non par mission ?** De nombreux fichiers ont été retouchés par plusieurs missions. Par exemple, `InvoiceRepository.ts` l'a été par M06, M08, puis les lots 4 et 5 de M09. Les états intermédiaires de ces fichiers ne sont pas tous conservés. Un découpage strict par mission obligerait à recréer des états intermédiaires jamais testés : ce serait introduire du code nouveau. Le découpage par domaine utilise uniquement des contenus réels, à savoir l'état du 17/11 et l'état actuel.

## 2. Vue d'ensemble

| Groupe | Série | Objectif | Fichiers | Dépend de | Risque | Ordre |
|---|---|---|---:|---|---|---:|
| V01 | S | Fondations au 17/11 : actions, dépôts, services, magasin, migrations 0010 (modifiée) et 0011, configuration, `packages/*` | 69 | — | Élevé | 1 |
| V02 | S | Copilot au 17/11, avec ses ADR 0083, 0085 et 0086 | 6 | V01 (`lib/env.ts`) | **Élevé (F6)** | 2 |
| V03 | S | Interface au 17/11 : pages, éditeurs, assistant de configuration, tableaux, A4 | 80 | V01, V02 (les éditeurs importent le Copilot) | Moyen | 3 |
| V04 | S | Tests au 17/11 | 21 | V01 à V03 | Faible | 4 |
| V05 | S | ADR 0070 à 0082 et 0084 | 14 | — | Faible | 5 |
| V06 | S | Scripts de maintenance et de données (`seed-history-4years`, `clean-db-anomalies`, `deduplicate-database`, `generate-logo-constant`) | 4 | V01 (scripts npm) | **Élevé : données réelles, écriture en base** | 6 (**décision D-05**) |
| V07 | C | Migrations locales 0012 à 0014, registre et types partagés | 5 | V01 (0011) | **Élevé : schéma** | 7 |
| V08 | C | Intégrité et sauvegardes (M06) | 16 | V07 | Élevé | 8 |
| V09 | C | Processus Electron, démarrage, paquet (M06, M08) | 13 | V08 | Élevé | 9 |
| V10 | C | Synchronisation Cloud et session Supabase (M06, ADR-0088, ADR-0092) | 16 | V07 (0012), V08 (`fake-supabase`) | **Élevé** | 10 |
| V11 | C | Navigation, session, droits (ADR-0088, M09 L1 et L4) | 14 | V02, V03, V10 | **Élevé : sécurité** | 11 |
| V12 | C | Métier : stock, livre, factures, paiements, avoirs, devis, numérotation, visibilité (M08, M09) | 72 | V07, V11 (`permissions.ts`) | Élevé | 12 |
| V13 | C | Base de démonstration (M08) | 5 | V07, V12 | **Élevé : entreprise réelle** | 13 (**décision D-04**) |
| V14 | C | Outillage d'audit : harnais 08, banc 05, scripts | 34 | V02, V12 | Faible | 14 (**décision D-11**) |
| V15 | C | Tests de sécurité multi-tenant F1 à F6 (M03), volontairement rouges | 2 | V02, V10 | **Élevé : CI rouge, conflit F3** | 15 (**décisions D-07 et D-08**) |
| V16 | C | Documentation : passation, missions 08 et 09, audit 360, et la présente mission | 31 (+13) | — | Faible | 16 (**décision D-10**) |
| V17 | — | `apps/desktop/AGENTS.md` (généré) | 1 | — | Faible | 17 (**décision D-09**) |

Les listes exactes de fichiers se trouvent dans [08](08-PROPOSED-COMMIT-PLAN.md) ; l'affectation fichier par fichier, dans [02](02-MODIFIED-FILES-INVENTORY.md).

```mermaid
flowchart LR
  V01[V01 Fondations 17/11] --> V02[V02 Copilot 17/11]
  V01 --> V03[V03 Interface 17/11]
  V02 --> V03
  V03 --> V04[V04 Tests 17/11]
  V01 -. scripts npm .-> V06[V06 Scripts données]
  V04 --> V07[V07 Migrations 0012-0014]
  V07 --> V08[V08 Intégrité]
  V08 --> V09[V09 Electron / paquet]
  V07 --> V10[V10 Synchronisation]
  V08 --> V10
  V10 --> V11[V11 Session / droits]
  V11 --> V12[V12 Métier]
  V12 --> V13[V13 Démo]
  V12 --> V14[V14 Outillage audit]
  V10 --> V15[V15 Tests F1-F6]
  V12 --> V16[V16 Documentation]
```

**Contrôle automatique effectué.** Pour chaque fichier, on a vérifié que tout import d'un fichier non suivi de l'inventaire vise un fichier du même groupe ou d'un groupe antérieur. Résultat : **0 dépendance vers un groupe postérieur**.

## 3. Analyse par domaine (groupes A à G demandés)

### Groupe A : base de données locale

| Élément | Constat |
|---|---|
| Migrations | `0011_smtp_from_email` (**préexistante**, non suivie, ajout de `settings.smtpFromEmail`) ; `0012_sync_conflicts` (M06) ; `0013_settings_tenant_id` (M08, ADR-0091) ; `0014_normalize_document_statuses` (M09 L2, ADR-0096) |
| Registre | `lib/db/migrations/index.ts` importe **les quatre** (lignes 15 à 18 et 31 à 34). HEAD s'arrête à 0010 ; l'état du 17/11 ajoute 0011 ; l'état actuel ajoute 0012 à 0014 et la sauvegarde préalable à chaque migration (M06) |
| Mécanisme | `PRAGMA user_version` : application des migrations `version > user_version`, dans l'ordre, chacune précédée d'une sauvegarde `VACUUM INTO` (`index.ts:84-114`) |
| Code dépendant | `CloudSyncService.ts` importe `0012` ; `m08-018-settings-tenant.test.ts` importe `0013` ; `m09-lot2-cycle-commercial.test.ts` importe `0014`. Les statuts en majuscules produits par 0014 sont attendus par le code du lot 2 (`lib/constants.ts`, `quote-validity.ts`, services) |
| **Risque de divergence** | 1) **`0010_high_load_indexes.ts` a été modifiée après sa publication** (2 index ajoutés, préexistant) : les bases déjà en version 10 ne les recevront jamais (décision D-06). 2) Une base passée en version 14 (vraisemblablement la base installée, d'après les rapports de mission, NON VÉRIFIÉ) ouverte avec un build de HEAD (version 10) ne serait pas rétrogradée : schéma plus récent que le code |
| Conclusion | **0011, 0012, 0013, 0014 et `index.ts` forment un bloc indissociable.** 0011 est dans V01, avec `index.ts` au 17/11 ; 0012 à 0014 et `index.ts` actuel sont dans V07. Aucune migration ne doit être omise ni renumérotée |

### Groupe B : isolation multi-tenant

| Mécanisme | Où il est | État |
|---|---|---|
| `buildTenantFilter` (F4) et `resolveActiveTenantId` (F5) | `lib/api/tenant.ts`, **identique à HEAD** | Défauts **présents** ; aucun correctif nulle part |
| Rattachement du tenant pendant la synchronisation (F2) | `CloudSyncService.ts` (`reconcileLocalTenantId`, l. 344 et 947 ; ré-étiquetage des lignes sans tenant, l. 417), fichier mixte | Défaut **présent**, sans correctif |
| `settings.tenant_id` | Migration 0013 (M08-018), série C | Présent localement, non versionné |
| Politiques RLS Supabase F3 | **Branche `security/f3-rls-platform-admins` seulement** (3 migrations SQL, voir [06](06-WORKTREE-AND-BRANCH-ANALYSIS.md)) | Correctif présent **dans un autre worktree**, non intégré |
| Tests F1 à F6 | `tenant-isolation-hardening.test.ts` (desktop, non suivi) ; `tenant_isolation_rls.test.sql` (pgTAP, non suivi ; **une autre version** existe sur la branche F3) | Écrits, non versionnés sur `main` |

### Groupe C : synchronisation Cloud

- **Fichiers** (V10) : `CloudSyncService.ts`, `cloud-sync-runner.tsx`, `sync.actions.ts`, `setup.actions.ts`, `cloud-preference.actions.ts`, `cloudSyncPreference.ts`, `CloudSyncSettingsCard.tsx`, `settings.tsx`, `supabaseSession.ts`, ainsi que 6 tests et l'ADR-0092.
- **Dépendances** :
  - la migration 0012 (table `sync_conflicts`) ;
  - `tests/helpers/fake-supabase.ts` (V08) ;
  - `supabaseSession.ts` importe `cloud-preference.actions.ts`.
- **Ce que contiennent ces fichiers** : quarantaine (`sync_failures`), conflits (`sync_conflicts`), tombstones, réception paginée, curseur composite, désactivation par défaut et réglage par poste.
- **Ce qui n'est pas établi** : le fonctionnement réel. Aucun test n'a été exécuté après le 24/11, et aucun environnement Supabase réel n'a été visé (audit 360, [11](../audit-360/11-TESTING-QUALITY-AUDIT.md) §3). La présence des fichiers ne prouve pas que la synchronisation fonctionne.
- **PowerSync** n'est utilisé nulle part dans le code (SYN-01). La clé `NEXT_PUBLIC_POWERSYNC_URL` de `.env.example` (V01) est un reste.

### Groupe D : Copilot

| Élément | Fichier | Origine |
|---|---|---|
| Actions serveur (dont les appels Gemini et OpenAI) | `app/actions/ai-copilot.actions.ts` (56,7 Ko) | Préexistant |
| Interface | `components/ai/FacturierCopilotDrawer.tsx` | Préexistant |
| Configuration | `lib/env.ts` (V01) ; clés `GEMINI_*` et `OPENAI_API_KEY` dans `.env.example` (valeurs factices) | Préexistant |
| Test | `tests/unit/ai-copilot.test.tsx` | Préexistant |
| ADR | 0083, 0085, 0086 | Préexistant |
| Points d'entrée | `protected-app-shell.tsx` importe le panneau ; `invoice-editor.tsx` et `quote-editor.tsx` importent les actions | Mixtes |

- **Conséquence** : le Copilot est une **dépendance de construction** de l'interface. Il ne peut pas être écarté sans modifier le code.
- **Sécurité** :
  - le défaut F6 (SEC-05) est **présent** : sans session, le Copilot utilise le contexte du premier utilisateur actif (`ai-copilot.actions.ts:130-142`) ;
  - la clé Gemini est passée dans l'URL (SEC-18) ;
  - des données métier sont envoyées à un tiers.

  Voir la décision D-03.

### Groupe E : sécurité et authentification

| Problème | Correctif présent ? | Où ? | Intégré à la copie principale ? |
|---|---|---|---|
| **F1** : `syncSupabaseSession` fait confiance au rôle envoyé par l'écran (SEC-01) | **Non** | `auth.actions.ts:468` et suivantes (le rôle vient de `supabaseUser.role`, l. 477) | Défaut présent dans la copie locale (fichier mixte) |
| **F2** : réattribution du tenant pendant la synchronisation (SEC-02) | Non | `CloudSyncService.ts`, `lib/api/tenant.ts` | Défaut présent |
| **F3** : Hub, super-administrateurs, MFA, `attach_member` (SEC-13, SEC-14) | **Oui** | Branche `security/f3-rls-platform-admins` (`a153637`, poussée) | **Non** |
| **F4** : tenant absent → filtre vide (SEC-03) | Non | `lib/api/tenant.ts:58-70`, identique à HEAD | Défaut présent |
| **F5** : repli sur le tenant du premier administrateur (SEC-04) | Non | `lib/api/tenant.ts:39-46`, identique à HEAD | Défaut présent |
| **F6** : Copilot sans session (SEC-05) | Non | `ai-copilot.actions.ts:130-142` | Défaut présent (fichier non suivi) |
| **`smtpPass`** renvoyé à toute session (SEC-06) | Non | `settings.actions.ts:20, 78` (`SELECT *`), identique à HEAD | Défaut présent |
| **Révocation des sessions** (AUTH-01) | Non | `lib/api/auth.ts` : `getSession` ne relit pas `users` | Défaut présent. Le lot 1 de M09 a ajouté un **délai d'inactivité** (`session-activity.ts`, `session-idle-guard.tsx`), qui n'est pas une révocation |

**Aucun de ces problèmes n'a été corrigé pendant cette mission.**

### Groupe F : tests et validation

La correspondance détaillée entre corrections et tests se trouve dans [05](05-MIGRATIONS-AND-TESTS-MAPPING.md). Statuts possibles :

- **écrit** : présent dans la copie locale ;
- **versionné** : aucun test des missions ne l'est ;
- **exécuté historiquement** : dernière exécution ciblée le 24/11, dernière exécution complète le 18/11 ;
- **non exécuté** : intégration, sécurité et E2E du desktop ;
- **absent** : restauration de sauvegarde, F1 à F6 corrigés.

### Groupe G : documentation et ADR

| Ensemble | Fichiers | Origine | Cohérence avec le code |
|---|---|---|---|
| ADR 0070 à 0086 | 17, non suivies | Préexistant | Non vérifiée ligne à ligne. L'ADR-0072 contient une adresse e-mail personnelle (D-04) |
| ADR 0087 | **Absente de `main`** ; présente seulement sur la branche F3 | M04 | Trou de numérotation sur `main` tant que F3 n'est pas intégrée |
| ADR 0088 à 0097 | 10, non suivies | Claude Code (M06, M08, M09) | Cohérentes avec le code local (audit 360) |
| Rapports de missions | `docs/audits/{performance,integrity,mission-08,mission-09-analyse-360}` | Claude Code | Sources internes. Leurs résultats sont historiques |
| Passation | `PROJECT_BRIEF.md`, `CURRENT_STATE.md`, `LAST_SESSION.md` | Claude Code (18/11) | **Partiellement périmés** : ils décrivent l'état du 18/11 |
| Documents devenus obsolètes ou contradictoires (déjà suivis, **non modifiés**) | `docs/RUNBOOK.md` (OPS-03), `.antigravity` et `AGENTS.md` racine (PowerSync, SYN-01), `docs/ARCHITECTURE.md` | — | À mettre à jour plus tard (R-09, R-19) |

## 4. Dépendances critiques

1. **Copilot → interface** : les éditeurs et le cadre de l'application importent le Copilot. On ne peut pas versionner l'interface sans le Copilot, ni retirer le Copilot sans modifier le code.
2. **Migrations 0011 à 0014 et `index.ts`** forment un bloc. 0012 est en plus importée par la synchronisation.
3. **`lib/permissions.ts`** (V11) est importé par 8 fichiers de V12.
4. **`session-activity.ts`** (V11) est importé par `auth.actions.ts`, `lib/api/auth.ts` et `lib/db.ts`.
5. **`cloud-preference.actions.ts` et `cloudSyncPreference.ts`** (V10) sont importés par la session Supabase, la configuration initiale et la suite de sécurité (V15).
6. **`quote-validity.ts`** est importé par les dépôts et les services de devis et de factures (V12).
7. **`package.json`** (racine et desktop, V01) déclare le script `seed:4years` vers `scripts/seed-history-4years.ts` (V06). Écarter V06 laisserait une commande orpheline, sans casser la construction.
