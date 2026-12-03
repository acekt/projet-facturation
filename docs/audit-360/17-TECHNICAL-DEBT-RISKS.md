# 17 — Dette technique, risques et maturité

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).
>
> **Priorités.**
> - **P0** : sécurité, perte de données ou blocage majeur.
> - **P1** : fonctionnalité centrale ou risque important.
> - **P2** : amélioration importante.
> - **P3** : confort.

## 1. Dette technique

| ID | Description | Preuve | Conséquence | Gravité | Priorité | Recommandation |
|---|---|---|---|---|---|---|
| DET-01 | `lib/services/ExportService.ts` mort. `exportInvoicesToExcel` et `exportQuotesToExcel` sont importés (`invoices.tsx:10`, `quotes.tsx:19`) mais jamais appelés. En-têtes à nom d'entreprise codés en dur | Recherche des appels [H] | Confusion ; deux chaînes d'export | Faible | P3 | Supprimer |
| DET-02 | `lib/api/permissions.ts` sans aucun import (ancienne architecture par routes) | Recherche [H] | Confusion avec `lib/permissions.ts` | Faible | P3 | Supprimer |
| DET-03 | Composants orphelins : `features/invoices/InvoiceFilters.tsx`, `features/quotes/QuoteFilters.tsx`, `components/printable-document.tsx`, `features/invoices/InvoiceDeleteDialog.tsx`, `features/quotes/QuoteDeleteDialog.tsx`. Les pages importent `./invoices/InvoiceDeleteDialog` et `./quotes/QuoteDeleteDialog` | Recherche des imports | Code mort, doublons | Faible | P3 | Supprimer |
| DET-04 | `hooks/useAnimatedNumber.ts` ré-exporte `lib/hooks/useAnimatedNumber.ts` : deux points d'entrée | `hooks/useAnimatedNumber.ts:1-2` [N] | Incohérence des chemins | Faible | P3 | Garder un seul chemin |
| DET-05 | Architecture hybride : SQL dans 14 fichiers d'actions ; contrôles de rôle tantôt dans `Permissions`, tantôt écrits en dur | ARC-01 ; [09](09-AUTHENTICATION-ACCESS-AUDIT.md) §3 | Les règles transverses s'écartent d'un module à l'autre (origine de F4, F6, API-01, SEC-06) | Moyenne | P2 | Garde commune de session, rôle et tenant ; dépôts pour clients, paiements et utilisateurs |
| DET-06 | Fichiers surdimensionnés : 11 fichiers de plus de 750 lignes (`ai-copilot.actions.ts` 1 395, `DataExportModal.tsx` 1 150, `CloudSyncService.ts` 955…) | [04](04-CODEBASE-STRUCTURE.md) §7 | Maintenance difficile | Moyenne | P3 | Découper par responsabilité |
| DET-07 | Le nom d'une entreprise réelle apparaît **en dur** dans un produit générique : 29 occurrences dans `ExportService.ts`, `excel-export.ts`, `ai-copilot.actions.ts`, `DataExportModal.tsx`, `CompanySettingsTab.tsx`, ainsi qu'un jeu de démonstration nommé d'après elle | Recherche [H, M, N] | Fuite de l'identité du client sur d'autres installations ; manque de professionnalisme | Moyenne | P2 | Remplacer par les paramètres de l'entreprise |
| DET-08 | Constantes ou fonctions mortes ou vestigiales : `PAYMENT_METHODS` (`lib/constants.ts:35`, jamais importé ; `LedgerEntryDialog` a sa propre liste) ; `computeQuoteStatus` (`quote-logic.ts:45`, utilisée seulement par des tests) ; `ROLES.OPERATOR`, utilisé dans `MetricsRepository.ts:209` alors que la base n'autorise que `admin` et `user` | Recherche | Règles en double | Faible | P3 | Nettoyer |
| DET-09 | Convention « `any` interdit » non respectée : environ 188 occurrences de `: any` ou `as any` (app 36, components 78, lib 38, Hub 36) | Comptage | Typage affaibli | Moyenne | P3 | Réduction progressive |
| DET-10 | Tests de faible valeur probante : plusieurs suites (`module*`, `continuous-audit-*`, `audit-remediation-*`) vérifient la présence de chaînes dans le code source plutôt qu'un comportement | Échantillon (missions précédentes) | Couverture surestimée | Moyenne | P2 | Remplacer par des tests de comportement |
| DET-11 | Deux sources de types : `lib/types/api.ts` (593 lignes) et `packages/database/src/types` (462 lignes) | Fichiers | Divergences possibles | Faible | P3 | Unifier |
| DET-12 | Schémas local et cloud alignés à la main (liste des colonnes exclues, correspondances de tables) | [08](08-DATABASE-AUDIT.md) DAT-01 | Dérive de schéma (`smtp_host`, rapportée le 18/11) | Moyenne | P2 | Contrat de schéma partagé et testé |
| DET-13 | Pas de lint dans le desktop ; fins de ligne mélangées (LF et CRLF) | [11](11-TESTING-QUALITY-AUDIT.md) §6 ; avertissements de Git | Qualité non outillée | Faible | P3 | ESLint dans le desktop |
| DET-14 | `patch-standalone` réécrit `server.js` après la construction (`process.chdir`) | `package.json` (scripts) | Fragile à chaque mise à jour de Next | Moyenne | P2 | Solution prise en charge par la configuration |
| DET-15 | Client SMTP écrit à la main, et `eval("require")` pour charger `nodemailer` | `SmtpMailer.ts:116-140` | Robustesse et sécurité TLS non éprouvées | Moyenne | P2 | Dépendance éprouvée déclarée |

