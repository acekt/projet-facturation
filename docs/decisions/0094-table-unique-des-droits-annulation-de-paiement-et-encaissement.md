# ADR-0094: Table unique des droits, annulation d'un paiement avec motif, encaissement par tout opérateur

## Status

Accepted

## Scope

- Area: droits métier (écran et serveur), paiements, factures (mission 09, lot 4)
- Library or platform: Next.js 16.4.3 (actions serveur), better-sqlite3
- Installed version: Next.js 16.4.3, Electron 42.11.2
- Related files:
  - **Droits** : `apps/desktop/lib/permissions.ts` (nouveau)
  - **Serveur** : `apps/desktop/app/actions/payment.actions.ts` (`createPayment`, `deletePayment`), `apps/desktop/app/actions/invoice.actions.ts` (`deleteInvoice`), `apps/desktop/lib/repositories/InvoiceRepository.ts` (référence du paiement)
  - **Écran** : `apps/desktop/components/pages/invoices.tsx`, `apps/desktop/components/pages/invoices/InvoiceDetailsDialog.tsx`, `apps/desktop/components/pages/invoices/InvoiceViews.tsx`, `apps/desktop/components/editor/EditorItemsTable.tsx`
  - **Messages** : `apps/desktop/lib/utils/action-error.ts` (`toUserMessage`)
  - **Tests** : `tests/unit/m09-lot4-corrections-droits.test.ts`, `tests/unit/components/invoice-cancel-payment.test.tsx` ; adaptés : `tests/unit/continuous-audit-ui-rbac-security.test.ts`, `tests/audit-08/lot-1b/30-paiements-avoirs.audit.test.ts` (P-05, P-06)

## Documentation Source

- Context7 source: non disponible dans la session
- Official fallback source : documentation Next.js du projet sur les actions serveur (`node_modules/next/dist/docs/01-app/…`, `'use server'`). Une action exportée est appelable par le client : les droits doivent donc être vérifiés dans l'action elle-même, et non seulement à l'écran.
- Date checked: 2026-11-24

## Context

Analyse à 360° de la mission 09 :

- **C5** : `deletePayment` existait, mais aucun écran ne l'appelait. Un paiement saisi par erreur était donc définitif, et la facture ne pouvait plus être annulée.
- **C8** : l'écran et le serveur décidaient chacun des droits.
  - l'opérateur voyait « Annuler la facture » et « Supprimer le brouillon », puis le serveur refusait ;
  - l'éditeur proposait « Nouveau service » à l'opérateur, alors que le catalogue est réservé à l'administrateur.
- **C9** : la page Factures remplaçait les refus du serveur par « Erreur lors de la suppression » ou de l'enregistrement.

**Décisions de l'utilisateur (2026-11-24)** :
- tout opérateur encaisse n'importe quelle facture émise ;
- l'opérateur supprime ses propres brouillons ;
- l'annulation d'une facture émise reste réservée à l'administrateur.

## Decision

1. **Table unique des droits** (`lib/permissions.ts`), importée par l'écran **et** par les actions serveur :

   | Droit | Règle |
   |---|---|
   | `deleteDraftInvoice` | administrateur, ou auteur du brouillon |
   | `cancelIssuedInvoice` | administrateur |
   | `recordPayment` | administrateur ou opérateur, quel que soit l'auteur de la facture |
   | `cancelPayment` | administrateur |
   | `refundCreditNote` | administrateur (ADR-0093) |
   | `manageCatalog` | administrateur |

   Toute nouvelle règle de droit s'écrit dans ce fichier.
2. **Encaissement.** La restriction « ses propres factures » est retirée. Le paiement, son écriture au livre et la trace d'audit portent le nom de celui qui encaisse.
3. **Annulation d'un paiement** (`deletePayment(id, motif)`) :
   - **Droit et motif** : administrateur, motif de 5 caractères au moins.
   - **Effets** : suppression logique du paiement et de son écriture au livre, statut de la facture recalculé, trace d'audit (montant, référence, facture, motif).
   - **Refus** : si un remboursement d'avoir déjà fait reposait sur ce paiement (cohérence avec ADR-0093).
   - **Écran** : dans la fiche de la facture, colonne « Annuler » visible de l'administrateur seul, puis panneau de confirmation avec motif obligatoire.
4. **Suppression et annulation de facture.** `deleteInvoice` autorise l'auteur d'un brouillon à le supprimer, et réserve l'annulation d'une facture émise à l'administrateur. Les boutons de la liste appliquent la même règle.
5. **Création d'article depuis l'éditeur.** « Nouveau service » n'est proposé qu'à qui peut gérer le catalogue.
6. **Messages.**
   - Les refus du serveur sont affichés tels quels. `toUserMessage` traduit seulement les codes techniques hérités (`Unauthorized`, `Forbidden`, `not found`, `Failed to…`).
   - Les messages de `deleteInvoice`, `createPayment` et `deletePayment` sont rédigés en français.
7. **Référence du paiement.** Elle est désormais incluse dans les paiements de chaque facture : la fiche l'affiche, ce qui permet d'identifier le paiement à annuler.

## Risks

- **Visibilité de l'opérateur.** Il ne voit encore que ses propres factures : la décision sur ce point est attendue au lot 5. L'encaissement d'une facture de collègue est autorisé par le serveur, mais il n'est accessible depuis l'écran qu'une fois ce point tranché.
- **Messages en anglais restants.** D'autres actions renvoient encore des codes en anglais. Ils sont traduits à l'affichage par `toUserMessage` là où ce dernier est utilisé ; la généralisation se fera au lot 7 (nettoyage).

## Verification

- `tests/unit/m09-lot4-corrections-droits.test.ts` (11 tests) :
  - table des droits ;
  - encaissement de la facture d'un collègue, tracé au nom de l'encaisseur ;
  - annulation d'un paiement : réservée à l'administrateur, motif obligatoire, effets sur le paiement, le livre, le statut et l'audit, refus quand un remboursement en dépendait ;
  - brouillon supprimé par son auteur, refusé à un collègue ;
  - facture émise : annulation refusée à l'opérateur et accordée à l'administrateur ;
  - messages affichés et traduction des codes.
- `tests/unit/components/invoice-cancel-payment.test.tsx` (2 tests) : action absente sans le droit, motif exigé, puis transmis.
- **Harnais de la mission 08** : 88 sur 88 (P-05 et P-06 mis à jour selon les règles décidées).
- **Tests de sécurité multi-tenant** : inchangés, 25 échecs volontaires connus.
- **23 fichiers de tests liés** : 149 tests sur 151 réussissent. Les 2 échecs sont dans `continuous-audit-ui-rbac-security.test.ts` : l'un, préexistant, concerne l'alias du Copilot ; l'autre a été corrigé en adaptant le contrôle textuel à la table des droits.
