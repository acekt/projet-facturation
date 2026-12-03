# 11 — Tests et assurance qualité

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).
>
> **Aucun test n'a été exécuté pendant cet audit.** Tout résultat cité est **historique**, avec sa source, sa date et sa branche. Un résultat historique n'est **jamais transposé** à la copie de travail du 30/11/2026 : le code a changé depuis la plupart de ces exécutions.
>
> **Aucun taux de couverture n'est annoncé** : aucun rapport de couverture n'existe dans le dépôt.

## 1. Inventaire des suites

Les comptages portent sur les fichiers `*.test.ts(x)` et `*.spec.ts`. Les « cas » sont les appels `it(` et `test(` comptés dans chaque fichier, à titre indicatif.

| Suite | Outil | Emplacement | Fichiers | Exécutée par défaut (`npm test`) ? | Objectif |
|---|---|---|---:|---|---|
| Unitaires desktop | Vitest 4 (jsdom, forks, un seul worker) | `apps/desktop/tests/unit/**` | 99 | **Oui** : `include: ['tests/unit/**/*.{test,spec}.{ts,tsx}']` (`vitest.config.ts:8`) | Logique métier, actions sur base temporaire, composants |
| Intégration desktop | Vitest | `apps/desktop/tests/integration/` | 26 | **Non** : hors du motif `include`. 17 d'entre elles sont aussi en quarantaine (ADR-0006) | Anciennes routes API ; RBAC ; parcours |
| Sécurité desktop | Vitest | `apps/desktop/tests/security/` | 4 | **Non** | Force brute, RBAC |
| Isolation multi-tenant | Vitest | `apps/desktop/tests/unit/security/tenant-isolation-hardening.test.ts` [NON-SUIVI] | 1 (41 cas) | Oui, et **volontairement rouge** | Comportement attendu pour F1, F2, F4, F5, F6 |
| Intégrité | Vitest | `apps/desktop/tests/unit/integrity/` [NON-SUIVI] | 6 | Oui | Sauvegarde WAL, arrêt propre, synchronisation non destructive, deux installations |
| Performance | Vitest (configuration dédiée) | `tests/performance/`, `tests/performance/audit-05/` | 3 + 6 | Non | Bancs de mesure |
| E2E | Playwright | `apps/desktop/tests/e2e/` | 9 | Non. Absent aussi de la CI | Parcours administrateur et opérateur sur `localhost:3050` |
| Harnais de la mission 08 | Vitest + Playwright (configurations dédiées) | `apps/desktop/tests/audit-08/` [NON-SUIVI] | 13 | Non | 88 scénarios fonctionnels |
| Hub | Vitest | `apps/web-hub/tests/` | 8 | Oui, par `turbo run test` | Sécurité de la connexion, licences, rendu des pages, synchronisation et finances |
| Base cloud | pgTAP | `supabase/tests/database/tenant_isolation_rls.test.sql` [NON-SUIVI] | 1 | Non : CLI Supabase et labo local | RLS |
| Base cloud (branche F3) | pgTAP + script de concurrence | [AUTRE-WORKTREE:facturier-sec-f3] `supabase/tests/database/…` (810 lignes), `supabase/tests/concurrency/attach_member_race.sh` | 2 | Non | F3 et E1 |

**Origine Git des tests desktop.**

| Origine | Fichiers |
|---|---:|
| HEAD | 94 |
| LOCAL-MODIFIÉ | 15 |
| NON-SUIVI | 67 |

Les tests ajoutés par les missions 06, 08 et 09 (`m08-*`, `m09-lot*`, `integrity/*`, `session-idle-guard`, `cloud-sync-preference`…) sont **tous non commités**.

## 2. Ce que couvrent les tests unitaires (par thème)