Aucune dépendance circulaire n'a été mesurée (pas d'outil exécuté) : statut NON VÉRIFIÉ.

## 2. Risques consolidés

| Rang | Risque | Constats | Gravité | Priorité |
|---|---|---|---|---|
| 1 | **Perte ou dispersion du travail non versionné.** Les corrections d'intégrité et de sécurité n'existent qu'en local | GIT-01, SYN-05, DAT-03 | Critique | **P0** |
| 2 | **Élévation de privilège locale et accès sans session** (F1, F6), **mot de passe SMTP exposé** aux opérateurs | SEC-01, SEC-05, SEC-06 | Élevée | **P0** |
| 3 | **Hub déployable depuis `main` sans MFA obligatoire**, avec un super-administrateur désigné par e-mail ; correctif F3 non intégré | SEC-13 | Critique si le Hub est déployé | **P0** |
| 4 | **Aucune restauration** de sauvegarde, et RUNBOOK erroné | OPS-02, OPS-03 | Élevée | **P1** |
| 5 | **Isolation des tenants fragile** (F4, F5, F2) | SEC-02 à SEC-04 | Élevée si le Cloud ou le multi-tenant est utilisé | P1 |
| 6 | **Multi-postes non opérationnel**, pourtant au cœur de la vision « Hub & Spoke » | SYN-02, SYN-11, LIC-04 | Élevée (produit) | P1 |
| 7 | **Chaîne de livraison non fiable** : CI bloquée, configurations contradictoires, pas de signature, possible inclusion de données dans le paquet | DEV-01 à DEV-04, DAT-08 | Moyenne à élevée | P1 |
| 8 | **Licence non contraignante** : pas de limite hors ligne, d'utilisateurs ni d'appareils | LIC-01, LIC-02 | Moyenne (modèle économique) | P2 |
| 9 | **Montée en charge** : tout chargé à la connexion, sans pagination serveur | PERF-01, PERF-02 | Moyenne | P2 |
| 10 | **Documentation de référence contradictoire** (agents, architecture, RUNBOOK) | DOC-01, DOC-02, OPS-03 | Moyenne | P2 |

## 3. Maturité

**Échelle** : 0 absent, 1 embryonnaire, 2 partiel, 3 fonctionnel mais perfectible, 4 mature, 5 mature, documenté et validé.

**Confiance** : *Élevée* si le jugement repose sur le code lu ; *Moyenne* s'il repose sur un échantillon ou sur des résultats historiques ; *Faible* si l'examen a été limité.

| Domaine | Note / 5 | Justification | Confiance |
|---|---:|---|---|
| Fonctionnel (desktop) | **3** | Cycle commercial complet et cohérent : devis, factures, paiements, avoirs, stock, livre. Règles métier décidées et tracées (ADR 0090 à 0097). Il manque la restauration, le multi-postes et les limites de licence. 5 fonctionnalités incohérentes ([18](18-IMPLEMENTATION-STATUS.md)) | Élevée |
| Architecture | **3** | Socle Electron et Next standalone solide (instance unique, contrôle de santé, arrêt propre) ; moteur fiscal unique ; table des droits. Mais couches hybrides et contrôles dispersés | Élevée |
| Frontend | **3** | Écrans complets, reliés au serveur, sans données fictives ; erreurs gérées par des toasts. Navigation sans URL, très gros composants, accessibilité non vérifiée | Moyenne |
| Backend | **3** | Transactions, validation zod, journal d'audit, messages clairs. Gardes inégales (F1, F6, API-01, SEC-06) ; pas de pagination serveur | Élevée |
| Données | **3** | Migrations versionnées avec sauvegarde préalable, montants entiers, contraintes de statut. Tables hors migrations, FK manquantes, schéma cloud aligné à la main, bundle cloud incomplet | Élevée (local) / Faible (cloud) |
| Sécurité | **2** | bcrypt, HMAC, isolation Electron, serveur local, SQL paramétré. Mais F1, F2, F4, F5 et F6 présents, secret SMTP exposé, secrets en clair, Hub de `main` faible, aucune révocation | Élevée |
| Tests | **2** | Nombreux tests unitaires, bancs d'intégrité, harnais de 88 scénarios. Mais seuls les tests unitaires tournent, une suite rouge bloque la CI, 67 tests non commités, aucune exécution récente de la suite complète, aucun E2E en CI | Moyenne |
| DevOps | **1** | Une CI sur tag, probablement bloquée ; constructions manuelles hors CI ; configurations de paquet contradictoires ; pas de signature ; travail non versionné | Élevée |
| Performance | **2** | Rapide à petit volume (mesures historiques). Dégradation forte au-delà de quelques milliers de factures (connexion de 8 à 13 s à 25 000 factures, historique) ; RLS lente | Moyenne (historique) |
| Documentation | **2** | Riche (97 ADR, rapports de mission, catalogue des user stories), mais documents de référence contradictoires (`.antigravity`, `ARCHITECTURE.md`, `RUNBOOK.md`) et 27 ADR non versionnées | Élevée |
| Exploitation | **2** | Sauvegardes vérifiées automatiques, journal, mises à jour prévues. Pas de restauration, RUNBOOK erroné, pas de rotation des journaux, pas de supervision technique | Élevée |
| Hub web | **NON ÉVALUABLE** (fonctionnel) / **2** (sécurité sur `main`) | Écrans non relus un par un ; garde d'accès faible sur `main`, correctif sur la branche F3 | Faible / Élevée |
| Cloud (Supabase) | **NON ÉVALUABLE** | Schéma réellement déployé inconnu ; seules les migrations ont été lues | — |
