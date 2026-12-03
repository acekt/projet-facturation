# 12 — Spécification RBAC cible consolidée (après arbitrage du 03/12/2026)

> **Spécification, sans mise en œuvre.** Elle intègre les décisions de principe et les ajustements de l'utilisateur, ainsi que les réponses documentées aux cinq points à clarifier. **Aucune modification de code, de permission, de rôle, de migration ou de base n'est autorisée à ce stade.** Les documents 00 à 11 ne sont pas modifiés ; en cas d'écart, le présent document les remplace.
>
> Chemins desktop relatifs à `apps/desktop/`. NV = non vérifié.

## 1. Décisions actées

| # | Décision | Conséquence pour la spécification |
|---:|---|---|
| A1 | Desktop : deux rôles métier, `admin` et `user` (libellé « Opérateur ») | Valeur `user` conservée ; aucune migration de valeur |
| A2 | Pas de troisième rôle d'entreprise | Le modèle alternatif (capacités optionnelles) reste en réserve |
| A3 | Super-administrateur du Hub distinct, avec une source de vérité dédiée (orientation F3) | `private.platform_admins` ; plus de liste d'e-mails, de claim JWT ni de `profiles.role` pour la plateforme |
| A4 | `lib/permissions.ts` devient le référentiel central | Toute décision de droit métier y est nommée |
| A5 | Autorisations appliquées côté serveur | L'interface ne fait qu'afficher ou masquer, en appelant les mêmes règles |
| A6 | Aucun privilège conservé après désactivation ou rétrogradation | L'utilisateur est relu à chaque action serveur |
| A7 | Aucun retrait sans vérification des usages et des données persistantes | Le retrait des alias est conditionné au §2.4 |
| Ajust. | Pas de lecture des secrets ; contre-passation plutôt que suppression ; alias examinés avant retrait ; règles de propriété conservées ; permissions Cloud séparées ; Copilot authentifié et activé explicitement | §3 à §6 |

## 2. Réponses aux cinq points à clarifier

### 2.1 Qui peut gérer les listes personnalisables ?

**Ce qui existe.** Quatre listes, identifiées par un `groupKey` libre (aucune liste autorisée côté serveur) :

