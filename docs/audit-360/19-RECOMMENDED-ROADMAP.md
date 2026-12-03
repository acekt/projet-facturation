# 19 — Feuille de route recommandée

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production.
>
> Cette feuille de route a été construite **après** l'analyse. Elle conserve les choix d'architecture qui fonctionnent : poste local d'abord, serveur Next embarqué, moteur fiscal unique, table des droits, synchronisation maison non destructive. **Aucune refonte complète n'est proposée** : rien ne la justifie.
>
> Ce sont des recommandations, pas des corrections faites. Chaque action demande une autorisation explicite, conformément à la méthode de travail du projet.

## 1. Corrections nécessaires

| ID | Action | Problème source | Impact | Priorité | Dépendances | Critère d'acceptation |
|---|---|---|---|---|---|---|
| R-01 | **Mettre le travail à l'abri**. Relire, puis versionner sur une branche dédiée les modifications et fichiers non suivis, en séparant les origines (missions, modifications antérieures de l'utilisateur) | GIT-01, SYN-05, DAT-03 | Supprime le risque de perte ; rend les corrections constructibles par la CI | **P0** | Décision de l'utilisateur sur le découpage | Branche poussée ; `git status` propre ; les migrations 11 à 14 et les tests `m08-*`, `m09-*`, `integrity/*` sont versionnés |
| R-02 | **Corriger F1** : vérifier le jeton Supabase côté serveur dans `syncSupabaseSession`, lire le rôle et le tenant dans `profiles`, refuser si le Cloud est désactivé | SEC-01 | Ferme l'élévation de privilège locale | **P0** | R-01 recommandé | Groupe B de `tenant-isolation-hardening` vert ; aucun autre test cassé |
| R-03 | **Corriger F6** : exiger la session dans les 3 actions du Copilot | SEC-05 | Ferme l'accès sans session | **P0** | — | Groupe E vert |
| R-04 | **Ne plus exposer `smtpPass`** : `getSettings` sans le secret ; chiffrement au repos par `secretStore` ; exclusion de la synchronisation | SEC-06, SYN-09 | Le mot de passe SMTP n'atteint plus les opérateurs ni le cloud | **P0** | — | Test : une session opérateur ne reçoit aucun champ `smtpPass` |
| R-05 | **Intégrer la branche F3** au Hub et aux migrations (revue, PR, déploiement coordonné) | SEC-13, SEC-14 | MFA obligatoire ; fin du super-administrateur désigné par e-mail | **P0** si le Hub est déployé | Décision D3 (nature du projet Supabase) ; ré-export du schéma de production | Tests pgTAP F3 et tests du Hub verts sur `main` ; ADR-0087 sur `main` |
| R-06 | **Corriger F4 et F5** : erreur si le tenant est absent ; suppression du repli sur le premier administrateur | SEC-03, SEC-04 | Isolation stricte | P1 | — | Groupes A et D verts |
| R-07 | **Corriger F2** : interdire le ré-étiquetage vers un tenant différent pendant la synchronisation | SEC-02, SYN-10 | Empêche le transfert de données vers une autre organisation | P1 | — | Groupe C vert |
| R-08 | **Restauration des sauvegardes** (lot L6) : écran administrateur, sauvegarde de l'état courant, contrôle d'intégrité, redémarrage | OPS-02 | Reprise après incident sans technicien | P1 | R-01 | Restauration d'une sauvegarde sur une copie, puis données identiques aux comptages de la sauvegarde |
| R-09 | **Réécrire le RUNBOOK** : chemins, WAL, `secrets.json`, tables réelles | OPS-03 | Procédures sûres | P1 | R-08 | Chaque commande vérifiée sur une copie |
| R-10 | **Fiabiliser la livraison** : une seule configuration electron-builder, version alignée, signature, exclusion de `data/` du traçage, vérification du contenu du paquet | DEV-02, DEV-03, DEV-04, DAT-08 | Installeur prévisible et de confiance | P1 | Certificat de signature | Aucune base `.sqlite` dans le paquet ; installeur signé ; mise à jour testée de N vers N+1 |
| R-11 | **Rendre la CI exploitable** : CI sur pull request, suite d'isolation dans un job dédié, publication sur tag seulement si tout est vert | DEV-01, DEV-05 | Publication possible et contrôlée | P1 | R-02, R-03, R-06, R-07 (pour une CI verte) | Une PR déclenche typecheck et tests ; un tag produit une release |
| R-12 | **Révocation des sessions** : relire `users` (actif, rôle) dans `getSession` | AUTH-01 | Désactivation immédiate | P1 | — | Test : un utilisateur désactivé reçoit « Non authentifié » à l'action suivante |
| R-13 | **Mise à jour de sécurité** de Next et d'Electron, dans un environnement isolé | SEC-24, DEV-06 | Avis de sécurité traités | P1 | Vérification des avis en ligne | Construction et tests verts après la mise à jour |

