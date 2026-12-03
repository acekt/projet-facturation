# ADR-0093: Délai d'inactivité de session appliqué, et remboursement d'avoir réservé à l'administrateur et plafonné au trop-perçu

## Status

Accepted

## Scope

- Area: authentification et session, avoirs et trésorerie (mission 09, lot 1)
- Library or platform: Next.js 16.4.3 (actions serveur, `proxy.ts` sur le runtime Node.js), better-sqlite3
- Installed version: Next.js 16.4.3, Electron 42.11.2
- Related files:
  - **Session** : `apps/desktop/lib/api/session-activity.ts` (nouveau), `apps/desktop/lib/api/auth.ts` (`getSession`), `apps/desktop/lib/db.ts` (résolveur du délai), `apps/desktop/app/actions/auth.actions.ts` (`touchSessionActivity`, `loginUser`, `logoutUser`), `apps/desktop/components/auth/session-idle-guard.tsx` (nouveau), `apps/desktop/components/pages/protected-app-shell.tsx`, `apps/desktop/app/login/login-client.tsx`
  - **Avoirs** : `apps/desktop/app/actions/credit-note.actions.ts` (`refundCreditNoteAction`), `apps/desktop/lib/services/CreditNoteService.ts`, `apps/desktop/lib/utils/counters.ts` (`getInvoiceOverpayment`, `isCreditNoteRefundDue`), `apps/desktop/components/pages/credit-notes.tsx`, `apps/desktop/components/features/credit-notes/CreditNoteViews.tsx` et `CreateCreditNoteModal.tsx`, `apps/desktop/components/pages/notifications.tsx`, `apps/desktop/components/layout/navigation.tsx`
  - **Tests** : `tests/unit/m09-lot1-securite-tresorerie.test.ts`, `tests/unit/components/session-idle-guard.test.tsx` ; adaptés : `tests/unit/CreditNoteService.test.ts` (message), `tests/audit-08/lot-1b/30-paiements-avoirs.audit.test.ts` (A-03)

## Documentation Source

- Context7 source: non disponible dans la session
- Official fallback source :
  - `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md` : depuis la version 16, le proxy s'exécute par défaut sur le runtime Node.js ;
  - cookies Next.js, modifiables seulement dans une action serveur ou un gestionnaire de route, et non pendant le rendu.
- Date checked: 2026-11-24

## Context

Analyse à 360° de la mission 09 (`docs/audits/mission-09-analyse-360/01-analyse-360-desktop.md`) :

- **C1** : le délai d'inactivité (`settings.sessionTimeout`, 60 min par défaut, réglable dans l'assistant et dans Paramètres > Sécurité) était enregistré, mais lu par aucun code. Le cookie de session reste valable 7 jours.
- **C2** : `refundCreditNoteAction` sortait de la caisse le montant total de l'avoir, sans vérifier ce que le client avait payé. Un avoir sur une facture impayée, qui ne fait que réduire la dette, produisait donc une sortie d'argent. L'opérateur pouvait rembourser seul.
- **Gardes sur la création d'un avoir** :
  - la garde « facture annulée » comparait avec `'cancelled'` en minuscules, alors que le calcul du statut écrit `'CANCELLED'` : elle ne jouait jamais ;
  - aucune garde du serveur n'interdisait un avoir sur un brouillon, qui réintégrerait un stock jamais sorti.
- **Rôle déduit de l'e-mail** : en repli Cloud, une adresse commençant par `admin@` recevait le rôle administrateur (test de sécurité B6).

**Décision de l'utilisateur (2026-11-24)** : le remboursement d'un avoir est réservé à l'administrateur.

## Decision

