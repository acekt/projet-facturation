# 06 — Rôles et permissions inutilisés, redondants ou sans effet

> **Audit statique, 03/12/2026.** Chaque élément est appuyé par une preuve, sa portée et l'effet qu'aurait son retrait. Une vérification présente à plusieurs niveaux n'est **pas** considérée comme superflue si chaque niveau protège une frontière différente.
>
> **Rien n'a été supprimé ni modifié.**

## 1. Code et règles sans effet

| # | Élément | Preuve | Explication | Impact actuel | Risque | Recommandation |
|---:|---|---|---|---|---|---|
| D1 | **17 drapeaux `RolePermissions`** et `getPermissionsForRole` | `lib/store/types.ts:65-126` ; seul consommateur : `authSlice.ts:29` (écriture) ; aucune lecture | Ancien modèle de droits côté interface, remplacé par des comparaisons locales et par `lib/permissions.ts` | Aucun effet fonctionnel ; trompe le lecteur (`canManageCustomers: false` pour l'opérateur, alors qu'il gère les clients) | Faible : un développeur pourrait s'y fier | **Supprimer**, ou le remplacer par une dérivation de `lib/permissions.ts` |
| D2 | **Listes de routes administrateur du proxy** | `proxy.ts:12-15, 85-98` ; aucune de ces routes n'existe (`app/` : `/`, `/login`, `/setup`, `/api/health`) | Vestige de l'ancienne architecture avec routes REST et pages séparées | **Aucun effet** ; fausse impression de défense en profondeur | Moyen : si une route `/clients` réapparaissait, l'opérateur en serait exclu à tort | **Supprimer les listes** ; garder la validation du cookie |
| D3 | `Permissions.manageOwnQuote` | Déclarée (`lib/permissions.ts:29`), jamais appelée | La règle « devis de l'auteur » est appliquée par trois autres mécanismes (dépôt, services, interface) | Aucun | Faible ; risque de divergence future | La **brancher** sur les actions et sur `QuoteViews`, ou la retirer |
| D4 | `Permissions.refundCreditNote` | Déclarée (l. 31) ; testée dans le test de table (`m09-lot4`) ; jamais appelée par le code | Le serveur (`credit-note.actions.ts:255`) et l'interface (`credit-notes.tsx:72`) comparent le rôle en direct | Aucun écart de résultat aujourd'hui | Faible | La **brancher** sur les deux côtés |
| D5 | `QuoteService.duplicateQuote` | `QuoteService.ts:254-275` ; aucun appelant | Code inaccessible ; sa règle est **inversée** (seul l'opérateur peut dupliquer, l'administrateur est refusé) | Aucun | Faible, mais fort s'il était rebranché | Supprimer, ou corriger la règle avant tout usage |
| D6 | `getMe()` | `auth.actions.ts:322-345` ; aucun appelant (mission précédente) | Seule relecture de l'utilisateur disponible côté actions | Aucun | — | La réutiliser pour corriger AUTH-01, ou la supprimer |
| D7 | Alias `ROLES.OPERATOR` et `'operator'` | `lib/constants.ts:4` ; `MetricsRepository.ts:209` ; correspondance de connexion (`auth.actions.ts:506`) | Aucune voie de l'application n'écrit `operator` en base | Lecture tolérante | Faible | Garder la tolérance en lecture à la connexion ; retirer la constante ; normaliser en `user` |
| D8 | Alias Cloud `operateur`, `operator`, `super_admin` | Contrainte `profiles_role_check` (`20261013_desktop_sync.sql:37-40`) ; `is_superadmin()` accepte `super_admin` | Six orthographes pour trois notions | Comparaisons dispersées (`lower(role) in (...)`) | Moyen : un oubli d'orthographe dans une future politique serait une faille ou un refus à tort | **Normaliser** les valeurs (`admin`, `user`) et sortir le super-administrateur de `profiles.role` (F3) |
| D9 | Type `UserRole = 'superadmin' \| 'admin' \| 'user'` | `packages/database/src/types/index.ts:6` | Mélange plateforme et entreprise dans un même type | — | Faible | Deux types distincts ([08](08-TARGET-RBAC-MODEL.md)) |

## 2. Implémentations multiples d'une même règle

