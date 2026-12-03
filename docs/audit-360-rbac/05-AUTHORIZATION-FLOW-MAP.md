# 05 — Parcours des contrôles d'autorisation

> **Audit statique, 03/12/2026.** Pour chaque parcours sensible, ce document décrit ce que fait chaque couche. Une case « — » signifie qu'aucun contrôle n'a été trouvé à ce niveau. Chemins relatifs à `apps/desktop/`.

## 1. Les couches traversées par une opération

```mermaid
flowchart LR
  UI[Interface\nnavigation, ADMIN_ONLY_PAGES,\nisAdmin, Permissions] --> PX[proxy.ts\ncookie valide ;\nlistes admin SANS EFFET]
  PX --> SA[Server Action\ngetSession + rôle du cookie\nou Permissions.*]
  SA --> SV[Service\nrègles d'auteur ponctuelles]
  SV --> RP[Dépôt\nfiltre created_by optionnel ;\nfiltre tenant]
  RP --> DB[(SQLite)]
  SA --> AU[logAudit]
  SYNC[Synchronisation] -. tables métier .-> SUPA[(Supabase\nRLS : tenant seul)]
```

**Ce qui fait réellement autorité** : la **Server Action**, avec le rôle du cookie. Le service et le dépôt ajoutent des règles d'auteur sur les devis et les factures. Le proxy ne fait qu'un contrôle de présence du cookie. L'interface n'a qu'un rôle ergonomique.

## 2. Parcours sensibles

| Parcours | Visibilité dans l'interface | Contrôle interface | Proxy | Server Action | Service | Données | Tenant | Journal |
|---|---|---|---|---|---|---|---|---|
| Gérer les utilisateurs | Menu administrateur | `ADMIN_ONLY_PAGES` | Cookie valide | `role !== 'admin'` (cookie) | — | `UPDATE users` | ✓ | ✓ |
| Changer le rôle d'un utilisateur | Éditeur d'utilisateur | `UserRoleSelector` | idem | idem ; garde-fous « soi-même » et « dernier administrateur » | — | `UPDATE users SET role` | ✓ | ✓ (sans ancien ni nouveau rôle) |
| Désactiver un utilisateur | Ligne utilisateur | `UserTableRow` | idem | idem | — | `is_active = 0` | ✓ | ✓ |
| *Effet sur la session de la personne visée* | — | — | — | **Aucun** (AUTH-01) | — | — | — | — |
| Modifier les paramètres | Page visible par tous ; formulaire en lecture seule pour l'opérateur | `isAdmin` | idem | `role !== 'admin'` | — | `UPDATE settings` | ✓ | ✓ |
| **Lire les paramètres** | Chargement initial et fenêtre de partage | — | idem | Personnel | — | `SELECT *`, **dont `smtpPass`** | (ligne unique) | — |
| Annuler une facture émise | Menu de la facture | `Permissions.cancelIssuedInvoice` | idem | `Permissions.cancelIssuedInvoice` | `CreditNoteService` | Avoir d'annulation | ✓ | ✓ |
| Supprimer un brouillon | Menu de la facture | `Permissions.deleteDraftInvoice` | idem | idem | — | *Soft delete* | ✓ | ✓ |
| Encaisser | Menu de la facture | `Permissions.recordPayment` | idem | idem | — | Paiement et livre | ✓ | ✓ |
| Annuler un paiement | Historique | `Permissions.cancelPayment` | idem | idem | — | Paiement et livre | ✓ | ✓ (motif) |
| Émettre un avoir (page Factures) | Menu de la facture | `canModify` (auteur ou administrateur) | idem | `Permissions.issueCreditNote` | `CreditNoteService` | Avoir | ✓ | ✓ |
| Émettre un avoir (**page Avoirs**) | Bouton « Nouvel avoir » | `canCreate` = **personnel** | idem | `Permissions.issueCreditNote` | idem | idem | ✓ | ✓ |
| Rembourser un avoir | Ligne d'avoir | `isAdmin` | idem | `role !== 'admin'` (direct) | `CreditNoteService` | Livre | ✓ | ✓ |
| Modifier ou convertir un devis | Menu du devis | `QuoteViews` (auteur ou administrateur) | idem | Rôle **relu en base** (conversion) ; filtre par auteur (cookie) | `QuoteService.ts:80`, `InvoiceService.ts:204` | — | ✓ | Partiel (la conversion n'appelle pas `logAudit` dans l'action, NV dans le service) |
| Gérer le catalogue | Bouton « Nouveau service » | `isAdmin`, `manageCatalog` | idem | `role !== 'admin'` (direct) | — | `services` | ✓ | ✓ |
| Mouvement de stock | Page Stock | `canRecordMovements` | idem | Personnel | — | `stock_movements` (auteur) | ✓ (dépôt) | ✓ |
| Supprimer une écriture du livre | Ligne | `canDeleteEntry` | idem | Personnel, puis auteur ou administrateur | — | *Soft delete* | ✓ | ✓ (dans le dépôt, `LedgerRepository.ts:236`) |
| Listes personnalisables | Listes modifiables | — | idem | **Session seule** | — | `custom_select_options` | ✓ | NV |
| Copilot | Panneau | — | idem | **Aucune session exigée** | — | Lecture des données ; envoi au fournisseur d'IA | ✓ (tenant du contexte) | NV |
| Connexion Cloud | Écran de connexion | — | Route publique | **Rôle fourni par l'appelant** (F1) | — | `users` local | ✓ | ✓ |
| Hub : actions de plateforme | Hub | Middleware | — | `requireSuperadmin()` (3 sources sur `main`) | — | Supabase (`service_role`) | Tous tenants | ✓ (`logHubAudit`, d'après les tests du Hub) |

## 3. Différences entre le Desktop et le Hub

| Aspect | Desktop | Hub |
|---|---|---|
| Identité | Cookie HMAC local, valable 7 jours | Session Supabase (JWT) |
| Source du rôle | Cookie (copie de `users.role`) | Profil relu **à chaque appel** de `requireSuperadmin`, plus le claim JWT et la liste d'e-mails |
| Révocation | Aucune (AUTH-01) | Effective à l'appel suivant pour la source « profil » ; la source « claim JWT » reste valable jusqu'au rafraîchissement du jeton (NV) |
| Second facteur | Aucun | Facultatif sur `main`, obligatoire sur F3 |
| Granularité | 2 rôles, avec règles d'auteur | 1 rôle (tout ou rien) |