| Thème | Fichiers représentatifs (origine) | Remarque |
|---|---|---|
| Calcul fiscal | `fiscal-calculations` (45 cas, HEAD), `phase1-fiscal-math` (15), `math-logic` (16), `fiscal` | Le thème le mieux couvert |
| Statut des factures | `updateInvoiceStatus` (24, HEAD), `invoiceStatus`, `invoices-pagination-and-cancelled-badge` | — |
| Numérotation | `numbering` (HEAD), `m09-lot3-numerotation` (NON-SUIVI) | — |
| Cycle commercial | `m09-lot2-cycle-commercial`, `m09-lot5-visibilite-equipe`, `draft-and-item-service-link` (NON-SUIVI) | — |
| Paiements et avoirs | `payment-history`, `CreditNoteService`, `m09-lot1-securite-tresorerie`, `components/invoice-cancel-payment` | — |
| Stock | `stock-management`, `m08-correctifs-stock-annulation` (17), `components/stock-history-isolation` | — |
| Droits | `permissions`, `rbac-and-password`, `security-audit-rbac`, `m09-lot4-corrections-droits`, `continuous-audit-ui-rbac-security` | — |
| Session | `session-idle-guard`, `supabase-session-logout` | — |
| Synchronisation | `cloud-sync`, `cloud-sync-preference`, `hub-channel`, `sync-telemetry-license`, `integrity/sync-*` | Avec Supabase simulé (`tests/helpers/fake-supabase.ts`) : **aucun test contre un vrai Supabase** |
| Migrations | `sqlite-migrations-hardening`, `m08-018-settings-tenant` | — |
| Packaging et démarrage | `packaging-standalone-tracing`, `main-server-own-health`, `main-single-instance-splash`, `pages-no-db-at-prerender`, `phase3-packaging-autoupdater` | Statiques : ils lisent la configuration et les fichiers |
| Sauvegarde | `backup`, `integrity/backup-wal-restore` | « restore » y désigne un contrôle de relecture, **pas une restauration dans l'application** |
| Copilot | `ai-copilot` (14, NON-SUIVI) | — |

