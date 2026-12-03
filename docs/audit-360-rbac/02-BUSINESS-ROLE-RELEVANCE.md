# 02 — Pertinence métier de chaque rôle

> **Audit statique, 03/12/2026.** Les responsabilités sont reconstituées à partir du code (matrice détaillée dans [04](04-ROLE-PERMISSION-MATRIX.md)) et des décisions de l'utilisateur consignées dans le code : en-tête de `lib/permissions.ts` ; ADR-0090, 0093, 0094 et 0097. Les besoins métier non écrits sont signalés comme **hypothèses**.

## 1. Le contexte métier que le code révèle

Une entreprise gabonaise installe Facturier sur **un poste**. Plusieurs personnes peuvent s'y connecter à tour de rôle. Le code et les ADR décrivent **deux profils** :

- un **responsable**, gérant ou comptable, qui paramètre l'entreprise, gère les comptes et le catalogue, et pose les actes comptables irréversibles : annuler une facture émise, annuler un paiement, rembourser un avoir ;
- des **collaborateurs** de vente ou de caisse, qui créent des clients, des devis et des factures, encaissent, tiennent le stock et le livre, et **n'agissent que sur leurs propres documents** tout en voyant ceux de l'équipe (ADR-0097, 24/11).

Un troisième profil existe hors de l'entreprise : **l'éditeur**. Il administre la plateforme, c'est-à-dire les tenants, les licences, les annonces et la télémétrie, depuis le Hub.

## 2. Administrateur (`admin`, Desktop et Cloud de l'entreprise)

| Critère | Analyse |
|---|---|
| Pourquoi il existe | Garantir qu'au moins une personne contrôle les comptes, les paramètres et les actes comptables irréversibles |
| Besoin métier | Gouvernance de l'entreprise ; séparation entre saisie et validation ; conformité comptable (pas d'annulation sans responsable) |
| Utilisateur réel | Gérant, comptable ou responsable administratif. Le premier administrateur est créé à l'installation |
| Responsabilités **exclusives**, constatées côté serveur | Gestion des utilisateurs (4 actions) ; paramètres de l'entreprise et SMTP ; préférence Cloud ; journal d'audit ; catalogue (créer, modifier, supprimer) ; supprimer un client ; supprimer un devis ; annuler une facture émise ; annuler un paiement ; supprimer ou rembourser un avoir ; agir sur les documents d'autrui |
| Responsabilités qui ne lui appartiennent pas | Aucune opération métier n'est interdite à l'administrateur. Il n'a en revanche **aucun accès** à la plateforme (Hub) |
| Impact d'une suppression | Plus aucune protection des actes irréversibles, ni des comptes et paramètres : **inacceptable** |
| Impact d'une fusion avec l'opérateur | Tous les collaborateurs pourraient annuler des factures et des paiements, gérer les comptes et lire le journal : perte de la séparation des responsabilités |
| Évaluation | Pertinence : forte. Nécessité : forte. Différenciation : nette (§4). Cohérence : bonne côté serveur, avec des écarts (§5). Fréquence : élevée. Risque : élevé tant qu'AUTH-01 n'est pas corrigé |
| **Statut** | **INDISPENSABLE** |

## 3. Opérateur (`user`, libellé « Opérateur »)

| Critère | Analyse |
|---|---|
| Pourquoi il existe | Permettre le travail quotidien de vente et de caisse **sans** donner les leviers d'administration |
| Besoin métier | Plusieurs personnes saisissent au même poste ; il faut tracer l'auteur et empêcher qu'un collaborateur annule le travail d'un autre (ADR-0097) |
| Utilisateur réel | Vendeur, caissier, assistant commercial. **Hypothèse** : un magasinier qui ne fait que du stock n'a pas de profil dédié et serait opérateur |
| Responsabilités | Consulter tous les documents de l'équipe ; créer et modifier des clients ; créer des devis et des factures ; modifier, convertir et supprimer **ses** brouillons et **ses** devis ; encaisser **toute** facture émise (décision du 24/11) ; émettre un avoir sur **ses** factures ; mouvements de stock (règle du 20/11, ADR-0090) ; saisir au livre et supprimer **ses** écritures ; partager et envoyer des documents ; Copilot ; synchronisation |
| Interdits côté serveur | Tout ce qui est exclusif à l'administrateur (§2) |
| Impact d'une suppression | Tous les collaborateurs deviendraient administrateurs : **inacceptable** pour une entreprise de plusieurs personnes. Pour une entreprise d'une seule personne, l'opérateur ne sert à rien (**hypothèse** à valider) |
| Impact d'une fusion avec l'administrateur | Voir §2 |
| Évaluation | Pertinence : forte. Différenciation : nette. Cohérence : **imparfaite** ([06](06-REDUNDANCY-AND-DEAD-CODE.md)). Nommage : la valeur technique `user` ne dit pas « opérateur », et l'alias `operator` subsiste |
| **Statut** | **PERTINENT MAIS À REDÉFINIR** : le besoin est réel, mais il faut clarifier le nom, l'alias et quelques règles incohérentes |

