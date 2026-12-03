# 13 — Intégrations, synchronisation et cohérence des données

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).
>
> **Principe.** Un mécanisme n'est pas jugé opérationnel parce qu'il existe dans le code ou dans la documentation. **Aucune synchronisation réelle n'a été lancée ou observée pendant cet audit.**

## 1. PowerSync ou CloudSyncService : la contradiction tranchée par le code

| Source | Affirmation | Origine |
|---|---|---|
| `.antigravity` §1-§4 ; `AGENTS.md` (règle 2) | Synchronisation « via **PowerSync** » ; hard delete interdit « pour garantir la réplication PowerSync » | HEAD |
| `apps/desktop/.env.example`, `apps/web-hub/.env.example` | Variables `NEXT_PUBLIC_POWERSYNC_URL` et `POWERSYNC_URL` | LOCAL-MODIFIÉ / HEAD |
| `docs/archive/sync_rules.yaml` | Règles de synchronisation PowerSync (archivées) | HEAD |
| `apps/web-hub/src/app/admin/settings/page.tsx` | Mention de PowerSync dans les paramètres du Hub | HEAD |
| ADR-0038 (`0038-retrait-powersync-consolidation-cloudsyncservice.md`) | **Retrait de PowerSync**, consolidation sur `CloudSyncService` | HEAD |
| `docs/ARCHITECTURE.md` §3, `PROJECT_BRIEF.md` §2 | `CloudSyncService` ; PowerSync écarté | HEAD / NON-SUIVI |
| **Code** | Aucun import de PowerSync dans `apps/`, `packages/` ou `supabase/`. Seule mention : un commentaire dans `lib/auth/supabaseSession.ts:29` (« remplace l'ancien SupabaseConnector lié au moteur PowerSync ») | Recherche de « powersync » dans le code |

**Conclusion [SYN-01].** Le seul mécanisme de synchronisation implémenté est **`apps/desktop/lib/sync/CloudSyncService.ts`**, un service maison qui utilise `@supabase/supabase-js`.
- Code : CONFIRMÉ.
- Documentation : **CONTRADICTOIRE**. `.antigravity`, `AGENTS.md` et les deux `.env.example` sont obsolètes.
- Le rôle `powersync` encore présent en production (rapport du 18/11, `CURRENT_STATE.md` §5.1) est NON VÉRIFIÉ.

## 2. Architecture de référence : les dix points demandés

| # | Point | Observation | Statut |
|---|---|---|---|
| 1 | **Appareil lié à une seule entreprise** | Une base SQLite par poste (`%APPDATA%\Facturier\data`), une seule ligne `settings`, un `device_id` (`sync_meta`). Le tenant local est **ré-étiqueté** sur celui du compte cloud lors de la première synchronisation (`reconcileLocalTenantId`) | CONFIRMÉ (code) |
| 2 | **Plusieurs installations pour une même entreprise** | Prévu par `enrollExistingTenant` et `EnrollmentService`, mais **sans écran** (UI-03). Numérotation locale non synchronisée : les collisions sont **détectées et mises de côté** dans `sync_conflicts`, sans être résolues (décision D1 ouverte). Livre, stock et listes non partagés | PARTIELLEMENT IMPLÉMENTÉ ; non opérationnel |
| 3 | **Stockage local** | SQLite WAL, migrations, sauvegardes : voir [08](08-DATABASE-AUDIT.md) | CONFIRMÉ |
| 4 | **Stockage cloud** | Supabase Postgres : 22 tables métier et Hub, d'après les migrations. Schéma réel du projet NON VÉRIFIÉ | PARTIELLEMENT CONFIRMÉ |
| 5 | **Synchronisation réelle** | **Désactivée par défaut** (`cloud-sync.json` absent, donc `false`). Absent aussi de la base installée d'après les métadonnées de `%APPDATA%\Facturier`. Quand elle est activée : toutes les 5 min, envoi puis réception | Implémentée ; **jamais observée** dans cet audit |
| 6 | **Identité et tenant** | Le serveur vérifie le jeton (`sb.auth.getUser`, `CloudSyncService.ts:270`) ; tenant et rôle lus dans `profiles` ; super-administrateur refusé (l.285-288). **Mais** la session locale issue de la connexion cloud ne vérifie pas de jeton (F1) | PARTIELLEMENT CONFIRMÉ |
| 7 | **Isolation RLS** | Politiques `tenant_isolation_*` et `private.current_tenant_id()` présentes dans les migrations. Branche F3 non intégrée pour `profiles`, `platform_admins` et `attach_member` | Présence CONFIRMÉE ; efficacité NON VÉRIFIÉE |
| 8 | **Licence et limites** | Statut de licence reçu pendant la synchronisation et mis en cache (`sync_meta`) ; **actif par défaut** ; 7 jours de grâce. `max_users` et `max_devices` **jamais appliqués** ([LIC-02](21-EVIDENCE-REGISTER.md)). Restriction limitée à la création de factures, devis et avoirs | PARTIELLEMENT IMPLÉMENTÉ |
| 9 | **Durée hors connexion** | **Aucune limite.** `license:last_checked_at` est écrit (`license.ts:60`) mais jamais lu | ABSENT ([LIC-01](21-EVIDENCE-REGISTER.md)) |
| 10 | **Conflits, doublons, suppressions, reprises** | Voir le §4 | Voir le §4 |

## 3. Flux de synchronisation (observé dans le code)

```mermaid
sequenceDiagram
  participant R as cloud-sync-runner (renderer)
  participant SB as supabase-js (renderer)
  participant A as runCloudSync (Server Action)
  participant S as CloudSyncService (serveur)
  participant L as SQLite local
  participant C as Supabase (RLS)
  R->>R: 8 s après le montage, puis toutes les 5 min
  R->>SB: getSession() → access_token
  R->>A: runCloudSync(token, {force})
  A->>A: isCloudSyncEnabled() ? sinon « skipped: disabled »
  A->>A: verrou + délai minimal de 60 s ; getSession() locale
  A->>S: syncWithCloud(token)
  S->>C: auth.getUser(token) ; profiles(tenant_id, role)
  S->>L: reconcileLocalTenantId(tenant cloud)
  S->>C: mesure de la dérive d'horloge (avertissement au-delà de 120 s)
  S->>C: processPendingMembers (création des comptes cloud en attente)
  S->>C: PUSH tables parentes, puis tables enfants (upsert, lots de 200)
  S->>C: PUSH tombstones (DELETE distant hors documents comptables)
  C-->>S: PULL par table, curseur (server_updated_at, id), pages de 1 000
  S->>L: application LWW sur updated_at ; collisions de numéro → sync_conflicts
  S->>C: canal Hub : annonces, tenant_flags → hub_cache
  S->>C: télémétrie (sendSyncTelemetry)
  S-->>A: SyncReport {pushed, pulled, deleted, skipped, errors}
```

**Sources** : `components/cloud-sync-runner.tsx:10,64,127-129` ; `app/actions/sync.actions.ts:39-101` ; `lib/sync/CloudSyncService.ts:812-900` (ordre des étapes), `269-345`, `411-540`, `545-716`.

**Tables synchronisées** (`lib/sync/localSchema.ts:19-29`) : `settings` (vers `tenant_settings`), `clients`, `services`, `quotes`, `quote_items`, `invoices`, `invoice_items`, `payments`, `credit_notes`, `credit_note_items`, `audit_logs`.

**Jamais synchronisées** : `users` (les comptes cloud passent par `pending_cloud_members` et `profiles`), `ledger_entries`, `stock_movements`, `custom_select_options`, `sequences`, `sync_*`, `hub_cache` ([SYN-02](21-EVIDENCE-REGISTER.md)).

**Colonnes locales exclues de l'envoi** (`CloudSyncService.ts:421-431`) :
- `nif` et `rccm` des clients ;
- le stock et les taxes par article des services ;
- `deletedAt` et `serviceId` des lignes de documents ;
- le logo des paramètres.

**Données sensibles envoyées.** Les colonnes SMTP de `settings`, **dont `smtpPass`**, ne sont **pas** exclues. Historique : le 18/11, l'envoi de `settings` échouait sur la colonne `smtp_host`, absente du cloud (`CURRENT_STATE.md` §5.3). Si ces colonnes existaient dans le cloud, le mot de passe SMTP y serait copié en clair ([SYN-09](21-EVIDENCE-REGISTER.md)). Statut : SUPPOSITION sur le schéma distant.

## 4. Cohérence des données

| Sujet | Mécanisme | Fichier | Statut |
|---|---|---|---|
| **Source de vérité** | Le poste pour ses données ; le cloud réconcilie par « le dernier écrit l'emporte » | — | CONFIRMÉ |
| **Identifiants** | UUID générés côté client : 41 appels à `randomUUID()` dans `app/` et `lib/` | Actions et services | CONFIRMÉ |
| **Détection des modifications** | `updated_at > synced_at`, mis à jour par des déclencheurs SQLite (`localSchema.ts:91-128`) | — | CONFIRMÉ |
| **Ordre** | Tables parentes puis enfants (`Promise.allSettled` par groupe) | `CloudSyncService.ts:~855-875` | CONFIRMÉ |
| **Conflits de contenu** | LWW sur `updated_at`, en local (`l.584-590`) et côté serveur (déclencheur `sync_lww_guard`, migration du 28/10). Dérive d'horloge mesurée et seulement signalée | — | CONFIRMÉ (code) ; efficacité NON VÉRIFIÉE |
| **Conflits de numéro** | Code `23505` à l'envoi ou numéro déjà présent à la réception : enregistrés dans `sync_conflicts`, **ni importés ni renumérotés**. Rejouables une fois marqués résolus (`replayResolvedPullConflicts`). **Aucun écran d'arbitrage** : `listOpenSyncConflicts` et `markSyncConflictResolved` n'ont pas d'appelant dans l'interface (décision D4) | `l.170-215`, `618-660` | CONFIRMÉ [LOCAL-MODIFIÉ] |
| **Doublons de clients et services** | À la réception, une fiche distante de même nom (sans tenir compte de la casse) **prend l'identifiant de la fiche locale** (`l.571-582`) : fusion implicite de deux fiches homonymes | — | CONFIRMÉ ([SYN-08](21-EVIDENCE-REGISTER.md)) |
| **Suppressions** | Suppression logique (`deletedAt`) synchronisée comme une modification. Suppressions physiques locales captées par déclencheur dans `sync_tombstones`. Pour les documents comptables, la suppression distante est **refusée** et notée `tombstone_blocked`. Pour les clients et services, **`DELETE` physique distant** | `l.498-540` | CONFIRMÉ ([SYN-07](21-EVIDENCE-REGISTER.md)) |
| **Reprises après échec** | Ligne en échec mise en quarantaine dans `sync_failures`, abandonnée après 5 tentatives (`l.106-125`, `452`). Délais : 30 s par requête, 5 min au total | — | CONFIRMÉ |
| **Concurrence** | Verrou global dans l'action et dans le service ; délai minimal de 60 s | `sync.actions.ts`, `CloudSyncService.ts:764-800` | CONFIRMÉ |
| **Pannes** | Échec d'étape enregistré dans `report.errors` ; aucune annulation des envois partiels. Les envois sont idempotents (`upsert`) | — | CONFIRMÉ |
| **Isolation entre tenants** | `checkTenantIsolation()` compte les lignes sans tenant, puis le ré-étiquetage s'applique | `l.245-268`, `416-418` | CONFIRMÉ |

### Code de `main` et copie locale

Dans `HEAD`, `CloudSyncService.ts` ne contient **aucune** référence à `sync_conflicts` (0 occurrence). La version non destructive (ADR-0089, mission 06) **n'existe que dans la copie de travail** [LOCAL-MODIFIÉ].
- Historique : selon l'audit 05, cité par `CURRENT_STATE.md` §3.2, le code destructeur retiré par la mission 06 « n'avait jamais été commité ».
- Le comportement exact du code commité n'a pas été relu en détail : statut PARTIELLEMENT CONFIRMÉ ([SYN-05](21-EVIDENCE-REGISTER.md)).

## 5. Collision de numéros entre deux postes

```mermaid
sequenceDiagram
  participant P1 as Poste 1 (sequences locales)
  participant C as Supabase UNIQUE(tenant_id, number)
  participant P2 as Poste 2 (sequences locales)
  P1->>P1: émet FAC-070/GM/2026
  P2->>P2: émet FAC-070/GM/2026 (même compteur local)
  P1->>C: upsert OK
  P2->>C: upsert → erreur 23505
  P2->>P2: sync_conflicts (push_number_collision), ligne retenue localement
  C-->>P1: pull : P1 ne reçoit jamais la facture de P2
  Note over P2: aucun écran d'arbitrage ; la règle de numérotation entre postes (D1) n'est pas décidée
```

**Interprétation.** Le **multi-postes n'est pas opérationnel** pour une même entreprise. Le préfixe par poste (`FACTURIER_DEVICE_PREFIX`, ADR-0018) l'atténuerait, mais il se règle par variable d'environnement, sans écran.

## 6. Autres intégrations

| ID | Intégration | Initiateur → destinataire | Fichiers | Protocole et authentification | Erreurs et reprises | État |
|---|---|---|---|---|---|---|
| INT-01 | Connexion cloud | Renderer → Supabase Auth | `lib/auth/supabaseSession.ts`, `login-client.tsx` | HTTPS, clé anon, `persistSession` | Messages à l'écran | Implémentée ; conditionnée au réglage Cloud |
| INT-02 | Canal Hub (annonces, drapeaux) | Serveur → Supabase | `CloudSyncService.ts:716-760`, `lib/api/hub-cache.ts`, `hub.actions.ts` | Jeton utilisateur | Échec absorbé | Dépend de la synchronisation |
| INT-03 | E-mail SMTP | Serveur → serveur SMTP de l'entreprise | `lib/services/SmtpMailer.ts`, `share.actions.ts` | **Client SMTP écrit à la main** (TLS ou STARTTLS) ; `nodemailer` chargé par `eval("require")` s'il est présent, ce qui n'est pas le cas | Message d'erreur ; test de connexion dans les paramètres | Implémentée ; robustesse NON VÉRIFIÉE |
| INT-04 | WhatsApp | Electron → WhatsApp Web | `main/ipc.js:444+` (partition `persist:facturier-whatsapp`) | Le message est copié dans le presse-papiers et le PDF enregistré dans `Documents\Facturier\Partages` ; l'utilisateur les joint lui-même | — | Implémentée |
| INT-05 | Copilot IA | Serveur → Gemini / OpenAI | `ai-copilot.actions.ts:1082-1260` | HTTPS, clé d'API (Gemini : clé dans l'URL) | Délai d'attente, messages explicites | Implémentée ; aucune clé dans l'installeur (historique, mission 09) |
| INT-06 | Mises à jour | Electron → GitHub Releases | `main/updater.js` | HTTPS, electron-updater | Journalisées dans `main.log` | Configuration contradictoire ([DEV-02](21-EVIDENCE-REGISTER.md)) ; publication jamais vérifiée |
| INT-07 | Télémétrie | Serveur → Supabase | `lib/sync/TelemetryReporter.ts` | Jeton utilisateur | Échec ignoré | Dépend de la synchronisation |
| INT-08 | Excel et PDF | Local | `lib/utils/excel-export.ts`, IPC PDF | — | — | Implémentée |
| INT-09 | Paiement en ligne, SMS, webhooks | — | — | — | — | **ABSENT** (aucun code trouvé) |
