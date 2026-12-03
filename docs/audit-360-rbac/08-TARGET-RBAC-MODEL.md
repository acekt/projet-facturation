# 08 — Modèle de rôles cible (proposition, à valider)

> **Proposition sans aucune modification.** Les choix marqués « décision » relèvent de l'utilisateur ([11](11-OPEN-BUSINESS-DECISIONS.md)).

## 1. Ce que le métier exige réellement

D'après le code et les décisions déjà prises (ADR-0090, 0093, 0094 et 0097), le besoin tient en trois éléments :

1. **Deux profils d'entreprise** : un responsable qui gouverne et pose les actes irréversibles, et des collaborateurs qui saisissent et encaissent.
2. **Une règle de propriété** : l'équipe voit tout, mais chacun n'agit que sur **ses** documents, sauf l'administrateur.
3. **Un profil de plateforme**, séparé, pour l'éditeur.

Rien dans le code ne justifie aujourd'hui un troisième rôle d'entreprise : comptable en lecture seule, magasinier, responsable de caisse… Ces besoins sont à confirmer ([11](11-OPEN-BUSINESS-DECISIONS.md)).

## 2. Modèles comparés

| Critère | **A. Minimal** (2 rôles, comparaisons directes) | **B. RBAC granulaire** (2 rôles et une table de permissions) | **C. RBAC avec propriété** (B, plus des règles « auteur ») | **D. Hybride** (C, plus des conditions de contexte : statut, montant, période) |
|---|---|---|---|---|
| Correspond au métier actuel | En partie : ignore la règle d'auteur, pourtant déjà décidée | En partie | **Oui** : c'est ce que les ADR 0094 et 0097 décrivent | Plus que nécessaire |
| Avantages | Très lisible | Une seule source de vérité ; testable par une table | Exprime exactement « l'équipe voit, chacun agit sur le sien » | Couvre des règles futures (plafond de remise, validation au-delà d'un montant) |
| Limites | Les règles d'auteur restent dispersées | La propriété reste traitée à part | Demande de passer `isOwner` partout | Complexité ; tests plus nombreux |
| Complexité | Faible | Faible à moyenne | **Moyenne** | Élevée |
| Sécurité | Correcte si chaque action contrôle | Bonne | **Bonne** | Bonne, mais plus de risques d'erreur |
| Coût de migration | Faible, mais garde la dette | Moyen | **Moyen** : `lib/permissions.ts` existe déjà sous cette forme | Élevé |
| Compatibilité avec l'existant | Totale | Forte | **Forte** : c'est le prolongement du lot 4 de M09 | Moyenne |
| Impact sur les tests | Faible | Test de table, plus des tests d'actions | Idem, plus des cas « auteur » (déjà en partie présents dans `m09-lot4` et `m09-lot5`) | Élevé |
| Impact sur les utilisateurs | Aucun | Aucun, si les règles sont identiques | Aucun | Nouveaux refus possibles |

**ABAC complet** (attributs arbitraires, moteur de politiques) : **non recommandé**. Il serait disproportionné pour deux rôles et une poignée de règles.

## 3. Modèle cible recommandé : C, « deux rôles, une table de droits, une règle d'auteur »

### 3.1 Rôles

