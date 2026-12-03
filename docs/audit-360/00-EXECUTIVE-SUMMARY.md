# 00 — Synthèse exécutive de l'audit 360° de Facturier

> **Nature du document.** Audit **statique** du monorepo, réalisé le 30/11/2026. Ce n'est **ni une recette, ni un audit opérationnel de production**.
>
> **Ce qui a été fait** :
> - lecture du code, des configurations, des migrations et de l'historique Git ;
> - aucune exécution de test, de construction, de serveur ou de migration ;
> - aucune ouverture de base ;
> - aucun accès réseau.
>
> **Code examiné** : la copie de travail de `main` (HEAD `cabf247` du 09/11/2026), avec **172 fichiers modifiés et 150 non suivis**.
>
> **Sources** : chaque affirmation renvoie au [registre des preuves](21-EVIDENCE-REGISTER.md). Les résultats de tests cités sont **historiques** (17 au 24/11) et ne sont pas transposés à aujourd'hui.

## 1. Ce qu'est l'application

**Facturier** est un logiciel de facturation et de gestion commerciale pour les PME du **Gabon et de la zone CEMAC** : TVA, TPS et CSS selon la DGI, montants en XAF sans centimes, mentions OHADA. Le projet sert aussi de **projet de soutenance de stage 2026**.

Il suit un modèle « Hub & Spoke » :
- **un poste desktop Windows** (Electron 42 et Next.js 16.4 embarqué, base SQLite locale) qui fonctionne entièrement **hors ligne** ;
- **un Hub web** réservé à l'éditeur : licences, parc de postes, annonces ;
- **un cloud Supabase** pour la synchronisation, **désactivée par défaut** sur le poste.

## 2. Le besoin couvert

Une entreprise y tient tout son cycle commercial et sa trésorerie :
- clients et catalogue ;
- stock ;
- devis, factures numérotées, encaissements, avoirs et remboursements ;
- livre des recettes et dépenses ;
- tableau de bord ;
- journal d'audit ;
- documents A4 et PDF, exports Excel, partage par e-mail ou WhatsApp.

Deux rôles se partagent le poste : **administrateur** et **opérateur**. L'équipe voit tous les documents, et chacun agit sur les siens.

## 3. Comment elle est construite

- **Démarrage** : Electron lance un serveur Next.js **local** (127.0.0.1) dans un processus séparé, puis ouvre une fenêtre isolée (sandbox).
- **Communication** : l'interface parle au serveur **uniquement par des Server Actions**. Il n'y a pas d'API REST ; seule `/api/health` existe.
- **Couches** : le serveur écrit dans SQLite soit par des services (factures, devis, avoirs), soit **directement** dans 14 fichiers d'actions sur 20. L'architecture en couches est donc **hybride** ([03](03-TECHNICAL-ARCHITECTURE.md)).
- **Partage** : le calcul fiscal est **unique et partagé** (`packages/database`), et les droits sont regroupés dans une table unique (`lib/permissions.ts`).
- **Synchronisation** : elle est assurée par un service maison, **`CloudSyncService`**. PowerSync, encore cité par les consignes des agents, **a été retiré** (ADR-0038) : la documentation est contradictoire ([SYN-01](21-EVIDENCE-REGISTER.md)).

## 4. Comment fonctionnent les modules

25 modules desktop et 9 écrans du Hub, détaillés dans [02](02-FUNCTIONAL-ANALYSIS.md). Parcours clés :
- **Devis** : brouillon, en attente, envoyé ou refusé, expiré (calculé), puis converti avec les mêmes contrôles qu'une facture.
- **Facture** :
  - un brouillon reçoit une référence provisoire `BRO-…` ;
  - l'émission attribue le numéro définitif `FAC-NNN/CODE/AAAA`, avec une garde chronologique, et déduit le stock ;
  - l'annulation est réservée à l'administrateur et passe par un avoir.
- **Paiement** :
  - tout opérateur encaisse, dans la limite du reste dû ;
  - chaque encaissement crée une écriture automatique au livre ;
  - l'annulation se fait par l'administrateur, avec un motif.
- **Avoir** : plafonné au montant de la facture. Le remboursement est fait par l'administrateur, **plafonné au trop-perçu**.

## 5. Où sont les données

