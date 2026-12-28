# Catalogue des scénarios — Hub (super-administration)

Date : 28/12/2026. Périmètre : `apps/web-hub` (Next.js 16.4.3) et les fonctions Supabase qu'il appelle. Ce document liste, pour chaque module, les scénarios à couvrir et la preuve de leur fonctionnement. Il complète le catalogue desktop de la mission 09 (`docs/audits/mission-09-analyse-360/02-catalogue-modules-et-user-stories.md`) et l'ADR-0105.

Légende de la colonne « Preuve » :

- **T** : test automatisé (`apps/web-hub/tests/…`).
- **É** : vérifié sur l'écran réel, Hub piloté par Playwright contre la pile Supabase locale (27/12 et 28/12).
- **SQL** : scénario rejoué dans PostgreSQL local, dans une transaction annulée.
- **—** : non couvert ; voir « Points ouverts » en fin de document.

## 0. Accès au Hub (connexion, MFA, garde)

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| A1 | Connexion avec un mot de passe faux | Message d'erreur, reste sur `/login` | É |
| A2 | Connexion d'un super-administrateur sans MFA | Redirigé vers `/mfa/enroll` (QR code et secret affichés) | É |
| A3 | Code TOTP valide à l'enrôlement, puis à chaque session | Accès à `/admin`, niveau AAL2 affiché | É |
| A4 | Compte authentifié qui n'est pas dans `private.platform_admins` | Refusé (`requireSuperadmin`, RPC `platform_admin_status`) | T (`auth-security`, `middleware-auth`) |
| A5 | Super-administrateur révoqué en cours de session | Refusé à la requête suivante | T |
| A6 | Accès direct à une page `/admin/*` sans session | Redirigé vers `/login` | T (`middleware-auth`) |

## 1. Centre de contrôle (`/admin`)

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| C1 | Indicateurs : entreprises actives, revenu mensuel estimé, flotte, documents du jour, synchronisations, alertes | Valeurs lues dans la base, pas de valeur inventée | T (`hub-pages-render`), É |
| C2 | Aucune donnée (base vide) | Zéros et graphiques vides explicites, sans erreur | T |
| C3 | Ctrl+K : palette, recherche « Licences », Entrée | Navigation vers `/admin/licences`, Échap ferme | É (H2, ADR-0104) |

## 2. Entreprises (`/admin/tenants`)

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| O1 | Créer une entreprise (raison sociale < 2 caractères) | Refus « 2 car. min » | T (`tenant-management`) |
| O2 | Créer une entreprise valide | Créée, auditée, visible dans la liste | T, É |
| O3 | Filtrer par statut : actives, essai, **expirées** (ajouté le 28/12), suspendues | Liste filtrée ; le bouton actif est annoncé (`aria-pressed`) | É |
| O4 | Suspendre sans motif (< 5 caractères) | Bouton désactivé | T, É |
| O5 | Suspendre avec motif | Statut « suspendu », audit `tenant.suspend`, poste bloqué au cycle suivant | T, É |
| O6 | Réactiver une entreprise suspendue | Statut « actif », audit | T, É |
| O7 | Échec du changement de statut (erreur base) | Message d'erreur dans le tiroir (liste et fiche ; ajouté le 28/12 dans la fiche) | T |