**Pertinence.** Plusieurs fichiers nommés `module*-*`, `continuous-audit-*` ou `audit-remediation-*` vérifient la **présence de chaînes dans le code source** (lecture de fichiers), et non un comportement. Leur valeur probante est faible. Statut : PARTIELLEMENT CONFIRMÉ (lecture d'un échantillon pendant les missions précédentes ; non relu ligne à ligne ici).

## 3. Résultats historiques disponibles

| Date | Périmètre | Résultat | Branche / code | Source | Limites de la preuve |
|---|---|---|---|---|---|
| 17/11/2026 | pgTAP F3 ; concurrence ; tests du Hub | 151/151 ; 260/260 ; 76/76 | Branche `security/f3-rls-platform-admins`, labo Supabase **local** | `CURRENT_STATE.md` §4 et §6 [R] | Hors `main` ; pas d'environnement distant |
| 17/11/2026 23:54Z | Suite unitaire desktop complète, avant la mission 06B | 512 tests : 483 réussis, 29 échoués | Copie de travail de `main` au 17/11 | `CURRENT_STATE.md` §6, à partir des fichiers JSON de résultats | Code modifié depuis |
| 18/11/2026 01:55Z | Suite unitaire desktop complète, après la mission 06B | 531 tests : 502 réussis, 29 échoués. Détail : 26 dans `tenant-isolation-hardening` (volontaires), 1 dans `continuous-audit-ui-rbac-security`, 1 dans `generic-placeholders`, 1 dans `settings-validation` | Copie de travail au 18/11 | idem | Code modifié depuis |
| 18/11/2026 | `tsc --noEmit` desktop ; `quality:decisions` | 0 erreur ; 88 fiches valides | Copie de travail au 18/11 | `CURRENT_STATE.md` §6 [R] | Il y a désormais 97 fiches |
| 24/11/2026 | Tests liés au lot 1 de la mission 09 | 44 fichiers, 274 tests réussis ; suite d'isolation : **25** échecs volontaires (B6 résolu) ; harnais 08 : 88/88 | Copie de travail au 24/11 | ADR-0093 [NON-SUIVI] (source interne à la mission 09) | Exécution **ciblée**, pas la suite complète |
| 24/11/2026 | Lot 4 | 23 fichiers : 149 sur 151, avec 2 échecs dans `continuous-audit-ui-rbac-security` ; isolation : 25 ; harnais : 88/88 | idem | ADR-0094 | Ciblé |
| 24/11/2026 | Lot 3 | 23 fichiers : 146 sur 146 ; harnais : 88/88 | idem | ADR-0095 | Ciblé |
| 24/11/2026 | Lot 2 | 51 fichiers : tout réussit sauf 2 échecs connus ; isolation : 25 ; harnais : 88/88 | idem | ADR-0096 | Ciblé |
| 20 au 24/11/2026 | Vérifications visuelles Playwright sur l'application **construite**, avec une **copie** de la base, réseau limité à 127.0.0.1 | Parcours vérifiés lot par lot (connexion, création visible, numérotation `BRO-` puis `FAC-`, encaissement par un opérateur…) | Installeur construit à partir d'une copie isolée du dépôt | Rapports des missions 08 et 09 | Pas de rapport de test standardisé ; parcours choisis |

**Aucune exécution** :
- n'a eu lieu après le 24/11 ;
- n'a lancé la CI ;
- n'a lancé de tests E2E dans la CI ;
- n'a visé un vrai Supabase ;
- n'a testé une restauration de sauvegarde dans l'application, qui n'existe pas.

## 4. Les quatre niveaux, séparés

| Niveau | Constat |
|---|---|
| **Tests écrits** | 99 fichiers unitaires desktop, 26 d'intégration, 4 de sécurité, 9 E2E, 9 de performance, 13 du harnais 08, 8 du Hub, 1 pgTAP (plus 2 sur la branche F3) |
| **Tests exécutés** (historique) | Suite unitaire desktop complète au plus tard le 18/11 ; exécutions ciblées le 24/11 ; Hub et pgTAP le 17/11 sur la branche F3. Les tests d'intégration, de sécurité et E2E du desktop n'ont pas d'exécution récente documentée |
| **Tests réussis** (historique) | Voir le §3. Les 25 ou 26 échecs volontaires et 2 à 3 échecs préexistants sont connus |
| **Parcours réellement validés** | Uniquement les parcours vérifiés visuellement les 20-24/11 sur l'application construite avec une **copie** de la base. Il n'y a **aucune validation en conditions réelles d'exploitation** |

## 5. Scénarios manquants

- **Restauration d'une sauvegarde** : la fonctionnalité est absente.
- **Synchronisation contre un vrai Supabase**, avec la RLS du schéma réellement déployé.
- **Multi-postes réel** : deux installations sur deux machines.
- **Mise à niveau d'une base installée ancienne**, de la version 10 vers la version 14, sur une base volumineuse.
- **Installeur** : installation, mise à jour, désinstallation (avec conservation des données).
- **E2E en CI.**
- **Concurrence côté desktop** : deux fenêtres ou deux utilisateurs sur le même poste.
- **Révocation de session** : désactivation d'un utilisateur connecté.
- **SMTP réel**, sur les ports 465 et 587.

## 6. Qualité outillée

| Outil | État |
|---|---|
| TypeScript strict | Configuré ; dernière vérification sans erreur le 18/11 (historique) |
| ESLint | **Seulement dans le Hub** (`apps/web-hub/eslint.config.mjs`). Le script `lint` de Turborepo n'a pas de cible dans le desktop |
| ADR | `npm run quality:decisions` (`scripts/check-decision-records.js`). Non exécuté dans cet audit |
| Santé du desktop | `scripts/check-desktop-health.mjs`. Contenu non relu en détail : NON VÉRIFIÉ |
| CI | `release.yml` exécute `typecheck`, `test` et `quality:decisions`, **uniquement sur tag**. Comme la suite unitaire inclut la suite volontairement rouge, le job `verify` **échouerait**, ce qui **bloquerait toute publication**. C'est une INTERPRÉTATION fondée sur les résultats historiques ([DEV-01](21-EVIDENCE-REGISTER.md)) |