| Emplacement | Contenu |
|---|---|
| **Poste** | `%APPDATA%\Facturier\data\database.sqlite` (WAL), 22 tables, 14 migrations versionnées. Sauvegarde automatique **vérifiée** chaque jour (7 conservées) et avant chaque migration |
| **Cloud** | 22 tables Supabase et politiques RLS, d'après 8 migrations. **Le schéma réellement déployé est inconnu** |
| **Jamais synchronisés** | Le livre, le stock, les listes personnalisables et les compteurs de numérotation ne quittent pas le poste |

## 6. État des fonctionnalités

Inventaire de 65 fonctionnalités desktop et 5 du Hub, dans [18](18-IMPLEMENTATION-STATUS.md).

| Statut | Desktop |
|---|---:|
| Terminée et validée (preuve indépendante et actuelle) | **0**, faute d'exécution dans cet audit |
| Implémentée, cohérente, validée seulement de façon historique et interne | 47 |
| Partiellement implémentée | 4 |
| Backend seul (aucun écran) | 4 : rattachement d'un poste, duplication de devis, suppression d'avoir, arbitrage des conflits |
| Non implémentée | 5 : **restauration de sauvegarde**, taxes par défaut réglables, synchronisation du livre et du stock, limites de licence, durée hors connexion |
| Cassée ou incohérente | 5 : connexion cloud (F1), listes personnalisables sans contrôle, paramètres exposant le mot de passe SMTP, Copilot sans session (F6), isolation des tenants (F4, F5) |

## 7. Ce qui est testé

- **99 fichiers de tests unitaires** tournent par défaut. Les tests d'intégration (26), de sécurité (4) et E2E (9) **ne tournent jamais** par défaut.
- **Dernières exécutions** (historique) :
  - suite complète le 18/11 : 502 tests réussis sur 531, dont les échecs volontaires de sécurité ;
  - exécutions ciblées vertes le 24/11 ;
  - harnais de 88 scénarios vert le 24/11.
- **67 fichiers de tests ne sont pas versionnés.**
- **Aucun test** contre un vrai Supabase, et aucun test d'installation ou de mise à jour.

## 8. Risques majeurs

1. **Travail non versionné** (critique). Toutes les corrections depuis le 09/11 sont dans la copie locale :
   - intégrité de la synchronisation ;
   - migrations 11 à 14 ;
   - droits, numérotation, sécurité des sessions ;
   - Copilot ;
   - 27 ADR.

   Une construction depuis `main` ou depuis la CI **n'en contiendrait aucune** ([GIT-01](21-EVIDENCE-REGISTER.md)).
2. **Sécurité locale.** Trois défauts confirmés :
   - une session administrateur peut être obtenue sans mot de passe par l'action de connexion cloud (F1) ;
   - le Copilot répond sans session (F6) ;
   - **le mot de passe SMTP de l'entreprise est envoyé à toute session**, opérateur compris ([SEC-01, SEC-05, SEC-06](10-SECURITY-AUDIT.md)).
3. **Hub de `main`.** Le super-administrateur peut être désigné par e-mail (valeur par défaut codée en dur), et la MFA n'est pas obligatoire. Le correctif existe sur la branche F3, **non intégrée** ([SEC-13](10-SECURITY-AUDIT.md)).
4. **Aucune restauration de sauvegarde**, et un RUNBOOK dont les procédures sont fausses : chemin de la base, WAL, tables inexistantes ([OPS-02, OPS-03](15-OPERATIONS-MAINTENANCE.md)).
5. **Isolation des tenants fragile** (F2, F4, F5) et **multi-postes non opérationnel** : numérotation non partagée, conflits sans arbitrage, livre et stock locaux.
6. **Livraison non fiable** :
   - CI vraisemblablement bloquée par la suite de sécurité volontairement rouge ;
   - deux configurations d'installeur contradictoires ;
   - pas de signature ;
   - risque d'embarquer des bases SQLite dans le paquet.

## 9. Maturité

Détail et justifications dans [17](17-TECHNICAL-DEBT-RISKS.md) §3.

**Fonctionnel 3/5, architecture 3, backend 3, données 3, frontend 3, sécurité 2, tests 2, performance 2, documentation 2, exploitation 2, DevOps 1.** Le Hub (fonctionnel) et le cloud déployé sont **non évaluables**.

**Lecture d'ensemble.** Le produit est **fonctionnellement riche et cohérent sur un poste isolé**. Les règles métier sont décidées, tracées et testées. En revanche, il n'est **pas prêt pour une mise en production multi-entreprises ou multi-postes** :
- sa sécurité, sa chaîne de livraison et sa capacité de reprise après incident sont insuffisantes ;
- et surtout, **son état le plus abouti n'est versionné nulle part**.

