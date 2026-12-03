# ADR-0097: L'équipe voit tous les documents et n'agit que sur les siens ; brouillons de devis sur le serveur ; rien d'identifiant sur le poste

## Status

Accepted

## Scope

- Area: visibilité des documents par rôle, brouillons de devis, données conservées sur le poste (mission 09, lot 5)
- Library or platform: Next.js 16.4.3 (actions serveur), Zustand (`persist`), better-sqlite3
- Installed version: Next.js 16.4.3, Electron 42.11.2
- Related files:
  - **Visibilité** : `apps/desktop/lib/repositories/InvoiceRepository.ts` et `QuoteRepository.ts` (`findAll`), `apps/desktop/app/actions/invoice.actions.ts` (`getInvoiceById`), `quote.actions.ts` (`getQuoteById`), `credit-note.actions.ts` (`getCreditNotes`, `createCreditNote`), `payment.actions.ts` (`getPayments`)
  - **Droits** : `apps/desktop/lib/permissions.ts` (`issueCreditNote`, `manageOwnQuote`)
  - **Brouillons de devis** : `apps/desktop/lib/validations.ts` (`quoteSchema.status`), `apps/desktop/app/actions/quote.actions.ts` (`createQuote`, `updateQuote`), `apps/desktop/lib/services/QuoteService.ts` (conversion refusée pour un brouillon), `apps/desktop/components/pages/quote-editor.tsx`
  - **Poste** : `apps/desktop/lib/store.ts` (`partialize`), `apps/desktop/lib/store/slices/settingsSlice.ts`, `apps/desktop/components/pages/protected-app-shell.tsx`
  - **Tests** : `tests/unit/m09-lot5-visibilite-equipe.test.ts`

## Documentation Source

- Context7 source: non disponible dans la session
- Official fallback source :
  - Zustand, middleware `persist` (option `partialize` : seules les clés renvoyées sont écrites dans le stockage) ;
  - actions serveur Next.js (`'use server'`) : une action exportée est appelable par le client, donc chaque écriture vérifie elle-même ses droits.
- Date checked: 2026-11-24

## Context

- **C10** : l'opérateur ne voyait que ses propres factures, devis, avoirs et paiements, mais voyait toute la trésorerie dans le livre des comptes. Au lot 4, l'utilisateur a autorisé tout opérateur à encaisser n'importe quelle facture, ce que l'écran rendait impossible.
- **Décision de l'utilisateur (2026-11-24)** : « tout voir, agir sur les siens ». Le tableau de bord de l'opérateur reste centré sur ses propres chiffres.
- **Brouillons de devis** : pour un nouveau devis, « Enregistrer Brouillon » ne gardait le brouillon que sur le poste, où il était perdu à la réouverture de l'éditeur. C'est le même défaut que pour les factures (lot 3). `createQuote` ne savait d'ailleurs pas créer de brouillon : le statut était forcé à « En attente » et l'éditeur n'envoyait pas le statut demandé.
- **Données sur le poste** :
  - les brouillons de facture et de devis (client, lignes, prix) étaient enregistrés dans le stockage local à chaque frappe, sans jamais être relus ;
  - l'état « lu » des notifications était commun à tous les utilisateurs du poste.

## Decision

1. **Lecture ouverte à l'équipe.** Les listes et les consultations par identifiant des factures, devis, avoirs et paiements ne filtrent plus par auteur ; elles restent filtrées par organisation.
2. **Écriture réservée à l'auteur ou à l'administrateur**, vérifiée par le serveur et par l'écran, à partir de `lib/permissions.ts`.
   - **Devis** : modification, envoi, refus et conversion (règles déjà en place).
   - **Brouillons de facture** : modification et suppression (lot 4).
   - **Avoirs** : émission seulement sur ses propres factures (`issueCreditNote`, nouveau contrôle du serveur).
   - **Encaissement** : ouvert à tout opérateur (lot 4).
3. **Tableau de bord** : les indicateurs de l'opérateur restent ses propres chiffres (`MetricsRepository` inchangé).
4. **Brouillons de devis sur le serveur.**
   - **Enregistrement** : « Enregistrer Brouillon » crée un devis au statut `draft`.
   - **Génération** : « Enregistrer le Devis » le fait passer « En attente ».
   - **Restrictions** : un brouillon ne peut être ni envoyé ni converti.
5. **Rien d'identifiant sur le poste.** Le stockage local ne garde que la présentation des listes (`viewFormat`) et les notifications lues, rangées par utilisateur (`readNotificationIdsByUser`). Les clés `invoiceDraft` et `quoteDraft` n'y sont plus écrites. À la mise à jour, l'ancien état « lu » commun est repris une seule fois, pour le premier utilisateur qui se connecte.

## Risks

- **Confidentialité interne.** Chaque opérateur voit désormais le chiffre d'affaires facturé de ses collègues et de l'entreprise, à travers les listes. C'est l'effet voulu par la décision.
- **Volume.** Les listes de l'opérateur contiennent toutes les factures de l'organisation. Les performances à gros volume restent le constat de la mission 05.
- **Notifications.** L'opérateur voit les retards de toutes les factures de l'équipe, ce qui est cohérent avec l'encaissement ouvert à tous.

## Verification

- `tests/unit/m09-lot5-visibilite-equipe.test.ts` (8 tests) :
  - un opérateur voit les factures, devis, paiements et avoirs d'un collègue, en liste et par identifiant ;
  - il ne modifie, ne marque ni ne convertit le devis d'un collègue ;
  - il n'émet pas d'avoir sur la facture d'un collègue, mais peut l'encaisser ;
  - il ne supprime pas le brouillon d'un collègue ;
  - son tableau de bord ne compte que ses propres encaissements ;
  - un brouillon de devis n'est ni envoyable ni convertible, puis passe « En attente » une fois généré ;
  - l'état « lu » des notifications est propre à chaque utilisateur ;
  - seules `viewFormat` et `readNotificationIdsByUser` sont enregistrées sur le poste.
