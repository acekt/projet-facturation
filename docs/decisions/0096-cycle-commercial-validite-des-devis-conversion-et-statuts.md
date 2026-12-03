# ADR-0096: Cycle commercial cohérent — validité unique des devis, conversion alignée, statuts Envoyé et Refusé, statuts normalisés

## Status

Accepted

## Scope

- Area: devis, conversion en facture, statuts de documents, indicateurs (mission 09, lot 2)
- Library or platform: better-sqlite3 (migration versionnée 0014), Next.js 16.4.3
- Installed version: Next.js 16.4.3, Electron 42.11.2
- Related files:
  - **Validité** : `apps/desktop/lib/utils/quote-validity.ts` (nouveau), `apps/desktop/lib/repositories/QuoteRepository.ts`, `apps/desktop/lib/services/QuoteService.ts`, `apps/desktop/lib/services/InvoiceService.ts`, `apps/desktop/lib/repositories/MetricsRepository.ts`, `apps/desktop/components/pages/quotes/QuoteViews.tsx`
  - **Conversion** : `apps/desktop/lib/services/QuoteService.ts` (`convertToInvoice`), `apps/desktop/lib/services/InvoiceService.ts` (`assertActiveClientForInvoice` et `deductStockForItems`, exportés)
  - **Client des devis** : `apps/desktop/app/actions/quote.actions.ts` (`checkQuoteClient`)
  - **Statuts** : `apps/desktop/components/pages/quotes.tsx`, `apps/desktop/components/pages/quotes/QuoteViews.tsx`, `apps/desktop/components/pages/invoices/InvoiceCancelDialog.tsx`
  - **Normalisation** : `apps/desktop/lib/constants.ts`, `apps/desktop/lib/db/migrations/0014_normalize_document_statuses.ts`, `packages/database/src/types/index.ts` (type `InvoiceStatus`)
  - **Date locale** : `components/pages/notifications.tsx`, `components/pages/invoices.tsx`
  - **Tests** : `tests/unit/m09-lot2-cycle-commercial.test.ts` ; adaptés : `tests/unit/m08-correctifs-stock-annulation.test.ts`, `tests/unit/module3-correctif.test.ts`, `tests/audit-08/lot-1b/20-factures.audit.test.ts`, `scripts/demo-seed/global-maintenance.seed.ts`

## Documentation Source

- Context7 source: non disponible dans la session
- Official fallback source :
  - SQLite, fonction `date('now', 'localtime')` (date du fuseau du poste) ;
  - contraintes CHECK des tables `invoices` et `quotes` (migration 0002), respectées par la normalisation : `draft` en minuscules reste l'écriture admise d'un brouillon de facture.
- Date checked: 2026-11-24

## Context

Analyse à 360° de la mission 09 :

- **C7, validité des devis** : quatre règles d'expiration coexistaient.
  - **Serveur** : `new Date(validUntil) < maintenant`, donc expiré à 01:00 le dernier jour.
  - **Écran** : expiré seulement le lendemain.
  - **Indicateurs** : dates UTC.
  - **`computeQuoteStatus`** : 30 jours après la date du devis, fonction utilisée seulement par des tests.

  En conséquence, un devis était inconvertible pendant toute sa dernière journée. Le serveur affichait aussi « expiré » à la place de « refusé » ou de « brouillon ».
- **C3, conversion d'un devis**. Rectification : la conversion contrôlait déjà le stock avant de convertir. Ses défauts réels étaient les suivants :
  - **déduction** : un `catch` vide avalait toute erreur de déduction de stock ;
  - **contrôle** : il ne filtrait pas par organisation, et rapprochait aussi des lignes par leur nom, lignes qui n'étaient ensuite jamais déduites ;
  - **client** : son activité n'était pas vérifiée.
- **Client inactif** : un devis pouvait être créé, ou modifié, pour un client inactif.
- **Statuts « Envoyé » et « Refusé »** : aucun écran ne permettait de les donner.
- **Normalisation des statuts** :
  - **« annulée »** : la valeur était écrite `CANCELLED` ou `cancelled` selon le chemin. Le classement des meilleurs clients comparait avec `cancelled` et comptait donc les factures annulées ;
  - **retard** : il était parfois enregistré (`OVERDUE`) ;
  - **date du jour** : le retard, les notifications et la date proposée pour un paiement utilisaient la date UTC.
- **Décisions de l'utilisateur (2026-11-24)** :
  - les statuts « Envoyé » et « Refusé » sont exposés ;
  - l'annulation d'une facture rouvre le devis d'origine, et la fenêtre l'annonce.