| `groupKey` | Usage | Nature |
|---|---|---|
| `payment_method` | Modes de paiement (encaissements) | Référentiel **comptable** |
| `credit_note_reason` | Motifs d'avoir | Référentiel **comptable** |
| `service_category` | Catégories du catalogue | Référentiel du **catalogue** (déjà réservé à l'administrateur) |
| `stock_unit` | Unités de stock | Référentiel du **catalogue** et du stock |

Aujourd'hui, l'ajout et le masquage n'exigent qu'une session (`custom-options.actions.ts:72, 138`).

**Proposition, à confirmer (BD-01).**
- **Administrateur seulement** pour ajouter, renommer ou masquer, dans les quatre listes. C'est cohérent avec `manageCatalog` et avec le caractère comptable des deux premières.
- L'opérateur **choisit** parmi les valeurs existantes.
- Le serveur n'accepte que les quatre `groupKey` connus.
- Chaque modification est journalisée.

### 2.2 L'opérateur accède-t-il au Copilot quand l'administrateur l'a activé ?

**Ce qui existe.**
- **Aucun mécanisme d'activation.** Le « statut » du Copilot est la seule présence d'une clé d'IA (`getCopilotStatusAction`, `ai-copilot.actions.ts:197-216`), et cette action n'exige pas de session.
- Le Copilot lit les données de l'entreprise et les envoie au fournisseur d'IA.
- L'opérateur voit déjà tous les documents de l'équipe (ADR-0097), mais son tableau de bord est restreint (`MetricsRepository`). Le Copilot pourrait donc lui révéler des indicateurs que son tableau de bord ne montre pas.

**Proposition, à confirmer (BD-02).** Deux réglages, tenus par l'administrateur :
1. **« Copilot activé pour l'entreprise »** : désactivé par défaut ;
2. **« Ouvert aux opérateurs »** : désactivé par défaut.

L'accès exige toujours une session valide. Pour un opérateur, le contexte du Copilot doit appliquer **le même périmètre** que ses écrans. Le pseudo-contexte `system-copilot` disparaît.

### 2.3 Quelle règle pour modifier et annuler les écritures comptables ?

**Ce qui existe.**
- **Aucune modification** d'écriture : seules la création et la suppression existent.
- La suppression est **logique** et limitée aux écritures **manuelles** : par l'administrateur, ou par l'opérateur sur ses propres écritures (`ledger.actions.ts:133-150`).
- Les écritures liées à une facture ou à un paiement ne se suppriment pas depuis le livre.
- L'annulation d'un paiement **efface logiquement** l'écriture liée (`payment.actions.ts:185`). Le remboursement d'un avoir crée une écriture de sortie.

**Proposition, à valider avec l'expert-comptable (BD-03).**

| Règle | Contenu |
|---|---|
| R-L1 Immuabilité | Une écriture enregistrée ne se modifie pas : ni montant, ni date, ni type, ni sens. Une faute se corrige par **contre-passation** |
| R-L2 Contre-passation | Opération `reverseLedgerEntry` : crée une écriture **inverse** (même montant, sens opposé, date du jour), liée à l'originale (`reversesEntryId`), avec un **motif obligatoire**. L'originale est marquée « contre-passée », sans être effacée. Une écriture ne se contre-passe qu'une fois |
| R-L3 Qui contre-passe une écriture manuelle | L'administrateur, pour toute écriture ; l'opérateur, pour **ses** écritures uniquement. **Point à décider** : délai, par exemple même journée ou période non clôturée |
| R-L4 Écritures liées | Jamais contre-passées depuis le livre : elles le sont **par le document**. L'annulation d'un paiement (administrateur) produit une contre-passation au lieu d'un effacement |
| R-L5 Champs non comptables | Libellé et justificatif : correction par l'auteur ou l'administrateur, tracée au journal (**à décider**) |
| R-L6 Suppression | Plus de suppression d'écriture en usage normal. La suppression logique actuelle disparaît au profit de R-L2 |

C'est un **changement de comportement**. Il suppose une évolution du schéma (lien entre écritures et statut de contre-passation), qui fera l'objet d'une migration dans un lot autorisé.

### 2.4 Les valeurs `user` sont-elles les seules utilisées dans les données persistantes ?

| Support | Ce que garantit le code | Vérification sur les données |
|---|---|---|
| SQLite `users.role` | Contrainte `CHECK(role IN ('admin','user'))` (`0001_initial_schema.ts:166`) ; toutes les voies d'écriture n'écrivent que `admin` ou `user` (Zod, installation, rattachement, connexion Cloud, scripts de jeu de données) | **NV** : la table est créée par `CREATE TABLE IF NOT EXISTS`. Une base **antérieure** au système de migrations a pu conserver une table sans contrainte. La base installée existe depuis au moins septembre 2026 |
| SQLite `pending_cloud_members.role` | Pas de contrainte ; valeur issue de `createUser` (Zod `admin`/`user`) | NV |
| Cookie de session | Copie de `users.role` | — |
| Supabase `profiles.role` | Contrainte permissive (six orthographes). `attach_member` et `provision_tenant` **normalisent** en `admin` ou `user` ; le Hub n'écrit pas ce champ | **NV** : des alias peuvent venir de saisies manuelles ou de données anciennes ; l'ADR-0087 signale une dérive entre le dépôt et l'environnement de référence |
| Claim JWT `user_role` | Copie de `profiles.role` à l'émission | Suit `profiles` |
| Scripts de test | Un script (`scripts/test-full-sync-flow.ts`) emploie `superadmin` vers Supabase | Outil, hors données métier |

**Conclusion.** Le code n'écrit que `admin` et `user`. **Les données existantes doivent être vérifiées avant tout retrait d'alias.** Requêtes en lecture seule à lancer sur une **copie**, avec autorisation :
- `SELECT role, COUNT(*) FROM users GROUP BY role;`
- `SELECT sql FROM sqlite_master WHERE name = 'users';`
- côté Supabase : `select lower(role), count(*) from profiles group by 1;`

### 2.5 Le Cloud est-il accessible directement par les utilisateurs ?

**Constat technique.** Oui, **par construction**, aujourd'hui :
- le Desktop appelle Supabase avec la clé **publique** (`anon`), lue côté client (`lib/auth/supabaseSession.ts`), donc livrée avec l'application ;
- il utilise le **jeton de l'utilisateur connecté** (`CloudSyncService.ts:63-64` ; `cloudMembers.ts`) et écrit **directement** dans les tables par l'API REST. Il n'y a pas de clé `service_role` sur le Desktop ;
- tout titulaire d'un compte Cloud peut donc, avec ses propres identifiants et la clé publique, interroger l'API REST sans passer par l'application. **Seules les politiques RLS s'appliquent**, et elles ne distinguent que le tenant ;
- le Hub, lui, utilise `service_role` côté serveur.

**Conséquence.** Une « communication contrôlée par l'application » ne peut pas être garantie par l'application seule. Elle doit être imposée **dans Supabase**. Choix à faire (BD-04) :

| Option | Principe | Coût |
|---|---|---|
| C1. **Écritures par fonctions seulement** | Retirer aux utilisateurs l'écriture directe sur les tables métier ; exposer des fonctions `SECURITY DEFINER` qui vérifient rôle, tenant et règles | Élevé : refonte de la synchronisation |
| C2. **RLS par rôle** | Les politiques de suppression et d'annulation exigent `admin` ; les écritures « sur ses propres documents » exigent `created_by = auth.uid()` | Moyen ; correspondance de l'identité Cloud et locale à maîtriser |
| C3. **Accès direct assumé** | Le Cloud est un miroir ; ses droits sont ceux du tenant ; les règles métier ne valent que sur le Desktop | Faible ; risque RB-10 accepté |

## 3. Rôles cibles

| Système | Rôle | Valeur | Libellé | Source de vérité | Attribution | Révocation |
|---|---|---|---|---|---|---|
| Entreprise (Desktop) | Administrateur | `admin` | Administrateur | `users.role` (SQLite), **relu à chaque action** | Installation ; administrateur ; rattachement Cloud (profil vérifié) | Effective à l'action suivante |
| Entreprise (Desktop) | Opérateur | `user` | Opérateur | idem | Administrateur ; rattachement Cloud | idem |
| Entreprise (Cloud) | Administrateur et Opérateur | `admin`, `user` | — | `profiles.role` | `attach_member`, `provision_tenant` (normalisés) | Selon BD-04 |
| Plateforme (Hub) | Administrateur de plateforme | — | Super-administrateur | `private.platform_admins` (F3) + AAL2 | Hors application (procédure éditeur) | Relu à chaque appel |

**Alias.**
- `operator` et `operateur` (vers `user`), `super_admin` (vers la plateforme) restent **acceptés en lecture** aux frontières : connexion Cloud et rattachement.
- Ils ne seront **retirés** des contraintes et du code qu'après la vérification du §2.4 et la normalisation des données.
- La constante `ROLES.OPERATOR` et la clause `IN ('user','operator')` de `MetricsRepository` suivent le même sort.

**Types.**
- `CompanyRole = 'admin' | 'user'` ;
- `PlatformRole` : appartenance à `platform_admins`.

`UserRole` (`packages/database`) cesse de mélanger les deux.

## 4. Catalogue des permissions métier (Desktop)

Les règles sont exprimées dans `lib/permissions.ts` par trois formes :
- `adminOnly(role)` ;
- `staff(role)` ;
- `staffOnOwn(role, isOwner)`, qui signifie : administrateur, **ou** opérateur auteur de la ressource.

`isOwner` est **toujours calculé côté serveur** à partir de `created_by`.

| ID | Permission | Forme | Admin | Opérateur | Application serveur | État actuel |
|---|---|---|:-:|:-:|---|---|
| P01 | `manageUsers` (consulter, créer, modifier, désactiver, supprimer) | adminOnly | ✓ | ✗ | `user.actions.ts` | Comparaison directe : **à nommer** |
| P02 | `viewAuditLog` (consulter, exporter) | adminOnly | ✓ | ✗ | `audit.actions.ts` | idem |
| P03 | `manageCompanySettings` (identité, facturation, banque, sécurité, délai d'inactivité) | adminOnly | ✓ | ✗ | `updateSettings` | idem |
| P04 | `viewCompanySettings` (**sans aucun secret**) | staff | ✓ | ✓ (si BD-05) | `getSettings` | **À corriger** : `SELECT *` renvoie `smtpPass` |
| P05 | `configureSmtp` : saisir, remplacer, tester. **Secret en écriture seule** (§5) | adminOnly | ✓ | ✗ | `updateSettings` ; `testSmtpConnectionAction` | En partie présent |
| P06 | `manageCloudPreference` | adminOnly | ✓ | ✗ | `cloud-preference.actions.ts` | Direct : à nommer |
| P07 | `manageCatalog` (articles, services, prix) | adminOnly | ✓ | ✗ | `service.actions.ts` | Existe ; **à brancher** côté serveur |
| P08 | `manageCustomOptions` (quatre listes) | adminOnly (**BD-01**) | ✓ | ✗ | `custom-options.actions.ts` | **Absent** (API-01) |
| P09 | `viewTeamDocuments` (devis, factures, avoirs, paiements, livre, stock) | staff | ✓ | ✓ | Actions de lecture | Implicite : à nommer |
| P10 | `manageClients` (créer, modifier) | staff | ✓ | ✓ | `client.actions.ts` | Direct |
| P11 | `deleteClient` | adminOnly | ✓ | ✗ | `client.actions.ts:149` | Direct |
| P12 | `createQuote` | staff | ✓ | ✓ | `quote.actions.ts` | Rôle relu en base (à unifier) |
| P13 | `manageOwnQuote` (modifier, statut, convertir) | staffOnOwn | ✓ | ✓ sur les siens | `quote.actions.ts` ; services | Existe, **non utilisée** : à brancher |
| P14 | `deleteQuote` | adminOnly | ✓ | ✗ | `quote.actions.ts:390` | Direct |
| P15 | `createInvoice` (brouillon, émission) | staff | ✓ | ✓ | `invoice.actions.ts` | Implicite |
| P16 | `editDraftInvoice` | staffOnOwn | ✓ | ✓ sur les siens | `InvoiceService.updateDraftInvoice` | Filtre du dépôt : à nommer |
| P17 | `deleteDraftInvoice` | staffOnOwn | ✓ | ✓ sur les siens | `invoice.actions.ts:188` | ✓ Existe |
| P18 | `cancelIssuedInvoice` (avoir d'annulation) | adminOnly | ✓ | ✗ | `invoice.actions.ts:191` | ✓ Existe |
| P19 | `recordPayment` (toute facture émise) | staff | ✓ | ✓ | `payment.actions.ts:54` | ✓ Existe |
| P20 | `cancelPayment` (motif ; **contre-passation** au livre, R-L4) | adminOnly | ✓ | ✗ | `payment.actions.ts:157` | ✓ Existe ; écriture inverse à créer |
| P21 | `issueCreditNote` | staffOnOwn (auteur de la facture) | ✓ | ✓ sur ses factures | `credit-note.actions.ts:125` | ✓ Existe ; **interface Avoirs à aligner** |
| P22 | `deleteCreditNote` | adminOnly | ✓ | ✗ | `credit-note.actions.ts:149` | Direct |
| P23 | `refundCreditNote` | adminOnly | ✓ | ✗ | `credit-note.actions.ts:255` | Existe, **non utilisée** : à brancher |
| P24 | `recordStockMovement` (manuel) | staff | ✓ | ✓ | `stock.actions.ts:55` | Direct |
| P25 | `createLedgerEntry` (manuelle) | staff | ✓ | ✓ | `ledger.actions.ts:98` | Direct |
| P26 | `reverseLedgerEntry` (contre-passation, motif) | staffOnOwn (écritures manuelles ; délai selon BD-03) | ✓ | ✓ sur les siennes | Nouvelle opération | **À créer**, remplace la suppression |
| P27 | `shareDocument` (journaliser, envoyer) | staff | ✓ | ✓ | `share.actions.ts` | Implicite |
| P28 | `useCopilot` | Copilot activé **et** (admin **ou** « ouvert aux opérateurs ») ; **session obligatoire** | ✓ si activé | ✓ si activé pour les opérateurs (BD-02) | `ai-copilot.actions.ts` | **À créer** (F6) |
| P29 | `manageCopilotSettings` (activation, ouverture aux opérateurs, clé) | adminOnly | ✓ | ✗ | Nouveau réglage | **À créer** |
| P30 | `runCloudSync` | staff, Cloud activé | ✓ | ✓ | `sync.actions.ts` | Implicite |
| P31 | `viewDashboard` | staff ; périmètre selon BD-06 | ✓ complet | ✓ restreint | `dashboard.actions.ts`, `MetricsRepository` | Direct : à nommer ; **supprimer le repli sur le premier administrateur** |

**Gardes spécifiques, hors de la table** :
- dernier administrateur actif protégé ;
- un administrateur ne peut ni se rétrograder, ni se désactiver, ni se supprimer lui-même ;
- refus du super-administrateur sur le Desktop ;
- installation et rattachement réservés à un poste non initialisé (à **ajouter** pour `enrollExistingTenant`) ;
- règles d'état métier (brouillon, émise, payée, convertie), qui restent dans les services.

**Mécanismes retirés une fois la table branchée** : les 17 drapeaux `RolePermissions` du store ; les listes administrateur du proxy ; `duplicateQuote` (ou correction, selon BD-07) ; les comparaisons de rôle directes des actions et de l'interface.

## 5. Secrets (ajustement : jamais de lecture en clair)

| Règle | Spécification |
|---|---|
| S1 | Aucune action ne renvoie un secret, **quel que soit le rôle**. `getSettings` renvoie `smtpPassConfigured: true/false` à la place de `smtpPass` |
| S2 | **Remplacement** : `updateSettings` ne modifie `smtpPass` que si une **nouvelle** valeur est fournie. Un champ vide conserve l'existant (comportement déjà permis par la mise à jour partielle) |
| S3 | **Test** : `testSmtpConnectionAction` utilise le secret **stocké côté serveur** quand le champ est vide (déjà le cas : `input?.smtpPass \|\| smtp.pass`) |
| S4 | **Effacement** explicite par une action dédiée (« supprimer le mot de passe SMTP »), administrateur, journalisée |
| S5 | Interface : aucun pré-remplissage du mot de passe (`settings.tsx:47`, `ShareDocumentModal.tsx:181`), seulement l'indication « configuré » |
| S6 | Chiffrement au repos (`lib/crypto/secretStore.ts` existe), à étudier dans le lot sécurité |
| S7 | Même règle pour toute clé d'IA stockée par l'application (aucune colonne trouvée aujourd'hui ; `env.ts` lit `geminiApiKey` par précaution) |

## 6. Session et privilèges

| Règle | Spécification |
|---|---|
| T1 | Le proxy vérifie **seulement** le cookie : présence, signature, expiration. Il ne contient aucune liste de rôles |
| T2 | Chaque action serveur relit l'utilisateur : `role`, `is_active`, `deletedAt`, `tenant_id` (approche A1 de `docs/audit-360-getsession/06`). Le rôle du cookie n'est plus utilisé pour décider |
| T3 | Utilisateur absent, inactif ou supprimé : refus, puis retour à la connexion |
| T4 | Plus aucun repli sur « le premier administrateur » : Copilot, tableau de bord, attribution d'un auteur, tenant (F5) |
| T5 | Connexion Cloud : le rôle vient du **profil Cloud vérifié côté serveur**, jamais de l'appelant (F1) |
| T6 | Le journal du changement de rôle indique l'ancien et le nouveau rôle |

## 7. Permissions Cloud (séparées)

Elles s'appliquent quand un utilisateur accède au Cloud ; le contenu dépend de BD-04.

| Opération Cloud | Admin du tenant | User du tenant | Plateforme | Implémentation (C2 indicative) |
|---|:-:|:-:|:-:|---|
| Lire les données de son tenant | ✓ | ✓ | ✓ (audité) | RLS tenant |
| Créer et modifier ses documents | ✓ | ✓ sur les siens | — | RLS tenant et `created_by` |
| Supprimer, annuler, rembourser, contre-passer | ✓ | Selon P17, P20 à P23 et P26 | — | RLS ou fonctions de contrôle |
| Rattacher un membre | ✓ | ✗ | ✓ | `attach_member` (déjà) |
| Données de plateforme | Lecture de son tenant | Lecture de son tenant | ✓ | `platform_admins` (F3) |

## 8. Critères d'acceptation de la future mise en œuvre

1. Chaque permission P01 à P31 est nommée dans `lib/permissions.ts` et appelée par **son** action serveur. L'interface appelle la même fonction.
2. Aucune comparaison directe au rôle en dehors de `lib/permissions.ts` et des gardes spécifiques.
3. Rétrogradation et désactivation sont effectives à l'action suivante (tests dédiés ; A8 et A9 au vert).
4. Aucun secret n'est renvoyé par une action. Les tests vérifient l'absence de `smtpPass` dans les réponses.
5. Copilot : refus sans session ; refus si désactivé ; refus d'un opérateur si l'accès des opérateurs n'est pas ouvert.
6. Livre : aucune suppression ni modification d'écriture ; contre-passation tracée et liée.
7. Alias retirés seulement après la vérification des données (§2.4).

## 9. Décisions métier restantes

| ID | Décision | Proposition |
|---|---|---|
| BD-01 | Gestion des listes personnalisables | Administrateur seulement, pour les quatre listes |
| BD-02 | Copilot pour les opérateurs | Deux réglages administrateur (activé ; ouvert aux opérateurs), désactivés par défaut ; périmètre opérateur appliqué |
| BD-03 | Règles du livre : délai de contre-passation pour l'opérateur ; correction du libellé et du justificatif ; validation par l'expert-comptable | Immuabilité et contre-passation ; délai à fixer |
| BD-04 | Modèle d'accès au Cloud : C1, C2 ou C3 (§2.5) | À trancher avec D-17 (le Cloud est-il en production ?) |
| BD-05 | Page Paramètres visible par l'opérateur, sans secret | Oui, en lecture seule |
| BD-06 | Périmètre du tableau de bord de l'opérateur (restreint ou aligné sur la visibilité d'équipe) | À trancher |
| BD-07 | Duplication de devis (code inaccessible, règle inversée) | Supprimer, ou l'offrir sur ses propres devis |
| BD-08 | Document dont l'auteur n'existe plus | Refuser l'attribution au premier administrateur |
| BD-09 | « Déconnecter toutes les sessions » (`session_version`) | Pas dans un premier temps |
| BD-10 | Autorisation de lancer les requêtes de vérification du §2.4 sur une **copie** des bases et sur Supabase (lecture seule) | Préalable au retrait des alias |

**Préalables hors RBAC** (mission 10) : versionnement du travail (D-01 à D-12) ; intégration de F3 (D-14) ; nature du projet Supabase (D-17).