## 10. Ce qu'il faut faire ensuite

Feuille de route complète dans [19](19-RECOMMENDED-ROADMAP.md).

1. **P0** : versionner le travail après relecture (R-01) ; corriger F1 et F6 ; ne plus exposer le mot de passe SMTP ; intégrer F3 avant tout déploiement du Hub.
2. **P1** :
   - F4, F5 et F2 ;
   - restauration des sauvegardes et nouveau RUNBOOK ;
   - CI exploitable et installeur signé, à configuration unique, sans données embarquées ;
   - révocation des sessions ;
   - mises à jour de sécurité de Next et d'Electron.
3. **Décisions métier préalables au multi-postes** :
   - règle de numérotation entre postes (D1) ;
   - périmètre de synchronisation ;
   - modèle de licence ;
   - nature du projet Supabase (D3) ;
   - sort des brouillons FAC-064 et FAC-065.

## 11. Tableau de synthèse

| Domaine | État réel | Maturité | Confiance de l'évaluation | Risque principal | Priorité |
|---|---|---:|---|---|---|
| Fonctionnel | Cycle commercial complet sur un poste | 3 | Élevée | Restauration absente, multi-postes inopérant | P1 |
| Architecture | Socle Electron/Next solide, couches hybrides | 3 | Élevée | Contrôles dispersés (origine des failles) | P2 |
| Frontend | Écrans reliés, sans données fictives | 3 | Moyenne | Copilot visible sans service ; accessibilité non vérifiée | P2 |
| Backend | Transactions, validation, audit | 3 | Élevée | Gardes manquantes (F1, F6, SMTP) | P0 |
| Données | Migrations sûres en local ; cloud aligné à la main | 3 | Élevée (local) / Faible (cloud) | Migrations 11 à 14 non versionnées ; bundle cloud incomplet | P0 |
| Authentification et accès | bcrypt, HMAC, table des droits | 2 | Élevée | F1, absence de révocation, Hub sans MFA obligatoire | P0 |
| Sécurité | Bonnes bases, défauts confirmés | 2 | Élevée | Élévation de privilège locale ; secret SMTP exposé | P0 |
| Tests | Nombreux tests unitaires, harnais de 88 scénarios | 2 | Moyenne | Hors CI ; non versionnés ; suites non exécutées | P1 |
| DevOps | Construction manuelle hors CI | 1 | Élevée | CI bloquée, pas de signature, configurations contradictoires | P1 |
| Intégrations et synchronisation | Synchronisation non destructive en local ; désactivée par défaut | 2 | Moyenne | F2 ; conflits sans arbitrage ; protection absente de `main` | P1 |
| Performance | Rapide à petit volume (historique) | 2 | Moyenne (historique) | Tout chargé à la connexion | P2 |
| Exploitation | Sauvegardes vérifiées | 2 | Élevée | Pas de restauration ; RUNBOOK faux | P1 |
| Documentation | Riche mais contradictoire | 2 | Élevée | Consignes PowerSync ; RUNBOOK | P2 |
| Hub web | Écrans présents ; garde faible sur `main` | NON ÉVALUABLE / 2 (sécurité) | Faible / Élevée | Accès super-administrateur | P0 si déployé |
| Cloud déployé | Inconnu | NON ÉVALUABLE | — | Divergence avec le dépôt (rapportée le 18/11) | P1 |

## 12. Limites de l'audit

- **Ce qui a été vérifié** : le code, la configuration, les migrations, l'historique et l'état Git, en lecture. La présence et la cohérence des mécanismes. L'origine Git de chaque preuve.
- **Ce qui ne l'a pas été** :
  - le comportement à l'exécution (aucun test ni lancement, par consigne) ;
  - le contenu des bases (par protection) ;
  - le schéma réellement déployé sur Supabase et le Hub en ligne (aucun accès réseau) ;
  - les avis de sécurité des dépendances ;
  - les écrans du Hub un par un ;
  - l'accessibilité.
- **Indépendance des sources** : une partie des sources (missions 08 et 09, ADR 0091 à 0097, catalogue des user stories) a été produite par la même série de travaux que cet audit. Ces sources sont signalées comme internes et ne valent pas preuve indépendante.

La couverture exacte et le contrôle de clôture sont dans [22](22-AUDIT-COVERAGE.md).
