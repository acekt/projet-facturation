# ADR-0095: Numéro de facture attribué à l'émission, année tirée de la date de la facture, garde chronologique

## Status

Accepted

## Scope

- Area: numérotation fiscale des factures (mission 09, lot 3)
- Library or platform: better-sqlite3 (table `sequences`, colonne `invoices.number` UNIQUE NOT NULL)
- Installed version: Next.js 16.4.3, Electron 42.11.2
- Related files:
  - `apps/desktop/lib/api/numbering.ts` : `getNextNumber(type, documentDate)`, `provisionalInvoiceNumber`, `isProvisionalInvoiceNumber`, garde contre une année déjà close
  - `apps/desktop/lib/services/InvoiceService.ts` : `assertInvoiceDateChronology`, `createInvoice`, `updateDraftInvoice`
  - `apps/desktop/lib/services/QuoteService.ts` : conversion d'un devis (date locale, garde chronologique, numéro)
  - `apps/desktop/components/pages/invoice-editor.tsx` : « Enregistrer Brouillon » crée un brouillon sur le serveur
  - Tests : `tests/unit/m09-lot3-numerotation.test.ts`

## Documentation Source

- Context7 source: non disponible dans la session
- Official fallback source :
  - règles de numérotation du projet (`lib/api/numbering.ts`, « Norme Gabonaise » : `FAC-001/CODE/AAAA`) ;
  - exigence de numérotation continue et chronologique des factures, relevée par l'analyse de la mission 09 (C4).
- Date checked: 2026-11-24

## Context

- **C4** : `InvoiceService.createInvoice` attribuait le numéro **définitif** dès la création, brouillon compris. Dans la base installée, FAC-064 et FAC-065 sont des brouillons qui détiennent déjà leur numéro. Supprimer un brouillon laissait un trou dans la série.
- **Millésime** : l'année du numéro était l'année du jour de saisie, et non celle de la date de la facture.
- **Date en UTC** : la conversion d'un devis datait la facture du jour UTC, donc de la veille entre minuit et 01:00 à Libreville.
- **Décision de l'utilisateur (2026-11-24)** : l'année du numéro suit la date de la facture, avec une garde chronologique.

## Decision

1. **Brouillon.**
   - Il reçoit une référence provisoire `BRO-XXXXXXXXXX` (unique, tirée de son identifiant, sans valeur fiscale).
   - Il ne consomme aucun numéro de la série, et sa date est libre.
2. **Émission**, qu'elle passe par la création directe, la validation d'un brouillon ou la conversion d'un devis :
   - **Garde chronologique** : la date de la facture ne peut être ni dans le futur (date locale), ni antérieure à celle de la dernière facture émise de l'organisation. Les brouillons et les références provisoires ne sont pas comptés.
   - **Numéro définitif** : il est attribué à ce moment ; son année est celle de la date de la facture.
   - **Brouillon validé** : sa référence provisoire est remplacée par le numéro définitif, qui sert aussi aux mouvements de stock.
3. **Série d'une année close** : `getNextNumber` refuse une année antérieure à celle de la série en cours. Avec la garde chronologique, une facture du 31/12 ne peut être émise en janvier que si aucune facture de la nouvelle année n'a encore été émise. Dans ce cas, elle prend le numéro suivant de l'année écoulée, et la série de la nouvelle année démarre à 001 à la première facture datée de cette année.
4. **Conversion d'un devis** : la facture est datée du jour **local**, et non plus du jour UTC.
5. **Devis et avoirs** : leur numérotation est inchangée (année du jour d'émission).
6. **« Enregistrer Brouillon » pour une nouvelle facture** (`components/pages/invoice-editor.tsx`).
   - **Défaut constaté le 2026-11-24 dans l'application construite** : pour une nouvelle facture, le bouton n'écrivait le brouillon que dans le stockage local du poste, avec le message « Brouillon enregistré temporairement ». L'éditeur efface ce stockage à chaque ouverture : le brouillon était perdu dès la sortie de l'éditeur, et n'apparaissait jamais dans la liste des factures. Ce détour évitait sans doute de consommer un numéro définitif.
   - **Correction** : le bouton crée désormais un vrai brouillon sur le serveur, avec sa référence provisoire. Il est visible dans la liste, modifiable, et validé plus tard par « Valider la Facture », qui lui attribue son numéro.

## Risks

- **Anciens brouillons déjà numérotés** (FAC-064 et FAC-065 dans la base installée) : ils gardent leur numéro.
  - S'ils sont émis plus tard, leur numéro sera inférieur à celui de factures datées avant eux : écart de chronologie limité à ces deux cas hérités.
  - S'ils sont supprimés, leur numéro manquera dans la série.
  - Il faut décider de leur sort, les émettre ou non, en connaissance de cause.
- **Factures antidatées** : la garde chronologique interdit désormais de saisir après coup une facture d'une date passée, dès qu'une facture plus récente a été émise. C'est l'effet voulu.
- **Multi-postes** : la série reste propre à chaque poste (`sequences` n'est pas synchronisée, R14). Le préfixe de poste (`FACTURIER_DEVICE_PREFIX`) reste le garde-fou.

## Verification

- `tests/unit/m09-lot3-numerotation.test.ts` (8 tests) :
  - brouillon numéroté `BRO-…` sans consommer la série ;
  - aucun trou après suppression d'un brouillon ;
  - brouillon émis au numéro suivant ;
  - passage d'année (facture du 31/12 émise le 05/01, puis série de la nouvelle année) ;
  - date antérieure refusée, même jour accepté ;
  - date future refusée sans consommer de numéro ;
  - brouillon antidaté refusé à l'émission, sa référence restant provisoire ;
  - conversion d'un devis datée du jour local et numérotée dans la série.
- **23 fichiers de tests liés aux factures et à la numérotation** : 146 sur 146.
- **Harnais de la mission 08** : 88 sur 88.
- **Générateur de démonstration** : il reste fonctionnel (événements chronologiques).
