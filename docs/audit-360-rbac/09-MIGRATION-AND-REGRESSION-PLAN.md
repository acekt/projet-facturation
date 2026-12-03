# 09 — Préparation d'une éventuelle refonte du modèle de rôles

> **Plan indicatif, rien n'est engagé.** Chaque lot suppose l'autorisation de l'utilisateur, des décisions préalables ([11](11-OPEN-BUSINESS-DECISIONS.md)) et le **versionnement préalable** du travail existant (mission 10, R-01).

## 1. Principes

- **Aucun changement de comportement non décidé.** Les lots de nettoyage reproduisent les règles actuelles ; les lots de sécurité modifient volontairement des comportements, chacun étant tracé.
- **Un lot, un objectif, des tests d'abord.** Chaque règle reçoit un test de table (`Permissions`) et au moins un test d'action, positif et négatif.
- **Ordre imposé par la sécurité** : d'abord fermer les élévations de privilège, ensuite simplifier.

## 2. Lots proposés

| Lot | Contenu | Change le comportement ? | Dépend de | Tests à ajouter ou adapter | Risque de régression |
|---|---|---|---|---|---|
| **L0** | Versionner le travail (mission 10) | Non | D-01 à D-12 de la mission 10 | Points de contrôle V04 et V12 | — |
| **L1 Sécurité** | F1 (rôle relu dans le profil Cloud vérifié) ; F6 (session exigée par le Copilot, suppression de `system-copilot`) ; `getSettings` sans `smtpPass` pour l'opérateur (`viewSecrets`) | **Oui** (voulu) | L0 | Tests B2 et F6 de `tenant-isolation-hardening` (rouges volontaires, qui doivent passer) ; nouveau test « l'opérateur ne reçoit pas `smtpPass` » ; vérifier que le partage d'un document fonctionne toujours (il utilise le SMTP du serveur) | Moyen : la fenêtre de partage pré-remplit `smtpPass` (`ShareDocumentModal.tsx:181`) |
| **L2 Révocation** | Relecture de `users` à chaque action (approche A1) ; source unique du rôle (fin du mélange base et cookie dans `updateQuoteStatus`) ; F4 et F5 | **Oui** (voulu) | L1 | A8 et A9 doivent passer ; nouveaux tests « rétrogradation » et « désactivation en cours de session » ; les 40 simulations de `@/lib/api/auth` restent valables si l'interface de `getSession` ne change pas | Moyen ([audit-360-getsession/04](../audit-360-getsession/04-REGRESSION-IMPACT.md)) |
| **L3 Table unique** | Étendre `lib/permissions.ts` à toutes les règles ([08](08-TARGET-RBAC-MODEL.md) §3.2) ; remplacer les 36 comparaisons directes des actions et les comparaisons de l'interface par `Permissions.x` ; brancher `manageOwnQuote` et `refundCreditNote` | **Non** (règles identiques), sauf les décisions D-R3 et D-R4 | L2 | Test de table exhaustif (une ligne par règle, par rôle et selon l'auteur) ; les tests d'actions existants doivent rester verts | Faible à moyen : beaucoup de fichiers touchés, des règles inchangées |
| **L4 Cohérence de l'interface** | Page Avoirs alignée sur `issueCreditNote` ; suppression des 17 drapeaux du store ; suppression des listes de rôles du proxy ; suppression de `duplicateQuote` et de `getMe` (si non réutilisée) | Interface seulement (bouton « Nouvel avoir » limité aux factures de l'auteur) | L3 | Tests d'interface de la page Avoirs ; test « le proxy ne bloque que sur le cookie » | Faible |
| **L5 Valeurs de rôle** | Normaliser `user` ou `operator` (D-R1) ; tolérer les alias à la connexion Cloud ; retirer `ROLES.OPERATOR` et la clause `IN ('user','operator')` ; types `CompanyRole` et `PlatformRole` | Non pour l'utilisateur | L3 | Tests de correspondance des rôles Cloud | **Moyen si la valeur change** : migration SQLite **et** Supabase, données existantes, synchronisation. **Faible** si l'on garde `user` |
| **L6 Plateforme** | Intégrer F3 (`platform_admins`, AAL2) ; retirer la liste d'e-mails et le claim ; retirer `super_admin` | Hub : oui (MFA obligatoire) | D-14 et D-17 (mission 10) | Tests du Hub de F3 (76) ; pgTAP (151) | Moyen : déploiement Supabase coordonné |
| **L7 Cloud** | Selon D-R2 : rôle dans les politiques RLS des opérations sensibles, ou jeton de poste limité | **Oui** | L6 | pgTAP : un opérateur ne peut pas supprimer ou annuler par l'API | Élevé : la synchronisation écrit aujourd'hui avec le jeton de l'utilisateur |
| **L8 Traçabilité** | Ancien et nouveau rôle dans le journal ; journal de la conversion de devis ; correction de `resolveValidLocalUserId` et du repli du tableau de bord | Oui (mineur) | L2 | Tests du journal | Faible |

## 3. Comportements à préserver, à vérifier à chaque lot

| Comportement | Source |
|---|---|
| L'équipe voit tous les documents du tenant | ADR-0097 |
| L'opérateur encaisse toute facture émise | Décision du 24/11 |
| L'opérateur gère le stock et le livre ; l'auteur est tracé | Règle du 20/11, ADR-0090 |
| Remboursement d'un avoir réservé à l'administrateur | ADR-0093 |
| Dernier administrateur protégé ; un administrateur ne peut ni se rétrograder ni se supprimer lui-même | `user.actions.ts:143-160, 216-232` |
| Super-administrateur refusé sur le Desktop | 4 gardes |

## 4. Données existantes

- **Desktop** : seules les valeurs `admin` et `user` sont écrites par l'application. La présence de `operator` dans une base existante est **non vérifiée**, faute d'ouverture de base. À contrôler sur une **copie** avant L5.
- **Supabase** : les valeurs présentes dans `profiles` sont **non vérifiées**. L'audit 360 et l'ADR-0087 signalent une dérive entre le dépôt et l'environnement de référence.

## 5. Critères d'acceptation globaux

1. Chaque opération de la matrice [04](04-ROLE-PERMISSION-MATRIX.md) dispose d'une règle nommée, d'un contrôle serveur et d'un test.
2. Aucune comparaison `role === 'admin'` hors de `lib/permissions.ts` et des gardes spécifiques (§3.3 de [08](08-TARGET-RBAC-MODEL.md)).
3. Désactivation et rétrogradation effectives dès l'action suivante.
4. Aucun secret renvoyé à l'opérateur.
5. Tests A8, A9, B2 et F6 au vert ; aucune régression des suites `m08-*` et `m09-*`.
