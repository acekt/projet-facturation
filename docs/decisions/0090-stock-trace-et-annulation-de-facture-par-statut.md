# ADR-0090: Stock entièrement tracé et annulation d'une facture par statut et avoir complet

## Status

Accepted

## Scope

- Area: Stock (mouvements, fiche article), annulation et suppression des factures, encaissements
- Library or platform: better-sqlite3 12 (transactions imbriquées), Next.js 16 Server Actions (aucune API Next.js nouvelle utilisée), Zod
- Installed version: Next.js 16.4.3, better-sqlite3 12.x
- Related files:
  - `apps/desktop/app/actions/stock.actions.ts`, `apps/desktop/lib/repositories/StockRepository.ts`
  - `apps/desktop/app/actions/service.actions.ts`, `apps/desktop/lib/validations.ts`
  - `apps/desktop/components/pages/stock.tsx`
  - `apps/desktop/app/actions/invoice.actions.ts`, `apps/desktop/lib/repositories/InvoiceRepository.ts`
  - `apps/desktop/lib/services/CreditNoteService.ts`, `apps/desktop/lib/services/InvoiceService.ts`
  - `apps/desktop/app/actions/payment.actions.ts`
  - `apps/desktop/tests/unit/m08-correctifs-stock-annulation.test.ts`
  - `apps/desktop/tests/audit-08/lot-1a/40-stock.audit.test.ts` (type forcé pour le scénario d'attaque K-05)

## Documentation Source

- Context7 source: non disponible dans la session
- Official fallback source: la correction ne touche aucune API de Next.js, d'Electron ou de Supabase. Elle s'appuie sur le comportement documenté de better-sqlite3 : `db.transaction()` imbriquée exécutée en point de sauvegarde (SAVEPOINT), et une exception qui annule toute la transaction externe. Les règles de rôle et d'organisation sont celles de l'ADR-0035 (suppression logique) et de l'ADR-0089 (aucun document perdu).
- Date checked: 2026-11-20

## Context

L'audit fonctionnel de la mission 08 (`docs/audits/mission-08/02-workflow-audit.md`) a mis en évidence sur des bases temporaires :

- **M08-002** : un opérateur pouvait enregistrer seul, par l'action serveur, des « déductions facture » et des « réintégrations avoir » sans document réel (stock 15 → 63).
- **M08-003** : la fiche article modifiait la quantité en stock sans aucun mouvement.
- **M08-004** : le stock initial n'apparaissait pas dans l'historique.
- **M08-005** : un stock et un seuil négatifs étaient acceptés.
- **M08-006** : les mouvements manuels n'étaient pas inscrits au journal d'audit.
- **M08-009** : un type de mouvement inconnu était accepté.
- **M08-010** : un mouvement était accepté sur un article supprimé.
- **M08-011** : les boutons « Entrée » et « Sortie » étaient proposés à l'opérateur, puis refusés avec le message brut « Forbidden ».
- **M08-012** : l'annulation d'une facture ne réintégrait pas le stock, car l'avoir était créé sans article.
- **M08-013** : l'annulation posait `deletedAt`. La facture disparaissait alors de toutes les listes, alors qu'un avoir la référençait.
- **M08-014** : après un avoir partiel, l'annulation n'émettait aucun avoir complémentaire (écart comptable).
- **M08-015** : un paiement était accepté sur un brouillon.
- **Constat du 2026-11-20** : la suppression d'un brouillon émettait un avoir et consommait un numéro d'avoir.
- **M08-017**, régression de la copie de travail par rapport au commit `cabf247` : une facture portant une prestation du catalogue non suivie en stock était refusée (« This service does not track stock »).

## Decision

1. **Mouvements documentaires réservés aux services.** L'action serveur `recordStockMovement` n'accepte que les entrées et sorties manuelles (`INVENTORY_IN`, `INVENTORY_OUT`), et seulement pour un administrateur. Les types `INVOICE_DEDUCTION` et `CREDIT_NOTE_RESTOCK` ne sont produits que par les services Facture, Devis et Avoir, qui appellent directement le dépôt.
2. **Toute variation de stock est un mouvement.**
   - Le stock initial d'un article suivi est une entrée « Stock initial ».
   - Une modification de quantité dans la fiche article est un ajustement (« Ajustement depuis la fiche article »), dans la même transaction que la mise à jour.
   - Les mouvements manuels et les ajustements sont inscrits au journal d'audit (action « Modification »).
   - Le dépôt refuse un type inconnu, ainsi qu'un mouvement manuel sur un article supprimé. Les mouvements documentaires restent possibles sur un article supprimé, par exemple pour la facture d'un devis antérieur.
   - Le stock et le seuil négatifs sont refusés par la validation.
3. **Une facture émise ne se supprime pas : elle s'annule.**
   - L'annulation ne change que le statut (`cancelled`). La facture reste consultable, avec son numéro et le badge « Annulée (Avoir) ».
   - Elle est neutralisée par un avoir qui couvre exactement le reste de la facture. Les montants sont ceux de la facture, diminués de ceux des avoirs déjà émis : aucun recalcul, si bien qu'une remise ou un changement de taux ne bloque ni ne fausse l'annulation (`buildCancellationCreditNotePlan`).
   - Les lignes de l'avoir reprennent les quantités restant à créditer. Une ligne ne porte son article, et donc ne réintègre le stock, que pour les quantités réellement déduites par cette facture (mouvements `INVOICE_DEDUCTION` à son numéro) et pas encore réintégrées.
   - Les montants imposés ne passent que par un 4e argument interne de `CreditNoteService.createCreditNote`, jamais par l'action appelée depuis l'interface.
4. **Seul un brouillon se supprime** (suppression logique, sans avoir ni mouvement de stock, aucun numéro d'avoir consommé).
5. **Garde-fous.** Sont refusés :
   - une deuxième annulation ;
   - l'annulation d'une facture qui a reçu des paiements (règle déjà appliquée par l'interface) ;
   - un paiement sur une facture annulée ou sur un brouillon.
6. **Une prestation non suivie en stock ne produit aucun mouvement à la facturation** (M08-017). Les vraies erreurs de stock (stock insuffisant) continuent d'annuler la facture.
7. **Hors périmètre.** Les factures annulées **avant** cette décision restent masquées dans les bases existantes : leur `deletedAt` est conservé, et aucune migration de données n'est faite. Les rendre visibles relève d'une décision séparée, avec sauvegarde préalable. M08-007, M08-008 et M08-016 ne sont pas traités ici.

### Amendement 1 (2026-11-20) : l'opérateur gère le stock et le livre des comptes, avec traçabilité

Décision de l'utilisateur : un opérateur doit pouvoir gérer le livre des comptes et le stock, à condition que l'on puisse identifier qui a fait quoi.

1. **Stock** : l'action `recordStockMovement` accepte les entrées et sorties **manuelles** d'un administrateur **ou d'un opérateur**. La protection de M08-002 est conservée : les types documentaires (`INVOICE_DEDUCTION`, `CREDIT_NOTE_RESTOCK`) restent refusés à tous les rôles. La page Stock affiche « Entrée » et « Sortie » aux deux rôles. La quantité ne se modifie depuis la fiche article que par l'administrateur, qui gère le catalogue.
2. **Livre des comptes** : l'opérateur saisissait déjà des écritures. Les règles de suppression deviennent les suivantes :
   - l'administrateur peut supprimer toute écriture manuelle ;
   - l'opérateur ne peut supprimer **que les écritures manuelles qu'il a lui-même saisies** ;
   - une écriture liée à une facture ou à un paiement n'est jamais supprimable à la main. Ce contrôle est désormais fait **côté serveur**, et non plus seulement à l'écran.

   La suppression reste logique (`deletedAt`). La trace d'audit indique désormais la nature, le montant et le libellé de l'écriture.
3. **Traçabilité visible** :
   - l'auteur (`created_by`) était déjà enregistré pour chaque mouvement et chaque écriture ;
   - son nom est désormais affiché dans une colonne « Par » de l'historique du stock (et pris en compte par la recherche) et dans une colonne « Saisi par » du livre des comptes ;
   - la fenêtre de détail d'une écriture indique « Saisie par … le … » ;
   - le journal d'audit enregistre l'auteur de chaque mouvement manuel, de chaque ajustement, de chaque écriture et de chaque suppression.
4. **Conséquence sur M08-011** : l'interface et le serveur restent cohérents. Les boutons sont désormais proposés aux deux rôles, et les deux rôles sont acceptés par le serveur.

## Risks

- **Les factures annulées font désormais partie des listes.** Les indicateurs du tableau de bord (`MetricsRepository`) les excluent déjà par leur statut (`CANCELLED`, `ANNULEE`), comme les factures entièrement créditées qui existaient déjà sans `deletedAt`. Toute nouvelle requête de synthèse devra filtrer le statut, et pas seulement `deletedAt`.
- **Réintégration de stock incomplète** : si un ancien avoir partiel a été émis sans article, la réintégration s'aligne sur ce qui a été déduit moins ce qui a été réintégré. Un écart antérieur ne peut pas être reconstitué.
- **Journal d'audit** : l'annulation reste tracée avec l'action `DELETE` (libellé « Facture annulée par avoir »), pour rester compatible avec les traces et les tests existants.
- **Copie de travail** : les correctifs portent sur une copie de travail qui contient d'autres modifications non commitées. Les versions antérieures des fichiers modifiés ont été sauvegardées hors du dépôt avant toute écriture.

## Verification

- `npm run typecheck` (`apps/desktop`) : 0 erreur.
- `tests/unit/m08-correctifs-stock-annulation.test.ts` : 13 tests réussis, sur une base SQLite en mémoire.
- Non-régression sur 26 suites unitaires qui utilisent les modules modifiés :
  - 25 suites passent, dont 72 tests sur 72 pour le second lot ;
  - les 26 échecs de `security/tenant-isolation-hardening` sont les tests rouges volontaires des missions de sécurité (contexte d'organisation, synchronisation, Copilot). Aucun ne porte sur un module modifié, et les tests liés aux factures (D4c, D5 `deleteInvoice`) réussissent ;
  - l'échec de `continuous-audit-ui-rbac-security` (export `executeCopilotQueryAction`) est préexistant.
- Harnais de la mission 08, scénarios des lots 1A et 1B : 71 sur 73 conformes. Les scénarios K-05, K-06, K-08, K-11, S-05, S-06, S-07, F-07, F-08 et F-09 passent désormais. Les 2 échecs restants (C-08 et C-16) sont M08-008 et M08-007, hors périmètre.
- Amendement 1 :
  - `m08-correctifs-stock-annulation.test.ts` passe à 17 tests, tous réussis : mouvements manuels de l'opérateur tracés à son nom ; écritures du livre avec nom de l'auteur ; suppression par l'opérateur limitée à ses écritures ; écriture liée à un paiement non supprimable.
  - Le scénario d'audit K-04 est réécrit selon la nouvelle règle.
  - Le test de mise en page de l'historique (`toast-stock-empty-state`) passe à 8 colonnes.
  - Harnais de la mission 08 : 71 scénarios sur 73 (C-08 et C-16, hors périmètre).
  - `npm run typecheck` : 0 erreur.
- Aucun accès à la base réelle, aucun build, aucun commit.
