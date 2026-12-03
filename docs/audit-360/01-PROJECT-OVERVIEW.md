# 01 — Identité, vision et périmètre du produit

> **Audit statique du monorepo Facturier, 30/11/2026.** Ce n'est ni une recette, ni un audit opérationnel de production.
>
> **Code examiné** : la copie de travail de `main` (HEAD `cabf247` du 09/11/2026), modifications locales comprises.
>
> **Conventions** :
> - Origine des preuves : `[HEAD]`, `[LOCAL-MODIFIÉ]`, `[NON-SUIVI]`, `[AUTRE-WORKTREE:…]`.
> - Statut de chaque constat : CONFIRMÉ, PARTIELLEMENT CONFIRMÉ, NON VÉRIFIÉ, SUPPOSITION, ABSENT ou CONTRADICTOIRE.
> - Les identifiants de constat (`SEC-03`, `SYN-01`…) renvoient au [registre des preuves](21-EVIDENCE-REGISTER.md).

## 1. Identité

| Élément | Valeur observée | Source | Statut |
|---|---|---|---|
| Nom | **Facturier** (`productName: "Facturier"`, `appId: com.facturier.invoicing`) | `apps/desktop/electron-builder.yml` [HEAD] | CONFIRMÉ |
| Nom du monorepo | `facturier-monorepo` | `package.json` [LOCAL-MODIFIÉ] | CONFIRMÉ |
| Domaine métier | Facturation et gestion commerciale pour les PME du Gabon et de la zone CEMAC : devis, factures, règlements, avoirs, stock, trésorerie | `docs/ARCHITECTURE.md`, `.antigravity` §1 et §4 | CONFIRMÉ (documentaire) |
| Réglementation visée | DGI Gabon (TVA 18 %, TPS 9,5 %, CSS 1 %), XAF sans centimes, mentions OHADA (NIF, RCCM) | `packages/database/src/fiscal/index.ts` [HEAD] | CONFIRMÉ dans le code |
| Plateformes | Desktop Windows x64 (Electron 42, NSIS) ; Hub web Next.js ; cloud Supabase | `electron-builder.yml`, `apps/web-hub/package.json` | CONFIRMÉ (configuration) |
| Langue de l'interface | Français | Lecture des composants | CONFIRMÉ |
| Contexte du projet | Projet de soutenance de stage 2026. `rapport_projet_stage.md` est un **gabarit** de rapport d'école, pas une spécification | `rapport_projet_stage.md`, `docs/rapport/03_GUIDE_REDACTION_RAPPORT_INPTIC.md` | CONFIRMÉ |

## 2. Problème adressé et vision reconstituée

**Il n'y a pas de cahier des charges formel dans le dépôt.** La vision est donc reconstituée à partir de trois sources : `docs/ARCHITECTURE.md` (28/10/2026), `.antigravity`, et `PROJECT_BRIEF.md` (18/11/2026, non suivi par Git). Les ADR (`docs/decisions/`, 97 fichiers) complètent.

**Vision documentée : modèle « Hub & Spoke »**

1. **Spoke, le poste desktop**
   - Il fonctionne hors ligne, sur une base SQLite locale.
   - Il sert à la caisse et à la facturation : clients, catalogue, stock, devis, factures, règlements, avoirs, livre de trésorerie, tableau de bord, journal d'audit, PDF, Excel, partage par e-mail ou WhatsApp.
2. **Hub, la plateforme cloud** (Supabase et `apps/web-hub`)
   - Réservé aux super-administrateurs de l'éditeur.
   - Il gère les licences et abonnements, la télémétrie des postes, les alertes, les annonces et les drapeaux de fonctionnalités.
3. **Synchronisation** des données de chaque entreprise du poste vers le cloud.
   - Les documents l'annoncent tantôt « via PowerSync », tantôt via `CloudSyncService`.
   - Le code n'utilise que `CloudSyncService` (constat [SYN-01](21-EVIDENCE-REGISTER.md)).

**Objectifs permanents déclarés** (`PROJECT_BRIEF.md` §1) :
- continuité hors ligne ;
- conformité fiscale ;
- étanchéité entre entreprises (« tenants ») ;
- intégrité comptable : aucun document supprimé physiquement ni renuméroté ;
- interface sobre en français.

## 3. Utilisateurs et rôles

| Profil | Où | Rôle technique | Responsabilités observées dans le code | Source |
|---|---|---|---|---|
| **Administrateur d'entreprise** | Desktop | `admin` | Tout faire, plus quatre droits réservés : utilisateurs, journal d'audit, paramètres, catalogue. Il annule les factures émises et les paiements, et rembourse les avoirs | `apps/desktop/lib/permissions.ts` [NON-SUIVI] |
| **Opérateur** (caissier) | Desktop | `user` | Voir tous les documents ; créer des devis, des factures et des clients ; encaisser n'importe quelle facture émise ; modifier ses propres brouillons ; gérer le stock ; saisir au livre | `lib/permissions.ts`, ADR-0094 et 0097 [NON-SUIVI] |
| **Super-administrateur** de l'éditeur | Hub web uniquement | `superadmin` | Pilotage du parc, des licences et des annonces. Il est **refusé sur le desktop** | `apps/desktop/app/page.tsx:30-34` [HEAD] ; `apps/web-hub/src/lib/auth/dal.ts` [HEAD] |