## 3. Fiche d'une entreprise (`/admin/tenants/[id]`)

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| V1 | Entreprise inconnue | Écran « Page introuvable », liens vers le centre de contrôle et la liste | T |
| V2 | Badge de statut : active, à l'essai, période de grâce, expirée, suspendue (calculé depuis l'échéance, ADR-0106) | Badge correspondant | T, É |
| V3 | Changer de formule | Formule appliquée, auditée, écran rafraîchi | É (ADR-0104) |
| V4 | Changer pour une formule **déjà dépassée** (ex. 6 utilisateurs, formule à 5) | Avertissement avant application : l'existant est conservé, les ajouts seront refusés | Code (28/12) |
| V5 | Prolonger la licence : jours non entiers, ≤ 0 ou > 3650 | Refus « Nombre de jours invalide » | T (ADR-0105) |
| V6 | Prolonger une entreprise **expirée** | Échéance repoussée et statut « actif » | T (ADR-0105) |
| V7 | Prolonger une entreprise **suspendue** | Échéance repoussée, statut **inchangé** (la suspension n'est levée qu'explicitement) | T (ADR-0105) |
| V8 | Notes internes : enregistrement réussi ou en échec | Message de succès, ou message d'échec (avant le 28/12, l'échec ne s'affichait pas) | Code |
| V9 | Onglet Utilisateurs : utilisateurs actifs / quota | « 1 / 5 » ; en rouge avec « quota atteint » quand c'est plein | É |
| V10 | Onglet Postes : postes / quota, statut d'un poste | « 2 / 2 (quota atteint) » ; « En attente » pour un poste réservé jamais synchronisé (avant : « Erreur ») ; version « — » si inconnue (avant : « 1.0.0 » inventé) | É |
| V11 | Libérer un poste : sans motif | Bouton de confirmation désactivé | É |
| V12 | Libérer un poste : avec motif | Poste retiré, place rendue (« 1 / 2 »), audit `tenant.release_device` | T, É |
| V13 | Libérer un poste déjà retiré | « Ce poste n'est plus enregistré », pas d'audit | T |
| V14 | Libérer un poste alors que la migration n'est pas appliquée | Message nommant la migration 20261228120000 | T |