| Règle | Implémentations | Résultats identiques ? | Verdict |
|---|---|---|---|
| Gérer le catalogue (admin) | `Permissions.manageCatalog` (éditeur) ; `isAdmin` (`ServiceViews`, `services.tsx`) ; `role !== 'admin'` ×3 (`service.actions.ts`) | Oui | **Redondance accidentelle**. Aucun risque aujourd'hui, mais cinq endroits à modifier si la règle change |
| Rembourser un avoir (admin) | `Permissions.refundCreditNote` (inutilisée) ; `isAdmin` (`credit-notes.tsx`) ; direct (`credit-note.actions.ts:255`) | Oui | Redondance accidentelle |
| Agir sur ses propres devis | `manageOwnQuote` (inutilisée) ; filtres par auteur dans `QuoteRepository` ; `QuoteService.ts:80` ; `InvoiceService.ts:204` ; `QuoteViews.tsx:194-203` | Oui, sur les cas lus | Redondance **en partie utile** : le dépôt protège aussi contre une action future qui oublierait le contrôle. La règle n'est cependant pas nommée au même endroit |
| **Émettre un avoir** | `Permissions.issueCreditNote` (serveur) ; `canModify` (page Factures) ; **`canCreate` = personnel (page Avoirs)** | **Non** | **Incohérence** : la page Avoirs propose ce que le serveur refuse |
| Source du rôle d'une même action | `updateQuoteStatus` : base (`quote.actions.ts:419`), puis cookie (l. 423) | Différents après une rétrogradation | **Incohérence** de source |
| Pages administrateur | Navigation (`roles`) et `ADMIN_ONLY_PAGES` | Oui | Redondance **utile** : deux voies d'accès (menu et palette de commandes) |
| Personnel autorisé | `isStaff` (`permissions.ts`) ; `role !== 'admin' && role !== 'user'` ×11 dans les actions (9 sur le rôle du cookie, 2 sur le rôle relu en base) | Oui | Redondance accidentelle. Avec deux rôles seulement, ce contrôle équivaut à « session valide » ; il ne sert que de garde contre une valeur inconnue |

## 3. Contrôles en apparence superflus, mais à conserver

| Contrôle | Pourquoi il faut le garder |
|---|---|
| Rôle vérifié dans l'interface **et** dans l'action | L'interface sert l'ergonomie, l'action sert la sécurité |
| Filtre par auteur dans le dépôt **et** règle dans le service | Défense en profondeur sur les écritures, si une action oublie la règle |
| Validation du cookie dans le proxy | Redirection vers la connexion ; ce n'est pas un contrôle de rôle |
| Refus du super-administrateur à quatre endroits du Desktop | Chaque point d'entrée (connexion locale, connexion Cloud, page, synchronisation) peut recevoir ce rôle |

## 4. Conditions qui ne changent jamais la décision

| Condition | Constat |
|---|---|
| `isStaff(role)` et ses équivalents directs | Toujours vraie pour une session valide (`admin` ou `user`). Elle n'a d'effet que contre un rôle inconnu, par exemple un alias venu du Cloud |
| `role` de `findById`, `findWithStatus` et `softDelete` | Les lectures passent volontairement `undefined` (ADR-0097) : le paramètre ne joue que pour les écritures. Ce n'est pas un défaut, mais une signature trompeuse |

## 5. Bilan

| Mesure | Valeur |
|---|---:|
| Rôles sans capacité spécifique (Desktop) | 0 |
| Valeurs de rôle redondantes (alias) | 4 : `operator` (Desktop), `operateur` et `operator` (Cloud), `super_admin` |
| Permissions nommées jamais consommées | 2 sur 8 |
| Drapeaux d'interface jamais lus | 17 sur 17 |
| Listes de contrôle sans effet (proxy) | 2 |
| Règles implémentées plusieurs fois | 5 (catalogue, remboursement, devis, personnel, pages administrateur) |
| Règles contradictoires | 2 (avoir : page Avoirs contre serveur ; source du rôle dans `updateQuoteStatus`) |
| Code d'autorisation inaccessible | 2 (`duplicateQuote`, `getMe`) |

**Complexité.** Une part notable de la complexité actuelle est **accidentelle** : elle vient de couches successives (store, proxy, table « unique »), sans que les anciennes aient été retirées. Elle n'est pas justifiée par le métier, qui ne compte que deux rôles d'entreprise.
