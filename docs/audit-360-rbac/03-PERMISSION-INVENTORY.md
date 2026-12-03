# 03 — Inventaire des permissions

> **Audit statique, 03/12/2026.** Une « permission » désigne ici toute règle nommée qui décide d'un droit. Il y a quatre familles : `lib/permissions.ts` (règles serveur et interface), les drapeaux `RolePermissions` du store, les listes du proxy et les listes de navigation.

## 1. `lib/permissions.ts` [N] : la table « unique » de la mission 09, lot 4

Ce fichier a été créé le 24/11 (lot 4 de M09, constat C8, ADR-0094). Son en-tête annonce : « Toute règle de droit s'écrit ici, une seule fois ». Les deux prédicats de base sont :
- `isAdmin(role)`, soit `role === 'admin'` ;
- `isStaff(role)`, soit `role === 'admin' || role === 'user'`.

| Permission | Finalité métier | Règle | Consommateurs serveur | Consommateurs interface | Tests | Parcours | **Classement** |
|---|---|---|---|---|---|---|---|
| `deleteDraftInvoice(role, isOwner)` | Supprimer un brouillon de facture | admin, ou auteur | `invoice.actions.ts:188` | `InvoiceViews.tsx:180` | `m09-lot4` (C8, 2 tests) | Factures, puis Supprimer | **UTILISÉE ET PERTINENTE** |
| `cancelIssuedInvoice(role)` | Annuler une facture émise (avoir d'annulation) | admin | `invoice.actions.ts:191` | `InvoiceViews.tsx:179` | `m09-lot4` (C8) | Factures, puis Annuler | **UTILISÉE ET PERTINENTE** |
| `recordPayment(role)` | Encaisser une facture émise | personnel (admin ou user) | `payment.actions.ts:54` | `InvoiceViews.tsx:174` | `m09-lot4` (encaissement par un collègue) | Factures, puis Encaisser | **UTILISÉE ET PERTINENTE**. Avec seulement deux rôles, elle équivaut à « session valide » ; elle reste utile si un troisième rôle apparaît |
| `cancelPayment(role)` | Annuler un paiement erroné, avec motif | admin | `payment.actions.ts:157` | `invoices.tsx:420` | `m09-lot4` (C5, 4 tests) | Historique de paiement, puis Annuler | **UTILISÉE ET PERTINENTE** |
| `issueCreditNote(role, isOwner)` | Émettre un avoir sur une facture | admin, ou auteur de la facture | `credit-note.actions.ts:125` | **Aucun**. La page Factures applique la même règle par `canModify` (`InvoiceViews.tsx:161-162, 175`), mais la page Avoirs autorise tout le personnel (`credit-notes.tsx:71`) | Aucun test de la règle | Factures ou Avoirs, puis Nouvel avoir | **INCOHÉRENTE** : deux points d'entrée, deux règles |
| `manageOwnQuote(role, isOwner)` | Modifier, convertir, marquer envoyé ou refusé un devis | admin, ou auteur | **Aucun** | **Aucun** | Aucun | Devis | **DÉCLARÉE MAIS NON UTILISÉE**. La règle est appliquée ailleurs, par trois mécanismes : filtres par auteur des dépôts (`QuoteRepository.ts:47, 65, 80, 95`) ; services (`QuoteService.ts:80`, `InvoiceService.ts:204`) ; et, dans l'interface, `QuoteViews.tsx:194-203` |
| `refundCreditNote(role)` | Rembourser un avoir (sortie de caisse) | admin | **Aucun** : le serveur fait `session.role !== 'admin'` en direct (`credit-note.actions.ts:255`) | **Aucun** (`credit-notes.tsx:72`, `isAdmin` local) | `m09-lot4` (table) | Avoirs, puis Rembourser | **DÉCLARÉE MAIS NON UTILISÉE**. La règle existe ailleurs, identique |
| `manageCatalog(role)` | Gérer le catalogue | admin | **Aucun** : `service.actions.ts:63, 117, 175` en direct | `EditorItemsTable.tsx` ; ailleurs, `isAdmin` direct (`ServiceViews.tsx:51`, `services.tsx:375-399`) | `m09-lot4` (table) | Services, et création d'article depuis l'éditeur | **UTILISÉE MAIS REDONDANTE** : même règle, implémentée 3 fois, avec le même résultat |

**Bilan.** 8 règles déclarées :
- 6 consommées par au moins un côté ;
- 4 consommées par l'interface **et** le serveur ;
- 2 jamais consommées (`manageOwnQuote`, `refundCreditNote`) ;
- 1 incohérente entre deux écrans (`issueCreditNote`).

**La table « unique » ne couvre qu'une partie des droits** : 8 règles, alors qu'il y a environ 18 opérations réservées à l'administrateur et 6 règles d'auteur. Les autres droits sont décidés par des comparaisons directes.

## 2. Drapeaux `RolePermissions` du store [M] (`lib/store/types.ts:65-126`)

17 drapeaux : `canViewDashboard`, `canViewSettings`, `canManageSettings`, `canViewAuditLog`, `canViewUsers`, `canManageUsers`, `canViewCustomers`, `canManageCustomers`, `canViewQuotes`, `canCreateQuote`, `canViewInvoices`, `canCreateInvoice`, `canViewCreditNotes`, `canViewServices`, `canManageServices`, `canResetPassword`, `canDeactivateUser`.

| Élément | Constat | Preuve |
|---|---|---|
| Calcul | `authSlice.setUser` remplit `state.permissions` avec `getPermissionsForRole(user.role)` | `lib/store/slices/authSlice.ts:29-30` |
| **Lecture** | **Aucune** : aucun composant ni hook ne lit `state.permissions` ni un drapeau `can…` | Recherche de `permissions` et `.can…` dans `app/`, `components/`, `hooks/` et `lib/` |
| Contradiction | `canManageCustomers: false` pour l'opérateur, alors que le serveur et l'interface lui permettent de créer et modifier des clients (`client.actions.ts:52, 91` ; `ClientViews.tsx:55`) | — |
| **Classement** | **DÉCLARÉES MAIS NON UTILISÉES** (17 sur 17), et en partie **INCOHÉRENTES** avec les règles réelles | — |

## 3. Listes de routes du proxy [H] (`proxy.ts:6-15, 85-98`)

| Liste | Contenu | Routes existantes ? | Classement |
|---|---|---|---|
| `ADMIN_API_ROUTES` | `/api/audit-logs`, `/api/users`, `/api/clients` | **Non** : seule `/api/health` existe | **SANS EFFET** |
| `ADMIN_FRONTEND_ROUTES` | `/audit-logs`, `/users`, `/clients`, `/settings` | **Non** : l'application vit entièrement sous `/` | **SANS EFFET**, et contradictoire : `/clients` et `/settings` y sont réservés à l'administrateur alors que l'opérateur y a accès dans l'application |
| `PUBLIC_API_ROUTES` | `/api/auth`, `/api/setup`, `/api/health` | Seule `/api/health` existe | Sans effet sur les rôles |

## 4. Listes de l'interface

| Mécanisme | Contenu | Effet | Classement |
|---|---|---|---|
| `navigation.tsx:68-86` (`roles`) | `users` et `audit` réservés à l'administrateur ; le reste ouvert au personnel | Masque les entrées du menu | **UTILISÉ ET PERTINENT** (ergonomie). Le serveur protège aussi |
| `protected-app-shell.tsx:116, 184` (`ADMIN_ONLY_PAGES`) | `users`, `new-user`, `edit-user`, `audit` | Bloque la navigation interne | **UTILISÉ** ; il double la navigation, ce qui est utile contre les raccourcis (palette de commandes) |
| Comparaisons `user?.role === 'admin'` dans les composants | Environ 38 comparaisons et des variables `isAdmin` locales | Masquent ou affichent des boutons | Utiles pour l'ergonomie ; source d'incohérences quand elles divergent de `Permissions` ([06](06-REDUNDANCY-AND-DEAD-CODE.md)) |

## 5. Synthèse chiffrée

| Mesure | Valeur |
|---|---:|
| Règles nommées dans `lib/permissions.ts` | 8 |
| … consommées par le serveur | 5 |
| … consommées par l'interface | 5 |
| … jamais consommées | 2 |
| Drapeaux `RolePermissions` déclarés et jamais lus | 17 |
| Listes de routes du proxy sans effet | 2 |
| Comparaisons directes au rôle côté serveur (actions, services, dépôts, synchronisation) | 71 |