## 4. Différences réelles entre l'administrateur et l'opérateur

Différences constatées **côté serveur** : **18 opérations réservées à l'administrateur**, réparties en 14 familles.

| # | Famille d'opérations réservée à l'administrateur |
|---:|---|
| 1 | Gestion des utilisateurs : consulter, créer, modifier, supprimer |
| 2 | Journal d'audit (2 actions) |
| 3 | Modifier les paramètres de l'entreprise |
| 4 | Tester ou enregistrer la configuration SMTP |
| 5 | Modifier la préférence de synchronisation Cloud |
| 6 | Catalogue : créer, modifier, supprimer |
| 7 | Supprimer un client |
| 8 | Supprimer un devis |
| 9 | Annuler une facture émise |
| 10 | Annuler un paiement |
| 11 | Supprimer un avoir |
| 12 | Rembourser un avoir |
| 13 | Agir sur les documents et écritures d'un autre utilisateur : modifier, convertir ou changer le statut d'un devis ; supprimer un brouillon ; émettre un avoir ; supprimer une écriture du livre |
| 14 | Tableau de bord complet : l'opérateur reçoit des indicateurs restreints par `MetricsRepository` (22 conditions de rôle). Le détail de ce périmètre n'a pas été vérifié ligne à ligne |

**Aucun des deux rôles n'est un doublon de l'autre.** Les deux ne sont pas superflus.

## 5. Ce qui brouille la frontière aujourd'hui

| Constat | Effet sur le métier |
|---|---|
| L'opérateur reçoit le **mot de passe SMTP** (`getSettings`, `SELECT *`) | Un secret d'administration fuit vers le profil qui ne devrait pas le connaître (SEC-06) |
| Les listes personnalisables (`add`, `remove`) n'exigent aucun rôle | Un opérateur modifie des référentiels partagés, comme les modes de paiement ou les unités (API-01) |
| Fenêtre « Nouvel avoir » de la page Avoirs : toutes les factures de l'équipe sont proposées à l'opérateur, puis refusées par le serveur | Expérience contradictoire |
| Un **ancien administrateur rétrogradé garde ses droits** jusqu'à 7 jours | La frontière n'existe plus pour lui (AUTH-01) |
| Copilot : contexte administrateur sans session | La frontière ne s'applique plus du tout (F6) |

## 6. Super-administrateur de plateforme (Hub)

| Critère | Analyse |
|---|---|
| Pourquoi il existe | L'éditeur doit gérer les tenants (création, suspension, accès d'urgence), les licences, les annonces, les options et la télémétrie de tous les clients |
| Utilisateur réel | Un nombre très restreint de personnes chez l'éditeur |
| Isolation | Refusé sur le Desktop (quatre gardes) ; côté Cloud, `is_superadmin()` ouvre **toutes** les données de **tous** les tenants (politiques RLS) |
| Cohérence | **Faible sur `main`** : trois sources indépendantes, chacune suffisante (profil, claim JWT, e-mail), une adresse par défaut codée en dur et une MFA facultative. La branche F3 corrige ces points ; elle n'est pas intégrée |
| Impact d'une suppression | Impossible d'exploiter la plateforme |
| **Statut** | **INDISPENSABLE**, dans un système **séparé** des rôles de l'entreprise |

## 7. Valeurs sans pertinence propre

| Valeur | Statut | Justification |
|---|---|---|
| `operator` et `operateur` (Desktop et Cloud) | **REDONDANT**, alias de `user` | Aucune voie d'écriture dans l'application ; accepté par la contrainte Cloud et la correspondance de connexion ; lu par une requête de `MetricsRepository` |
| `super_admin` | **REDONDANT**, alias de `superadmin` | Même rôle, deuxième orthographe |
| `owner`, `manager` | **Absents** | Aucune occurrence en tant que rôle |
| Contexte `system-copilot` avec le rôle `admin` | **NON JUSTIFIÉ** | Privilège administrateur sans identité |
