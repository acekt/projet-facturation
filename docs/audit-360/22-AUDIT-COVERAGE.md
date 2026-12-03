# 22 — Couverture de l'audit, limites et contrôle de clôture

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit opérationnel de production.

## 1. Périmètre et méthode

| Élément | Valeur |
|---|---|
| Périmètre | Monorepo complet : `apps/desktop` en profondeur ; `apps/web-hub`, `packages/*`, `supabase/` et la CI ; les worktrees uniquement pour leurs écarts avec `main` |
| Code de référence | Copie de travail de `main` au 30/11/2026 (HEAD `cabf247` + 172 fichiers modifiés + 150 non suivis) |
| Autorisé | Lecture de fichiers ; recherches (`grep`) ; commandes Git en lecture seule avec `GIT_OPTIONAL_LOCKS=0` ; métadonnées (taille, date) des fichiers sensibles ; écriture **uniquement** dans `docs/audit-360/` et dans le dossier temporaire de session, hors du dépôt |
| Exclu par consigne | Tests, typecheck, construction, serveur, Electron, migrations, ouverture de base (même en lecture), accès réseau, Supabase distant, opérations Git qui modifient le dépôt, installation de paquets, lecture de la valeur des secrets |

## 2. Indicateurs de couverture

Aucun pourcentage n'est donné : chaque indicateur est exprimé en « éléments identifiés / éléments examinés », avec la méthode utilisée.

| Indicateur | Identifiés | Examinés | Méthode et remarque |
|---|---:|---:|---|
| Applications | 2 | 2 | Desktop en profondeur ; Hub : garde d'accès, client administrateur et gardes des actions. Écrans du Hub non relus un par un |
| Packages partagés | 2 | 2 | `database` (fiscal, types) ; `ui` (inventaire seulement) |
| Modules desktop | 25 | 25 | Fiches dans [02](02-FUNCTIONAL-ANALYSIS.md) |
| Écrans du Hub | 9 + 5 pages techniques | 0 en détail | NON VÉRIFIÉ (comportement) |
| Fonctionnalités inventoriées | 70 (65 desktop + 5 Hub) | 70 | Statut attribué à chacune ([18](18-IMPLEMENTATION-STATUS.md)) |
| Tables locales (SQLite) | 22 | 22 | Responsabilité, colonnes clés, intégrité ([08](08-DATABASE-AUDIT.md)) |
| Tables cloud (migrations) | 22 | 22 au niveau du nom et du rôle | Colonnes et politiques RLS non détaillées une par une ; schéma déployé NON VÉRIFIÉ |
| Migrations desktop | 14 | 14 | Extraction des changements de schéma ; la migration 0007 n'a pas été détaillée |
| Migrations Supabase | 8 + 1 bundle (+3 sur la branche F3) | 8 + 1 (+3 au niveau de la liste) | Comptage des objets créés |
| Routes HTTP desktop | 1 (`/api/health`) | 1 | — |
| Server Actions desktop | 74 fonctions dans 20 fichiers | 74 (présence des contrôles) ; environ 12 relues ligne à ligne | Comptage des gardes par fichier ; lecture détaillée des actions sensibles (authentification, paramètres, synchronisation, Copilot, paiements, configuration initiale) |
| Canaux IPC | 14 | 14 | Contrôle `validateSender` ; 3 lus en détail |
| Fichiers d'actions et de requêtes du Hub | 10 | 10 (garde seulement) | Comptage de `requireSuperadmin` |
| Intégrations | 9 | 9 (code) / 0 (fonctionnement) | Aucune intégration n'a été exercée |
| Fichiers de test | Environ 172 (desktop 163 avec harnais et configurations, Hub 8, pgTAP 1) | 172 inventoriés / 0 exécuté | Résultats historiques sourcés ([11](11-TESTING-QUALITY-AUDIT.md)) |
| Domaines d'audit demandés | 18 | 18 traités | Parties non évaluables listées au §3 |
| Constats enregistrés | Environ 120 identifiants (ARC, SYN, LIC, SEC, AUTH, API, DAT, DEV, OPS, INT, UI, PERF, DET, GIT, DOC) | — | [21](21-EVIDENCE-REGISTER.md) |

## 3. Zones non vérifiées et pourquoi