## 2. Améliorations facultatives

| ID | Action | Problème source | Impact | Priorité | Dépendances | Critère d'acceptation |
|---|---|---|---|---|---|---|
| R-14 | Droits et audit sur les listes personnalisables | API-01 | Cohérence du modèle de droits | P2 | — | Opérateur refusé ; ajout et retrait tracés |
| R-15 | Remplacer le nom d'entreprise codé en dur par les paramètres | DET-07 | Produit générique | P2 | — | Zéro occurrence hors données de démonstration |
| R-16 | Copilot : activation explicite par l'administrateur, avec avertissement, ou masquage (lot L7) | UI-01, SEC-18 | Données sortantes maîtrisées | P2 | Décision de l'utilisateur | Copilot invisible tant qu'il n'est pas activé |
| R-17 | Nettoyage (lot L7) : DET-01 à DET-04, DET-08 | DET-* | Code plus lisible | P3 | R-01 | Recherche des imports : aucun fichier orphelin |
| R-18 | Pagination serveur et chargement progressif à la connexion | PERF-01, PERF-02 | Connexion rapide à fort volume | P2 | — | Charge de connexion ≤ 1 Mo sur le jeu L (banc de l'audit 05) |
| R-19 | Mettre `.antigravity`, `AGENTS.md`, `ARCHITECTURE.md` et `.env.example` à jour (PowerSync, webpack, lots de 200, secrets) | DOC-01, DOC-02, SYN-01 | Consignes justes pour les agents et les développeurs | P2 | — | Aucune mention de PowerSync hors historique |
| R-20 | Taxes par défaut des éditeurs réglables | UI-08 | Entreprises soumises à la TPS | P3 | — | Réglage persistant |
| R-21 | Remettre en état ou retirer les 26 suites d'intégration et 4 de sécurité non exécutées | DEV-05, DET-10 | Couverture réelle | P2 | — | Toutes exécutées, ou retirées avec une ADR |
| R-22 | Rotation de `main.log` ; identifier le dossier `standalone\` de userData | OPS-04, DEV-07 | Hygiène du poste | P3 | — | Taille du journal bornée |

## 3. Évolutions du produit

Elles demandent d'abord des décisions métier.

| ID | Évolution | Décision préalable |
|---|---|---|
| E-01 | Multi-postes réel : écran de rattachement, règle de numérotation entre postes (D1), écran d'arbitrage des conflits (D4), synchronisation du livre et du stock | D1 (avec l'expert-comptable), périmètre de synchronisation |
| E-02 | Licence contraignante : durée hors connexion, `max_users`, `max_devices` | Modèle commercial |
| E-03 | Fiscalité par ligne (v2) | Validation écrite du cabinet comptable (ADR-0043) |
| E-04 | Mot de passe oublié sans Cloud (procédure administrateur guidée) | — |
| E-05 | Décision sur les anciens brouillons FAC-064 et FAC-065 de la base installée | Utilisateur |

## 4. Ordre conseillé

```mermaid
flowchart LR
  R01["R-01 Versionner"] --> R02["R-02 F1"] & R03["R-03 F6"] & R04["R-04 SMTP"]
  R02 & R03 --> R06["R-06 F4/F5"] --> R07["R-07 F2"] --> R11["R-11 CI"]
  R01 --> R08["R-08 Restauration"] --> R09["R-09 RUNBOOK"]
  R05["R-05 Hub F3"] --> R11
  R11 --> R10["R-10 Livraison signée"]
  R13["R-13 Mises à jour sécurité"] --> R10
```