1. **Délai d'inactivité, appliqué côté serveur.**
   - **Vérification** : `getSession` refuse une session dont la dernière activité date de plus que le délai, avec 90 s de marge.
   - **Registre d'activité** : il est partagé dans le processus (`globalThis`), parce que Next charge `getSession` dans plusieurs paquets (proxy, rendu, actions).
   - **Lecture du délai** : `lib/api/auth.ts` ne dépend pas de la base, car il est utilisé par `proxy.ts`. Le délai est fourni par un résolveur que `lib/db.ts` enregistre, avec un cache de 30 s ; défaut 60 min ; 0 = jamais.
   - **Ce qui prolonge la session** : seule une activité réelle, signalée par l'interface (`touchSessionActivity`), et la connexion. Les appels de fond (synchronisation, rechargement de données) lisent la session sans la prolonger.
2. **Délai d'inactivité, appliqué côté interface.** `SessionIdleGuard`, monté dans la coquille de l'application :
   - il observe clavier, souris et défilement, et signale l'activité au serveur au plus une fois par minute ;
   - à l'échéance, il ferme la session (trace d'audit « Déconnexion automatique après inactivité ») et ramène à la connexion avec un message ;
   - il vérifie toutes les 15 s et au retour de veille.
3. **Remboursement d'un avoir.**
   - **Droit** : réservé à l'administrateur.
   - **Montant** : le plus petit entre le montant de l'avoir et le trop-perçu de la facture. Trop-perçu = paiements + avoirs − total TTC, diminué des remboursements déjà inscrits au livre (catégorie « Remboursement Avoir Client »).
   - **Aucun trop-perçu** : refus explicite, car l'avoir réduit ce que le client doit.
   - **Date** : celle de l'écriture est la date locale.
4. **Une seule règle « remboursement dû »** (`isCreditNoteRefundDue`), partagée par :
   - la page des avoirs : bouton « Rembourser », et classement « À rembourser (trop-perçu) » ou « Imputé sur facture » ;
   - les notifications ;
   - le badge du menu.
5. **Création d'un avoir** : refus sur une facture annulée, quelle que soit la casse du statut, et sur un brouillon. La fenêtre de création applique le même filtre.
6. **Rôle déduit de l'e-mail supprimé** : plus de promotion par le préfixe `admin@`, ni dans `syncSupabaseSession` ni dans l'écran de connexion. Le rôle reçu du navigateur (test B2) reste un constat ouvert de la mission sécurité.

## Risks

- **Registre en mémoire** : un redémarrage du serveur interne réinitialise l'activité. La session ouverte repart alors pour un délai complet, ce qui reste acceptable sur un poste local.
- **Avoirs déjà remboursés avant ce changement** : les remboursements faits sans trop-perçu ne sont pas corrigés rétroactivement. Les écritures du livre restent telles quelles, et un administrateur peut les examiner (catégorie « Remboursement Avoir Client »).
- **Avoirs ouverts sur des factures sans trop-perçu** : ils s'affichent désormais « Imputé sur facture », sans changement en base.

## Verification

- `tests/unit/m09-lot1-securite-tresorerie.test.ts` (14 tests) :
  - **délai d'inactivité** : expiration, prolongation par la seule activité réelle, réglage « Jamais », absence de réglage ;
  - **remboursement** : opérateur refusé, facture impayée refusée sans écriture, facture soldée, plafond au trop-perçu en cas de paiement partiel, second avoir ;
  - **gardes** : brouillon et facture annulée en majuscules ;
  - **règle « remboursement dû »**.
- `tests/unit/components/session-idle-guard.test.tsx` (4 tests) : fermeture à l'échéance, activité qui repousse l'échéance, réglage « Jamais », session expirée signalée par le serveur.
- **Harnais de la mission 08** : 88 sur 88 (scénario A-03 mis à jour selon la nouvelle règle).
- **Tests de sécurité multi-tenant** : les échecs volontaires passent de 26 à 25, B6 étant résolu.
- **Générateur de démonstration** : il reste fonctionnel.
- **44 fichiers de tests liés** : 274 tests réussis, après mise à jour du message attendu dans `CreditNoteService.test.ts`.