| Zone | Raison | Statut |
|---|---|---|
| Comportement à l'exécution (tous les parcours) | Aucune exécution, par consigne | NON VÉRIFIÉ ; seuls des résultats historiques sont cités |
| Contenu des bases locales (dev, installée, sauvegardes) | Protection des données | NON VÉRIFIÉ ; métadonnées seulement |
| Schéma et politiques RLS réellement déployés sur Supabase, Hub en ligne | Aucun accès réseau ni distant | NON ÉVALUABLE |
| Vulnérabilités des dépendances | Pas d'accès réseau | NON ÉVALUABLE ; signalements du 18/11 rapportés tels quels |
| Écrans du Hub, un par un | Priorité donnée au desktop et à la sécurité du Hub | NON VÉRIFIÉ |
| Corps SQL complet de chaque politique RLS et fonction | Temps d'audit | PARTIELLEMENT VÉRIFIÉ (inventaire) |
| Accessibilité (contraste, clavier, lecteurs d'écran) | Non vérifiable statiquement | NON VÉRIFIÉ |
| Dépendances circulaires | Aucun outil exécuté | NON VÉRIFIÉ |
| Priorité entre les deux configurations electron-builder | Comportement de l'outil non testé | CONTRADICTOIRE |
| Contenu réel d'un paquet construit (présence de `data/`) | Aucune construction ni extraction | SUPPOSITION |
| Comportement détaillé de `CloudSyncService` dans HEAD | Lecture limitée au constat de l'absence de `sync_conflicts` | PARTIELLEMENT CONFIRMÉ |
| 97 ADR | Seules les ADR citées ont été lues | PARTIELLEMENT VÉRIFIÉ |

### Indépendance des sources

Les missions 08 et 09, les ADR 0091 à 0097 et le catalogue des user stories ont été produits par la même série de travaux, du 20 au 30/11. Ils sont cités comme **sources internes**, jamais comme preuves indépendantes.

### Questions ouvertes pour l'utilisateur

1. **D3** : le projet Supabase configuré est-il la production ?
2. Le Hub est-il déployé, et depuis quelle branche ?
3. Le `SESSION_SECRET` présent dans `apps/web-hub/.env.example` a-t-il servi dans un environnement réel ([SEC-20](10-SECURITY-AUDIT.md)) ?
4. Comment découper le versionnement du travail local (R-01) ?
5. Que faire des anciens brouillons FAC-064 et FAC-065, et quelle règle de numérotation entre postes adopter (D1) ?

## 4. Contrôle de cohérence des livrables

| Contrôle | Résultat |
|---|---|
| Présence des 23 livrables `00` à `22` | Les 23 existent, plus `AUDIT-SESSION-HANDOFF.md` |
| Liens internes entre documents | Tous se résolvent : vérification par extraction des liens `](…)` et test d'existence |
| Identifiants de constats cités | Tous définis dans un document : [21](21-EVIDENCE-REGISTER.md) ou le document de domaine indiqué |
| Données sensibles dans les livrables | Aucune adresse e-mail, URL de projet, clé ou nom de compte. Le nom du dépôt GitHub et le nom de l'entreprise cliente ont été masqués |
| Mention « Audit statique, ni recette ni audit de production » | Présente en tête de chaque document |

## 5. Contrôle de clôture (phase 7)

Comparaison entre l'**empreinte initiale** (30/11, 22:34, `scratchpad\audit360-empreinte-initiale\`) et l'**état de clôture** (`scratchpad\audit360-empreinte-cloture\`). Les deux dossiers sont hors du dépôt.

| Vérification | Méthode | Résultat |
|---|---|---|
| Intégrité de l'empreinte initiale | `sha256sum -c` du manifeste | **Intacte** |
| HEAD | `git rev-parse HEAD` | **Identique** (`cabf247…`) |
| Stashes, worktrees, branches, références, tags | Comparaison des listes | **Identiques** (5 sur 5) |
| `git status` hors `docs/audit-360/` | `git status --porcelain=v2 -uall`, comparaison ligne à ligne | **Identique** |
| Nouveaux éléments | Fichiers non suivis apparus | **Uniquement les 24 fichiers de `docs/audit-360/`** (23 livrables et le document de reprise) |
| Fichiers ordinaires préexistants | SHA-256 des 322 fichiers modifiés ou non suivis au départ | **322 sur 322 identiques** |
| Fichiers sensibles du dépôt | Existence, taille et date de modification des 155 fichiers (`.env*`, `*.sqlite*`, `*.db`), sans lecture | **Identiques** |
| `%APPDATA%\Facturier` (base installée) | Existence, taille et date de modification des 5 136 fichiers, sans lecture | **5 136 sur 5 136 identiques** |
| Paquets installés, configuration, base, déploiement | Aucune commande d'installation, de construction, de migration ni réseau n'a été lancée | **Aucun changement** possible de ce fait. Les fichiers de configuration suivis font partie des 322 fichiers ou de HEAD, tous identiques |

**Incident de méthode, sans effet sur le dépôt.** La première comparaison des SHA-256 a signalé à tort des écarts : le marqueur binaire `*` de `sha256sum` sous Windows avait été mal analysé. La vérification a été refaite avec `sha256sum -c` : 322 sur 322 identiques. La sortie erronée est conservée hors du dépôt (`11-tentative1-format-errone.txt`).

**Conclusion du contrôle.** Aucun fichier applicatif, aucune configuration, aucune base, aucun élément Git préexistant n'a été modifié par l'audit. Les seuls ajouts sont les documents de `docs/audit-360/`.

## 6. Conclusion sur les limites

**Ce que cet audit établit avec confiance** : l'architecture réelle, l'organisation du code, le modèle de données local, les mécanismes de sécurité et leurs défauts présents dans le code, l'état Git, la chaîne de livraison configurée, et les écarts entre documentation et code.

**Ce qu'il n'établit pas** :
- que les fonctionnalités marchent **aujourd'hui** ;
- l'état réel du cloud et du Hub en ligne ;
- les performances actuelles ;
- la vulnérabilité réelle des dépendances.

Pour passer du statut « IMPLÉMENTÉE MAIS NON VALIDÉE » à « TERMINÉE ET VALIDÉE », il faudra :
1. versionner le code ;
2. ré-exécuter les suites sur ce code ;
3. faire une recette sur l'application construite depuis un code commité.