## Decision

1. **Validité unique** (`isQuoteValidityExpired`, `effectiveQuoteStatus`).
   - **Règle** : un devis est valable jusqu'à la **fin du jour** `validUntil`, heure locale.
   - **Statuts concernés** : seuls les devis « En attente » et « Envoyé » peuvent devenir « Expiré ».
   - **Application** : la même règle est utilisée par l'affichage, la conversion (depuis la page Devis ou depuis l'éditeur), les indicateurs (`date('now', 'localtime')`) et le menu d'actions.
2. **Conversion alignée sur l'éditeur.** `QuoteService.convertToInvoice` appelle `assertActiveClientForInvoice` et `validateDocumentItemsAndStock` (organisation, doublons, stock) avant toute écriture. Il déduit le stock par `deductStockForItems` : prestations non suivies ignorées, et toute vraie erreur annule la conversion.
3. **Client des devis** (`checkQuoteClient`) : un client existant, non supprimé et actif est exigé, à la création comme à la modification.
4. **Statuts « Envoyé » et « Refusé ».** Le menu d'un devis propose :
   - « Marquer comme envoyé », pour un devis en attente et non expiré ;
   - « Marquer comme refusé », pour un devis en attente ou envoyé, non expiré.

   Les transitions sont contrôlées par `validateQuoteStatusTransition` (un devis refusé est final) et tracées au journal d'audit.
5. **Annulation d'une facture issue d'un devis.** Le devis d'origine redevient « En attente », et la fenêtre d'annulation l'annonce avec son numéro. Si l'option de suppression est cochée, elle annonce sa suppression.
6. **Statuts normalisés.**
   - **Constantes** : `INVOICE_STATUS.CANCELLED` vaut `CANCELLED` ; le type partagé `InvoiceStatus` l'admet.
   - **Migration 0014** : elle remplace les statuts de facture hérités (`OVERDUE`, `pending`, `sent`, `open`, `paid`, `partially_paid`, `partial`) par le statut **recalculé** à partir des paiements et des avoirs. Elle uniformise `cancelled` en `CANCELLED` et `BROUILLON` en `draft`, et ramène les variantes de devis au vocabulaire de l'application. Elle met à jour `updated_at` pour la synchronisation, et elle est idempotente.
   - **Retard** : il se calcule à partir de l'échéance ; il n'est plus enregistré.
7. **Date du jour locale** pour le retard (indicateurs, notifications, liste des factures) et pour la date proposée d'un paiement.

## Risks

- **Effet de la migration 0014 sur la base installée** (simulé sur une copie le 2026-11-24) : FAC-030, FAC-038 et FAC-045 passent de `OVERDUE` à `UNPAID`. Elles restent affichées en retard, puisque le retard est calculé. Rien d'autre ne change. Une sauvegarde est faite automatiquement avant la migration.
- **Statuts hérités restants** : des lectures tolérantes (`OVERDUE`, `PENDING`…) subsistent dans des filtres et dans le Copilot. Elles sont sans effet après la migration, et leur nettoyage relève du lot 7.
- **`computeQuoteStatus`** : la règle des 30 jours reste du code mort, utilisé seulement par des tests (lot 7).

## Verification

- `tests/unit/m09-lot2-cycle-commercial.test.ts` (11 tests) :
  - règle de validité : dernier jour valable, lendemain expiré, statuts refusé et brouillon préservés ;
  - conversion le dernier jour acceptée, puis refusée le lendemain ;
  - conversion : stock insuffisant refusé sans facture ni numéro consommé, stock déduit sinon, client devenu inactif refusé ;
  - devis pour client inactif refusé à la création et à la modification ;
  - transitions en attente → envoyé → refusé, retour refusé, trace d'audit ;
  - classement des clients sans les factures annulées ;
  - migration 0014, idempotence comprise.
- **51 fichiers de tests liés** : tous les tests passent, à l'exception de deux échecs connus, sans rapport avec ce lot :
  - l'alias du Copilot ;
  - `settings-validation` n° 6 : il attend `sessionTimeout ≥ 1`, alors que la copie de travail admet 0 (« Jamais ») avant ce lot.

  Trois assertions attendaient `cancelled` ; elles ont été alignées sur `CANCELLED`.
- **Harnais de la mission 08** : 88 sur 88 (F-07 aligné sur `CANCELLED`).
- **Générateur de démonstration** : il fonctionne.
- **Tests de sécurité multi-tenant** : inchangés, 25 échecs volontaires connus.