## 4. Bris de glace (accès support en lecture seule)

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| B1 | Ouvrir l'accès sans motif ou avec un motif < 10 caractères | Refus (écran et base) | T, SQL |
| B2 | Durée hors de 15 à 240 minutes | Refus sans appel à la base (écran) et dans la base | T, SQL |
| B3 | Ouvrir l'accès (30 min à 4 h) | Accès gardé en base, redirection vers la page de consultation, audit `tenant.break_glass_access` | T, SQL, É |
| B4 | Bandeau | Visible sur **toutes** les pages du Hub tant que l'accès est ouvert, avec le temps restant, « Consulter » et « Fermer l'accès » ; survit au rechargement | É |
| B5 | Rouvrir un accès déjà ouvert | L'ancien est clos : un seul accès actif par administrateur et par entreprise | SQL |
| B6 | Lire les factures, devis et clients pendant l'accès | Liste paginée (25 par page) avec recherche ; détail d'un document (lignes, règlements) ; chaque consultation est auditée par la base | SQL, É |
| B7 | Recherche sans résultat | « Aucun résultat pour cette recherche » | É |
| B8 | Document inexistant ou d'une autre entreprise | « Document introuvable », pas d'audit | SQL |
| B9 | Type de document non prévu (ex. règlements) | Refus | SQL, T |
| B10 | Lecture sans accès, après fermeture, après échéance | Refus « Aucun accès support actif » ; la page propose de revenir à la fiche | SQL, É |
| B11 | Fermer l'accès, puis le fermer une deuxième fois | Fermé et audité, puis « déjà clos » | T, SQL, É |
| B12 | Membre d'une entreprise (pas super-administrateur) | Ne peut ni ouvrir, ni lire, ni voir la table | SQL |
| B13 | Écriture directe dans la table des accès | Refusée (aucune politique d'insertion) | SQL |
| B14 | Compteur « Bris de glace » du journal d'audit | Ne compte que les ouvertures, pas chaque consultation ; le filtre montre toutes les lignes liées | Code, É |
| B15 | Migration 20261228130000 absente | Message explicite ; aucune donnée lue | T |

## 5. Postes et synchronisation (`/admin/sync`)

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| F1 | Liste des postes, dernières synchronisations, erreurs | Données réelles, actualisables | T (`sync-finance`), É |
| F2 | Purge des anciennes exécutions (pg_cron `hub-purge-sync-runs`) | Planifiée chaque dimanche à 3 h | SQL (27/12, production) |

## 6. Finance, adoption

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| FI1 | Volumes facturés et encaissés par entreprise, revenu mensuel estimé | Calculés depuis les factures et règlements synchronisés | T (`sync-finance`, `adoption-health`) |
| FI2 | Indicateurs quotidiens (`kpi_tenant_daily`) | Calculés chaque nuit (pg_cron `hub-daily-kpi-rollup`) ; rattrapage des 90 jours exécuté en production le 27/12 | SQL |
| AD1 | Parcours de démarrage et score de santé | Étapes calculées, écran rafraîchi après action | T, É |

## 7. Formules et licences (`/admin/licences`)

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| L1 | Créer une formule (code, prix, utilisateurs et postes maximum) | Créée et auditée | T |
| L2 | Prolonger depuis la liste | Mêmes règles que V5 à V7 | T |
| L3 | Quotas appliqués par la base (ADR-0105) : nouveau poste au-delà du quota | Refusé par `claim_device_seat` (« 2/2 ») ; le desktop affiche le motif et ne synchronise pas | SQL, T (desktop) |
| L4 | Nouvel utilisateur actif au-delà du quota (rattachement, réactivation, écriture directe) | Refusé par le déclencheur `QUOTA_USERS` | SQL |
| L5 | Entreprise déjà au-delà de son quota | L'existant est conservé ; seuls les ajouts sont refusés | SQL |

## 8. Journal d'audit (`/admin/security`)

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| S1 | Compteurs et filtres (bris de glace, suspensions, formules et licences) | Comparaison insensible à la casse (ADR-0104) ; les consultations ne gonflent pas le compteur de bris de glace | T, É |
| S2 | Journal immuable | Ni modification ni suppression possibles (aucune politique) | SQL (ADR antérieurs) |

## 9. Annonces et alertes

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| AN1 | Créer, cibler, activer ou désactiver une annonce | Effet visible sans recharger | É (ADR-0104) |
| AL1 | Évaluation des règles toutes les 15 minutes (pg_cron) et à la demande | Alertes levées ; une alerte close ne revient pas au cycle suivant | SQL, É |
| AL2 | Prendre en compte, puis clôturer une alerte | Statut mis à jour sans recharger | É |

## 10. Paramètres du Hub

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| P1 | Lecture des paramètres et de l'état des services | Écran rendu sans erreur | T, É |

## 11. Scénarios ajoutés par la revue de cohérence (ADR-0106)

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| R1 | Créer une entreprise avec la formule d'essai, la prolonger, la suspendre, la réactiver, puis lui donner une formule payante | À l'essai avec une date de fin ; la réactivation rend l'état « à l'essai » ; la formule payante en fait une cliente, échéance conservée | T, É |
| R2 | Échéance passée depuis 3 jours, puis 40 jours, sans action | « Période de grâce », puis « Expirée », sans intervention ; même règle que le poste | T, É |
| R3 | Entreprise de plus de 1 000 factures | Toutes les factures sont comptées ; pagination du support jusqu'à la dernière page | T, É |
| R4 | Ouvrir le centre de contrôle sans être passé par la page des alertes | Les alertes sont évaluées et comptées | T, É |
| R5 | Alerte d'échéance ouverte plusieurs jours | Nombre de jours recalculé à chaque lecture, identique à celui de la page « Formules et licences » | T, É |
| R6 | Deux évaluations des alertes au même instant | Une seule alerte créée (verrou dans la base) | Code |
| R7 | Rechercher « electricite » (Ctrl+K, listes, consultation support) | « Électricité… » trouvée ; l'ordre des mots ne compte pas | T, SQL, É |
| R8 | Modification refusée par une règle d'accès | Message d'échec ; plus de faux succès | T |
| R9 | Base qui ne répond plus, ou lecture refusée | Droits illisibles : « Vérification impossible » en 15 secondes environ, accès fermé. Données illisibles : écran d'erreur, « Réessayer » les relit ; une page déjà en cache garde ses derniers chiffres | T, É |
| R10 | Détail d'une action du journal | Libellés et valeurs en français, y compris pour l'accès support | T, É |
| R11 | Exports CSV | Encodage lisible par Excel, virgule décimale, valeur commençant par « = » neutralisée | T, É |
| R12 | Largeurs 390, 768 et 1 366 px, thèmes clair et sombre | Aucun débordement horizontal | É |
| R13 | Déconnexion, puis retour arrière ou adresse directe | Retour à la connexion | É |

## Points ouverts

- **Lecture directe par le super-administrateur** : les politiques de sécurité au niveau des lignes (RLS) laissent toujours un super-administrateur lire les tables métier, ce dont les indicateurs ont besoin. Le bris de glace garantit l'audit de tout ce que **l'écran** montre, pas d'une requête faite à la main avec un jeton de super-administrateur.