| Système | Rôle | Valeur technique | Libellé | Action |
|---|---|---|---|---|
| Entreprise (Desktop et Cloud du tenant) | Administrateur | `admin` | Administrateur | **Conserver** |
| Entreprise | Opérateur | `user`, ou `operator` (**décision D-R1**) | Opérateur | **Conserver** ; normaliser une seule valeur ; accepter les anciennes orthographes **en lecture** uniquement, à la frontière (connexion Cloud, rattachement) |
| Plateforme (Hub) | Administrateur de plateforme | Hors de `profiles.role` : `private.platform_admins` (branche F3) | Super-administrateur | **Conserver**, en l'**isolant** (intégration de F3). Supprimer les sources « liste d'e-mails » et « claim JWT » |
| — | `super_admin`, `operateur`, `operator` (alias) | — | — | **Retirer** des contraintes, une fois les données normalisées |
| — | `system-copilot` avec le rôle `admin` | — | — | **Supprimer** (pas d'action sans identité) |

**Types** : deux types distincts.
- `CompanyRole = 'admin' | 'operator'` (ou `'user'`) ;
- `PlatformRole = 'platform_admin'`.

`UserRole` (`packages/database`) cesse de mélanger les deux.

### 3.2 Permissions : une seule table, consommée des deux côtés

Partir de `lib/permissions.ts` et l'étendre pour **couvrir tous les droits**. Deux formes de règle suffisent :

| Forme | Règles |
|---|---|
| **Réservé à l'administrateur** (`adminOnly`) | `manageUsers`, `manageSettings`, `viewSecrets` (SMTP), `manageCloudPreference`, `viewAuditLog`, `manageCatalog`, `deleteClient`, `deleteQuote`, `cancelIssuedInvoice`, `cancelPayment`, `deleteCreditNote`, `refundCreditNote`, `manageCustomOptions` (**décision D-R3**) |
| **Personnel, sur ses propres documents** (`staffOnOwn`) | `manageOwnQuote` (modifier, convertir, statut), `deleteDraftInvoice`, `editDraftInvoice`, `issueCreditNote`, `deleteLedgerEntry` |
| **Tout le personnel** (`staff`) | `viewTeamDocuments`, `manageClients` (créer, modifier), `createQuote`, `createInvoice`, `recordPayment`, `recordStockMovement`, `createLedgerEntry`, `shareDocuments`, `useCopilot` (**décision D-R4**), `runSync` |

Les règles à **créer** parce qu'une lacune est démontrée :
- `viewSecrets` (RB-05) ;
- `manageCustomOptions` (RB-06) ;
- `editDraftInvoice` et `deleteLedgerEntry`, appliquées aujourd'hui sans nom.

### 3.3 Où contrôler

| Niveau | Rôle dans le modèle cible |
|---|---|
| **Server Action** | **Seul point qui fait autorité**. Chaque action appelle une garde unique qui relit l'utilisateur (voir §3.4), puis `Permissions.x(...)` |
| Dépôt | Conserve le filtre **tenant** et, pour les écritures, le filtre « auteur » en défense en profondeur |
| Interface | Appelle **les mêmes** fonctions `Permissions.x` pour afficher ou masquer, et ne fait jamais de comparaison locale |
| Proxy | Vérifie le cookie (présence, signature, expiration), **sans liste de rôles** |
| Cloud (RLS) | **Décision D-R2** : soit ajouter la distinction de rôle aux politiques des opérations sensibles (suppression, annulation), soit limiter le jeton du poste à la synchronisation |
| Hub | `requireSuperadmin()` fondé sur `platform_admins` et l'AAL2 (F3) |

Contrôles qui **restent spécifiques** :
- les garde-fous « dernier administrateur » et « pas soi-même » ;
- le refus du super-administrateur sur le Desktop ;
- les règles d'état métier (brouillon, émise, payée), qui ne sont pas des droits.

### 3.4 Plus de privilèges persistants

- La garde unique **relit `users` à chaque action** : rôle, `is_active`, `deletedAt`, `tenant_id` (approche A1 de `docs/audit-360-getsession/06`).
- Le rôle du cookie ne sert plus qu'à l'affichage.
- Effet : la désactivation et la rétrogradation s'appliquent dès l'action suivante.
- En option, une version de session (`session_version`) pour « déconnecter partout » ; voir la décision D-R5.

## 4. Modèle alternatif, si la granularité devient nécessaire

Il s'agit du **modèle D, limité**. On garde les mêmes deux rôles, plus des **capacités optionnelles attribuables** à un opérateur par l'administrateur, par exemple « peut annuler un paiement » ou « peut rembourser », avec au plus 3 à 5 capacités. On peut aussi y ajouter des **conditions** simples : plafond de remise, validation au-delà d'un montant.

**À n'envisager que si** l'utilisateur confirme un besoin réel (**décision D-R6**) : un responsable de caisse, un comptable en lecture seule, ou une validation à deux.

## 5. Réponses aux questions du domaine 10

| Question | Réponse proposée |
|---|---|
| Rôles à conserver | Administrateur et Opérateur (entreprise) ; Administrateur de plateforme (Hub) |
| Rôles à fusionner | Les **alias** : `operator`, `operateur` et `user` (une seule valeur) ; `super_admin` et `superadmin` (puis sortie vers `platform_admins`) |
| Rôles à supprimer | Le pseudo-rôle `system-copilot` (`admin`) ; aucun rôle métier |
| Permissions à conserver | Les 6 règles de `lib/permissions.ts` consommées |
| Permissions à simplifier | Brancher `manageOwnQuote` et `refundCreditNote` ; supprimer les 17 drapeaux du store et les listes du proxy |
| Permissions à créer | `viewSecrets`, `manageCustomOptions`, `editDraftInvoice`, `deleteLedgerEntry`, et les règles « réservé à l'administrateur » aujourd'hui écrites en direct |
| Contrôles à centraliser | Toutes les décisions de rôle des Server Actions et de l'interface, via `Permissions` |
| Contrôles à garder spécifiques | Dernier administrateur, pas soi-même, refus du super-administrateur, filtre tenant et filtre auteur des dépôts |
| Isoler le Desktop et le Hub | Deux types de rôles ; `platform_admins` (F3) ; le Desktop continue de refuser la plateforme |
| Propriétaires de documents | Règle `staffOnOwn(role, isOwner)` déjà amorcée ; `isOwner` calculé côté serveur depuis `created_by` |
| Privilèges persistants | Relecture de l'utilisateur dans la garde unique ; option `session_version` |
