# 02 — Analyse fonctionnelle et métier

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).
>
> **Sources**
> - Le code de la copie de travail.
> - Le catalogue des user stories de la mission 09 (`docs/audits/mission-09-analyse-360/02-catalogue-modules-et-user-stories.md` [NON-SUIVI], 30/11), revérifié ici sur les points structurants.
> - Les ADR 0090 à 0097, qui fixent les règles métier décidées par l'utilisateur en novembre.
>
> **Pour chaque module**, ce document distingue :
> - **(a)** le code présent ;
> - **(b)** le code relié à un parcours ;
> - **(c)** les tests disponibles ;
> - **(d)** les validations historiques ;
> - **(e)** ce qui n'est pas vérifiable.
>
> Le statut détaillé de chaque fonctionnalité est dans [18-IMPLEMENTATION-STATUS.md](18-IMPLEMENTATION-STATUS.md).

## 1. Carte des modules

| # | Module | Sous-modules | Utilisateurs | Dépend de |
|---|---|---|---|---|
| M01 | Socle Electron | Instance unique, splash, serveur interne, IPC, mises à jour | Tous | — |
| M02 | Base locale et sauvegardes | Migrations, sauvegarde quotidienne, sauvegarde avant migration | Système | M01 |
| M03 | Installation | Assistant en 6 étapes ; rattachement d'un poste (sans écran) | Gérant | M02 |
| M04 | Connexion et session | Connexion locale ou cloud, inactivité, changement de mot de passe | Tous | M02, M23 |
| M05 | Coquille | Navigation, recherche Ctrl+K, thème, cloche | Tous | M04 |
| M06 | Tableau de bord | Vue administrateur ou opérateur, graphiques, périodes | Tous | M10 à M13 |
| M07 | Notifications | Retards, stock, avoirs à rembourser | Tous | M11, M13, M19 |
| M08 | Livre des comptes | Saisies, catégories, justificatifs, écritures automatiques | Tous | M12, M13 |
| M09 | Journal d'audit | Filtres, pagination | Administrateur | Tous |
| M10 | Devis | Brouillon, en attente, envoyé, refusé, expiré, converti | Tous | M17, M18 |
| M11 | Factures | Brouillon `BRO-`, émission `FAC-`, annulation | Tous | M10, M17 à M19 |
| M12 | Paiements | Encaissement, annulation avec motif | Tous ; annulation par l'administrateur | M11, M08 |
| M13 | Avoirs | Retour, geste commercial, remboursement, suppression | Auteur de la facture et administrateur | M11, M19, M08 |
| M14 | Documents A4 et PDF | Aperçu, impression, PDF | Tous | M10, M11, M13 |
| M15 | Partage | E-mail SMTP, WhatsApp | Tous | M14 |
| M16 | Exports Excel | Factures, devis, avoirs, clients | Tous | — |
| M17 | Clients | Fiche, statut actif ou inactif, historique | Tous ; suppression par l'administrateur | — |
| M18 | Catalogue | Prestations et articles | Administrateur | — |
| M19 | Stock | Entrées et sorties, historique, alertes | Tous | M18 |
| M20 | Listes personnalisables | Catégories, modes, motifs | Tous | — |
| M21 | Utilisateurs | Création, rôle, suspension, retrait | Administrateur | M04 |
| M22 | Paramètres | Entreprise, facturation, banque, sécurité, système | Administrateur (lecture pour l'opérateur) | — |
| M23 | Synchronisation Cloud | Réglage par poste, synchronisation périodique | Administrateur | M04, Supabase |
| M24 | Licence et Hub | Statut de licence, annonces, drapeaux | Système | M23 |
| M25 | Copilot IA | Questions, préremplissage | Tous | Clé d'IA |
| H01 à H09 | Hub web | Vue d'ensemble, entreprises, licences, finances, adoption, parc et synchronisation, annonces et alertes, sécurité, paramètres | Super-administrateur | Supabase |

## 2. Fiches par module

Chaque fiche donne l'objectif, les règles, les parcours, les cas alternatifs et d'erreur, les statuts, les données, et les cinq niveaux de preuve (a) à (e).

### M10 — Devis

- **Objectif** : proposer un prix avant la vente.
- **Règles**
  - Le client doit être actif.
  - **« Enregistrer Brouillon »** crée un brouillon côté serveur, qui n'est ni envoyable ni convertible.
  - **« Enregistrer le Devis »** le passe « En attente ».
  - Un devis est valable jusqu'à la **fin du jour** de sa date de validité (date locale), puis il devient « Expiré ».
  - « Marquer envoyé », « Marquer refusé » et la conversion sont réservés à l'auteur ou à l'administrateur (`manageOwnQuote`).
  - La conversion applique les mêmes contrôles que l'émission d'une facture (client actif, stock suffisant, chronologie).
- **Cas d'erreur** : client inactif ; stock insuffisant à la conversion ; conversion d'un brouillon refusée ; licence en lecture seule.
- **Statuts** : `draft` → `EN_ATTENTE` → `ENVOYE` → (`REFUSE` | `CONVERTI`) ; `EXPIRE` est un état **calculé** (`lib/utils/quote-validity.ts`).
- **Données** : `quotes`, `quote_items`.
- **Niveaux de preuve**
  - (a) `quote.actions.ts`, `QuoteService.ts`, `quote-logic.ts`, `quote-validity.ts`, `quote-editor.tsx`, `quotes/*`.
  - (b) Relié au parcours, sauf la **duplication**, qui n'a pas d'écran.
  - (c) `m09-lot2-cycle-commercial`, `m09-lot5-visibilite-equipe`, `QuoteService` (intégration, non exécuté par défaut).
  - (d) Lot 2 de la mission 09 : 51 fichiers verts le 24/11 (ADR-0096) ; parcours visuel sur l'application construite.
  - (e) Rien de spécifique.

### M11 — Factures

- **Objectif** : facturer, conformément à la DGI.
- **Règles**
  - Un brouillon reçoit une référence provisoire `BRO-…`, sans toucher au stock.
  - L'émission attribue le numéro définitif `FAC-NNN/CODE/AAAA` et déduit le stock.
  - L'année du numéro est celle de la **date de la facture**.
  - **Garde chronologique** : la date ne peut être ni future, ni antérieure à la dernière facture émise (ADR-0095).
  - Une facture émise ne se modifie plus.
  - L'annulation est réservée à l'administrateur et n'est possible que **sans paiement**. Elle crée un avoir pour le reste dû, réintègre le stock, et remet le devis d'origine « En attente », ce qui est annoncé à l'utilisateur.
- **Statuts** : `draft` → `UNPAID` → `PARTIALLY_PAID` → `PAID` ; `CANCELLED`. Le **retard est calculé** à partir de l'échéance (migration 0014, `invoice-logic.ts`).
- **Données** : `invoices`, `invoice_items`, `sequences`, `stock_movements`.
- **Niveaux de preuve**
  - (a) `InvoiceService.ts`, `invoice.actions.ts`, `numbering.ts`, `invoice-editor.tsx`, `invoices/*`.
  - (b) Relié au parcours.
  - (c) `m09-lot3-numerotation`, `updateInvoiceStatus`, `invoices-pagination-and-cancelled-badge`, `m08-correctifs-stock-annulation`.
  - (d) 146/146 le 24/11 (ADR-0095) ; vérification visuelle `BRO-…` puis `FAC-069` sur l'application construite (mission 09, lot 3).
  - (e) Deux anciens brouillons de la base installée (FAC-064 et FAC-065) portent un numéro définitif : décision en attente.

### M12 — Paiements

- **Règles**
  - Tout membre de l'équipe peut encaisser **n'importe quelle** facture émise (`recordPayment`).
  - Le montant est plafonné au reste dû, avoirs déduits.
  - Chaque paiement crée automatiquement une écriture au livre et recalcule le statut de la facture.
  - L'annulation est réservée à l'administrateur, avec un motif d'au moins 5 caractères. Elle est refusée si un remboursement en dépend.
- **Modes** : espèces, virement, chèque, Airtel Money, Moov Money (liste personnalisable).
- **Niveaux de preuve**
  - (a) `payment.actions.ts` (SQL direct), `PaymentDialog.tsx`, `InvoiceDetailsDialog.tsx`.
  - (b) Relié au parcours.
  - (c) `payment-history`, `components/invoice-cancel-payment`, `m09-lot4-corrections-droits`.
  - (d) Lot 4 : 149/151 le 24/11 ; parcours visuel « opérateur encaisse la facture d'un collègue ».
  - (e) Unicité de la référence `REG-` aléatoire.

### M13 — Avoirs et remboursements

- **Règles**
  - Un avoir est émis par l'auteur de la facture ou par l'administrateur.
  - Le cumul des avoirs est plafonné au montant de la facture.
  - Aucun avoir n'est possible sur un brouillon ou une facture annulée.
  - Pour un retour de marchandise, le stock est réintégré.
  - Le **remboursement** est réservé à l'administrateur, **plafonné au trop-perçu**, et crée une sortie au livre. S'il n'y a pas de trop-perçu, l'avoir est « Imputé sur facture ».
  - La suppression d'un avoir ressort le stock réintégré, ou est refusée si ce stock a été revendu. Cette action n'a pas d'écran.
- **Statuts** : `open`, `applied`, `cancelled`.
- **Niveaux de preuve**
  - (a) `CreditNoteService.ts`, `credit-note.actions.ts`, `features/credit-notes/*`.
  - (b) Relié au parcours, sauf la suppression.
  - (c) `CreditNoteService`, `m09-lot1-securite-tresorerie`, `m08-007-008-016`.
  - (d) Lot 1 : 274 tests verts le 24/11 (ADR-0093).
  - (e) Remboursements faits **avant** ADR-0093 : à examiner dans la base, non vérifié ici.

### M17, M18, M19 — Clients, catalogue, stock

- **Clients**
  - Nom unique (contrôlé dans le code) ; modification partielle.
  - Un client inactif ne peut plus recevoir de document.
  - La suppression est réservée à l'administrateur, et seulement sans facture impayée.
  - Un client créé apparaît immédiatement dans la liste, mis en évidence (M08-024).
- **Catalogue**
  - Géré par l'administrateur (`manageCatalog`) ; le bouton est masqué pour l'opérateur.
  - Prestations sans stock, articles avec stock.
- **Stock**
  - Historique **propre à chaque article**.
  - Entrées et sorties manuelles avec motif ; mouvements documentaires automatiques.
  - Le stock ne peut pas devenir négatif.
- **Niveaux de preuve**
  - (a) `client.actions.ts`, `service.actions.ts`, `stock.actions.ts`, `StockRepository.ts` et les écrans.
  - (b) Relié au parcours.
  - (c) `m08-024-creation-visible`, `m08-007-008-016`, `stock-management`, `components/stock-history-isolation`.
  - (d) Missions 08 et 09.
  - (e) Le stock **n'est pas synchronisé**.

### M08 — Livre des comptes

- **Règles**
  - Les saisies manuelles (dépense ou recette) ont une catégorie personnalisable et un justificatif en image facultatif.
  - L'opérateur supprime **ses** saisies, l'administrateur toutes.
  - Les écritures **automatiques** (« Ventes & Facturation », « Remboursement Avoir Client ») ne se suppriment que par l'annulation du paiement ou du remboursement concerné.
- **Niveaux de preuve**
  - (a) `ledger.actions.ts`, `LedgerRepository.ts`, `ledger.tsx` (860 l.).
  - (c) `account-ledger`, `ledger-ui-wiring`.
  - (e) Le livre n'est pas synchronisé.

### M04 et M21 — Session et utilisateurs

Voir [09](09-AUTHENTICATION-ACCESS-AUDIT.md). Points fonctionnels :

- **Délai d'inactivité** réglable de 15 min à 4 h, ou jamais (défaut : 60 min).
- **Changement de mot de passe** imposé à la première connexion.
- **Administrateurs** : impossible de se supprimer soi-même ou de retirer le dernier administrateur actif.

### M22 et M23 — Paramètres et Cloud

- **Paramètres** : 5 onglets (Entreprise avec SMTP, Facturation, Banque, Sécurité, Système). Les taxes par défaut des éditeurs sont **codées en dur**.
- **Cloud** : désactivé par défaut ; l'administrateur l'active pour ce poste uniquement (ADR-0092). Voir [13](13-INTEGRATIONS-SYNC-AUDIT.md).

### M24 et M25 — Licence, Hub et Copilot

- **Licence** : active par défaut sans Cloud. Le mode lecture seule (licence expirée ou suspendue) ne bloque que la création de devis, de factures et d'avoirs.
- **Copilot** : implémenté, mais sans clé d'IA dans l'installeur ; la décision d'activation est attendue (lot L7).

### H01 à H09 — Hub web

Écrans d'administration de la plateforme, protégés par `requireSuperadmin` :
- tenants et fiche 360° ;
- licences (offres, limites, prolongation, suspension) ;
- finances ;
- adoption ;
- parc et synchronisation ;
- annonces et alertes ;
- sécurité et audit ;
- paramètres.

Le comportement détaillé de chaque écran est NON VÉRIFIÉ ([06](06-FRONTEND-AUDIT.md) §7).

## 3. Processus métier (diagrammes des mécanismes observés)

### 3.1 Du devis à la facture

```mermaid
stateDiagram-v2
  [*] --> draft : Enregistrer Brouillon
  [*] --> EN_ATTENTE : Enregistrer le Devis
  draft --> EN_ATTENTE : modification + enregistrement
  EN_ATTENTE --> ENVOYE : Marquer envoyé (auteur/admin)
  EN_ATTENTE --> REFUSE : Marquer refusé
  ENVOYE --> REFUSE : Marquer refusé
  EN_ATTENTE --> CONVERTI : Convertir (client actif, stock, chronologie)
  ENVOYE --> CONVERTI : Convertir
  EN_ATTENTE --> EXPIRE : fin du jour de validité (calculé)
  ENVOYE --> EXPIRE : fin du jour de validité (calculé)
  CONVERTI --> EN_ATTENTE : annulation de la facture issue du devis
```

### 3.2 Cycle de vie d'une facture

```mermaid
stateDiagram-v2
  [*] --> draft : Enregistrer Brouillon (BRO-…, pas de stock)
  [*] --> UNPAID : Générer la Facture (numéro FAC-…, stock déduit)
  draft --> UNPAID : émission (numéro attribué à ce moment)
  draft --> [*] : suppression (auteur ou admin)
  UNPAID --> PARTIALLY_PAID : paiement partiel
  UNPAID --> PAID : paiement total
  PARTIALLY_PAID --> PAID : solde
  PAID --> PARTIALLY_PAID : annulation de paiement (admin, motif)
  PARTIALLY_PAID --> UNPAID : annulation de paiement
  UNPAID --> CANCELLED : annulation (admin, sans paiement) → avoir, stock réintégré
  note right of UNPAID : « En retard » = calculé (échéance dépassée), pas un statut stocké
```

### 3.3 Paiement, avoir et remboursement

```mermaid
flowchart TD
  F["Facture émise"] --> P["Encaisser (tout opérateur)<br/>plafond = total - payé - avoirs"]
  P --> L1["Écriture livre IN<br/>« Ventes & Facturation »"]
  P --> S["Statut recalculé"]
  F --> A["Avoir (auteur/admin)<br/>cumul ≤ total facture"]
  A --> R{"Payé > net dû ?"}
  R -- oui --> RB["Rembourser (admin)<br/>≤ trop-perçu"] --> L2["Écriture livre OUT<br/>« Remboursement Avoir Client »"]
  R -- non --> IMP["Imputé sur facture<br/>(aucune sortie de caisse)"]
  P --> X["Annuler le paiement (admin, motif ≥ 5)"]
  X -->|refusé si un remboursement en dépend| P
```

### 3.4 Stock

```mermaid
flowchart LR
  E["Entrée / sortie manuelle<br/>(motif, auteur)"] --> M[("stock_movements")]
  FE["Émission de facture"] -->|"sortie"| M
  AV["Avoir de retour"] -->|"réintégration"| M
  SA["Suppression d'avoir (admin)"] -->|"ressortie ou refus si revendu"| M
  CA["Annulation de facture"] -->|"réintégration"| M
  M --> Q["services.stockQuantity ≥ 0"]
  Q --> AL["Alertes : rupture / seuil"]
```

### 3.5 Installation et connexion

```mermaid
flowchart TD
  L["Lancement"] --> I{"Application initialisée ?"}
  I -- non --> W["Assistant 6 étapes → premier admin"] --> S["Session"]
  I -- oui --> LG["Écran de connexion"]
  LG --> LC{"Cloud activé ?"}
  LC -- non --> LL["loginUser : bcrypt, 5 essais / 15 min"] --> S
  LC -- oui --> CC["Connexion Supabase (navigateur)"] --> SS["syncSupabaseSession (rôle/tenant fournis par le client : F1)"] --> S
  S --> FP{"Changement de mot de passe imposé ?"}
  FP -- oui --> CP["Dialogue de changement"] --> APP["Application"]
  FP -- non --> APP
  APP --> IDLE["Inactivité > délai → déconnexion"]
```

### 3.6 Gestion des utilisateurs

```mermaid
flowchart LR
  ADM["Administrateur"] --> C["Créer : nom, identifiant, e-mail, rôle,<br/>mot de passe généré, changement imposé"]
  ADM --> R["Changer le rôle"]
  ADM --> SU["Suspendre / réactiver"]
  ADM --> RT["Retirer (désactivation, historique conservé)"]
  R & SU & RT --> G{"Dernier admin actif ou soi-même ?"}
  G -- oui --> NO["Refusé"]
  C -->|"Cloud activé"| PC["pending_cloud_members (mot de passe chiffré)<br/>→ création cloud à la prochaine synchronisation"]
```

## 4. Écarts fonctionnels principaux

| Écart | Module | Statut |
|---|---|---|
| Aucune restauration de sauvegarde dans l'application | M02 | ABSENT |
| Multi-postes non opérationnel (pas d'écran de rattachement, numérotation et livre non partagés, conflits sans arbitrage) | M03, M23 | PARTIELLEMENT IMPLÉMENTÉ |
| Limites d'utilisateurs et d'appareils, durée hors connexion | M24 | ABSENT |
| Copilot sans clé et sans activation explicite | M25 | PARTIELLEMENT IMPLÉMENTÉ |
| Duplication de devis, suppression d'avoir : sans écran | M10, M13 | BACKEND SEUL |
| Listes personnalisables : aucun contrôle de rôle, aucune trace d'audit | M20 | IMPLÉMENTÉ, mais incohérent avec le modèle de droits |
| Mot de passe oublié : uniquement par le Cloud | M04 | PARTIEL |
