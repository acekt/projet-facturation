# 11 — Décisions métier à valider par l'utilisateur

> Ces questions relèvent du **métier**, et non de la technique. Une recommandation est donnée pour chacune, mais **aucune ne sera appliquée sans votre accord**.

| ID | Question | Contexte constaté | Options | Recommandation |
|---|---|---|---|---|
| **D-R1** | Quelle **valeur technique** pour l'opérateur ? | Le libellé « Opérateur » correspond à la valeur `user`. L'alias `operator` subsiste (constante, indicateurs, Cloud) | a) Garder `user` et retirer les alias · b) Passer à `operator` partout (migration SQLite et Supabase) | **a** : aucune migration de données ; le libellé reste « Opérateur » |
| **D-R2** | Le **Cloud** doit-il appliquer la distinction entre administrateur et opérateur ? | Les politiques RLS ne filtrent que par tenant (RB-10) | a) Ajouter le rôle aux politiques des opérations sensibles (suppression, annulation) · b) Réserver le jeton du poste à la synchronisation et interdire l'usage direct de l'API · c) Accepter le risque (Cloud = simple sauvegarde) | À trancher **avec** D3 (le Cloud est-il en production ?). Si oui : **a** ou **b** |
| **D-R3** | Qui peut **modifier les listes personnalisables** (modes de paiement, unités…) ? | Aucun contrôle de rôle aujourd'hui (API-01) | a) Administrateur seulement · b) Tout le personnel, avec journal | **a**, si ces listes servent de référentiel commun |
| **D-R4** | Le **Copilot** est-il ouvert aux opérateurs ? | Ouvert à tous, et même sans session (F6) | a) Tout le personnel (session obligatoire) · b) Administrateur seulement · c) Activation explicite par l'administrateur (R-16 de l'audit 360) | **a + c** |
| **D-R5** | Faut-il pouvoir **« déconnecter toutes les sessions »** d'un utilisateur ? | Aucun mécanisme de révocation (AUTH-01) | a) Non : la relecture en base suffit (désactivation et rétrogradation immédiates) · b) Oui (`session_version`, migration) | **a** dans un premier temps |
| **D-R6** | Faut-il un **troisième rôle d'entreprise** : comptable en lecture seule, responsable de caisse, magasinier ? | Aucun besoin écrit ; deux rôles couvrent les ADR actuelles | a) Non · b) Oui, en précisant les responsabilités | **a**, tant qu'aucun cas réel n'est décrit |
| **D-R7** | L'opérateur doit-il voir la **page Paramètres** (en lecture seule) ? | Visible aujourd'hui, et elle lui transmet le mot de passe SMTP | a) Visible sans aucun secret · b) Masquée | **a** (coordonnées de l'entreprise utiles), avec `viewSecrets` réservé à l'administrateur |
| **D-R8** | Faut-il une **double validation** pour les actes irréversibles faits par l'administrateur lui-même (annuler sa facture, son paiement) ? | L'administrateur peut tout annuler seul ; le motif est obligatoire pour un paiement | a) Non (PME) · b) Oui, au-delà d'un montant | **a**. Le journal suffit pour une PME |
| **D-R9** | Le **tableau de bord** de l'opérateur doit-il rester limité à son périmètre ? | `MetricsRepository` restreint l'opérateur (22 conditions), alors que l'équipe voit tous les documents (ADR-0097) | a) Garder un périmètre personnel · b) Aligner sur la visibilité d'équipe | À trancher : les deux choix sont défendables |
| **D-R10** | Que faire de la **duplication de devis** (code inaccessible, règle inversée) ? | `QuoteService.duplicateQuote` | a) Supprimer · b) Offrir la fonction à tous, sur ses devis | Selon le besoin. Si besoin : **b** |
| **D-R11** | Un document dont l'auteur n'existe plus doit-il être **attribué au premier administrateur** ? | `resolveValidLocalUserId` | a) Non : refuser, ou garder l'identifiant d'origine · b) Oui (comportement actuel) | **a** (traçabilité) |

**Décisions de la mission 10 qui conditionnent ce chantier** :
- **D-14** : intégration de F3 ;
- **D-17** : nature du projet Supabase ;
- **D-01** : stratégie de versionnement, à appliquer **avant** toute refonte.