Le type partagé `UserRole = 'superadmin' | 'admin' | 'user'` se trouve dans `packages/database/src/types/index.ts` [LOCAL-MODIFIÉ].

## 4. Périmètre fonctionnel

Il y a 25 modules desktop et 9 écrans du Hub. Le détail est dans [02-FUNCTIONAL-ANALYSIS.md](02-FUNCTIONAL-ANALYSIS.md), et le statut de chaque fonctionnalité dans [18-IMPLEMENTATION-STATUS.md](18-IMPLEMENTATION-STATUS.md).

| Groupe | Modules |
|---|---|
| Socle | Démarrage Electron, base locale et migrations, installation, connexion et session, navigation |
| Pilotage | Tableau de bord, notifications, livre des comptes, journal d'audit |
| Cycle commercial | Devis, factures, paiements, avoirs, documents A4 et PDF, partage, exports Excel |
| Référentiels | Clients, catalogue, stock, listes personnalisables |
| Administration | Utilisateurs, paramètres, synchronisation Cloud, licence et Hub, Copilot IA |
| Hub web | Vue d'ensemble, entreprises (fiche 360°), licences, finances, adoption, parc et synchronisation, annonces et alertes, sécurité, paramètres, MFA |

## 5. Environnements

| Environnement | Observé | Statut |
|---|---|---|
| **Développement desktop** | `next dev --webpack` (port 3000 à 3009) avec Electron `dev:electron` ; base `apps/desktop/data/database.sqlite` | CONFIRMÉ (scripts, `lib/db.ts`) |
| **Production desktop** | Serveur Next.js « standalone » dans un `utilityProcess` Electron, lié à `127.0.0.1` ; base `%APPDATA%\Facturier\data\database.sqlite` | CONFIRMÉ (code) ; base installée constatée par ses **métadonnées** seulement |
| **Hub web** | `next dev -p 4000`. Aucune configuration de déploiement dans le dépôt : `docs/ARCHITECTURE.md` mentionne Vercel, sans fichier de configuration | NON VÉRIFIÉ |
| **Cloud** | Projet Supabase référencé par les variables d'environnement. Nature réelle (dev ou production) inconnue : décision D3 ouverte dans `CURRENT_STATE.md` §8 | NON VÉRIFIÉ |

## 6. Historique connu

Détail dans [16-GIT-PROJECT-HISTORY.md](16-GIT-PROJECT-HISTORY.md).

- **Dépôt** : 568 commits du 15/05/2026 au 09/11/2026, dont 170 fusions de pull requests et un pic de 204 commits en septembre 2026. Un seul tag : `v1.0.2`.
- **Travail non commité** : depuis le 09/11, tout le travail récent reste local. Les missions d'audit 05, 06, 08 et 09 et leurs corrections ont produit 172 fichiers modifiés et 150 fichiers non suivis.

## 7. Décisions produit principales (ADR)

| ADR | Décision | État dans le code |
|---|---|---|
| 0038 | Retrait de PowerSync au profit de `CloudSyncService` | Cohérent avec le code : PowerSync absent ([SYN-01](21-EVIDENCE-REGISTER.md)) |
| 0089 | Synchronisation non destructive et sauvegardes vérifiées | Présente **uniquement dans la copie locale** ([SYN-05](21-EVIDENCE-REGISTER.md)) |
| 0092 | Synchronisation Cloud activable poste par poste, désactivée par défaut | [NON-SUIVI] |
| 0093 à 0097 | Mission 09 : délai d'inactivité, droits, numérotation à l'émission, cycle des devis, visibilité de l'équipe | [NON-SUIVI] ou [LOCAL-MODIFIÉ] |

## 8. Écarts entre la vision et l'implémentation

| # | Vision documentée | Réalité du code | Statut |
|---|---|---|---|
| V1 | Synchronisation PowerSync (`.antigravity`, `AGENTS.md`) | `CloudSyncService` maison (ADR-0038) | CONTRADICTOIRE |
| V2 | Fonctionnement multi-postes pour une même entreprise | Aucun écran de rattachement d'un second poste ; numérotation locale non synchronisée ; livre et stock non synchronisés | PARTIELLEMENT CONFIRMÉ (voir [13](13-INTEGRATIONS-SYNC-AUDIT.md)) |
| V3 | Licences avec limites d'utilisateurs et d'appareils | Les limites (`max_users`, `max_devices`) existent dans le cloud et s'affichent dans le Hub. Aucune application de ces limites n'a été trouvée | ABSENT (application) |
| V4 | Durée maximale hors connexion (« 14 jours », cité par l'audit 05) | Aucune règle ; la licence vaut « active » par défaut | ABSENT |
| V5 | Hard delete interdit (`.antigravity` §4) | Les suppressions locales des clients et services sont propagées par un `DELETE` physique dans le cloud. Les documents comptables sont protégés | PARTIELLEMENT CONFIRMÉ ([SYN-07](21-EVIDENCE-REGISTER.md)) |
| V6 | Isolation absolue des tenants | Filtre vide si le tenant est absent (F4) ; tenant de repli pris sur le premier administrateur (F5) | CONFIRMÉ (défaut présent) |
| V7 | Secrets « chiffrés par machine » (`docs/ARCHITECTURE.md` §4) | `secrets.json` en clair dans le dossier de données de l'application | CONTRADICTOIRE |
