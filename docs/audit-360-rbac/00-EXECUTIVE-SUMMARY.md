# 00 — Synthèse : audit du modèle de rôles, permissions et autorisations

> **Mission 11, 03/12/2026. Audit statique.** Aucun fichier applicatif, aucun rôle, aucune permission ni aucune base n'a été modifié. Aucun test ni aucune construction n'a été lancé. Les seuls fichiers créés sont les 12 documents de ce dossier.

## 1. Conclusion en une phrase

**Le modèle métier est juste et compact : deux rôles d'entreprise et un rôle de plateforme. Son implémentation est dispersée et en partie morte, et un rôle retiré ou réduit continue de s'appliquer.**

## 2. Réponses aux questions de la mission

| # | Question | Réponse |
|---:|---|---|
| 1 | Combien de rôles réels ? | **3** : Administrateur (`admin`) et Opérateur (`user`) pour l'entreprise ; Super-administrateur pour la plateforme (Hub). S'y ajoutent 4 **alias** sans rôle propre : `operator` et `operateur`, `super_admin` ([01](01-ROLE-INVENTORY.md)) |
| 2-4 | Utilité, responsabilité, titulaires | Administrateur : gérant ou comptable (gouvernance et actes irréversibles). Opérateur : vente et caisse (saisie, encaissement, stock, livre, sur ses propres documents). Super-administrateur : l'éditeur ([02](02-BUSINESS-ROLE-RELEVANCE.md)) |
| 5-8 | Accès, opérations, interdits, différences | **18 opérations** réservées à l'administrateur côté serveur, plus la règle « agir sur les documents d'autrui » ([04](04-ROLE-PERMISSION-MATRIX.md)) |
| 9 | Des rôles aux capacités identiques ? | **Non** |
| 10 | Des rôles seulement dans la doc ou du code mort ? | L'alias `operator` (aucune voie d'écriture) et le pseudo-contexte `system-copilot` en `admin` |
| 11 | Des permissions jamais utilisées ? | **Oui** : `manageOwnQuote` et `refundCreditNote` ; les **17 drapeaux `RolePermissions`** du store, jamais lus ([03](03-PERMISSION-INVENTORY.md)) |
| 12 | Des permissions qui ne protègent aucun parcours ? | **Oui** : les listes administrateur du **proxy** visent des routes inexistantes |
| 13 | Des contrôles redondants ? | **5 règles** implémentées plusieurs fois (catalogue, remboursement, devis, personnel, pages administrateur), en partie utiles ([06](06-REDUNDANCY-AND-DEAD-CODE.md)) |
| 14 | Des contrôles seulement dans l'interface ? | Aucun droit sensible n'est protégé **uniquement** par l'interface. L'inverse existe : la page Avoirs propose une création que le serveur refuse |
| 15 | Des actions backend insuffisamment protégées ? | **Oui** : Copilot sans session (F6) ; listes personnalisables sans rôle (API-01) ; `getSettings`, qui renvoie `smtpPass` à l'opérateur (SEC-06) ; rôle de connexion Cloud fourni par l'appelant (F1) |
| 16 | Cohérence entre interface, serveur, SQLite et Supabase ? | **Partielle**. Interface et serveur sont alignés, sauf sur les avoirs. **Le Cloud n'applique pas les rôles** (RLS par tenant seulement). Six orthographes de rôle côté Supabase |
| 17 | Le système est-il adapté à la taille de l'application ? | Le modèle métier, **oui**. L'implémentation, **non** : 7 mécanismes de décision pour 2 rôles |
| 18 | Des mécanismes qui compliquent inutilement ? | Drapeaux du store, listes du proxy, 71 comparaisons directes côté serveur, deux sources du rôle (cookie et base) |
| 19 | Peut-on simplifier sans perdre en sécurité ? | **Oui**, et on y **gagne** : une table de droits, une garde serveur qui relit l'utilisateur, l'interface appelant les mêmes règles |
| 20 | Modèle le plus pertinent ? | **RBAC à 2 rôles avec règle de propriété** (modèle C), prolongeant `lib/permissions.ts` ; plateforme isolée par F3 ([08](08-TARGET-RBAC-MODEL.md)) |

## 3. Mesures

| Mesure | Valeur |
|---|---:|
| Rôles réellement actifs | 3 (2 entreprise, 1 plateforme) |
| Alias de rôle | 4 |
| Permissions nommées (`lib/permissions.ts`) | 8, dont 6 consommées |
| Drapeaux d'interface jamais lus | 17 |
| Comparaisons directes au rôle côté serveur | 71 (actions 36, dépôts 29, services 3, synchronisation 3) |
| Mécanismes de décision distincts | 7 |
| Opérations réservées à l'administrateur côté serveur | 18 |
| Rôles sans capacité spécifique | 0 |
| Actions sans contrôle adapté | 4 (Copilot, ajout et retrait de listes, lecture des paramètres avec secret) |
| Règles contradictoires | 2 |
| Risques recensés | 15 ([07](07-SECURITY-AND-PRIVILEGE-RISKS.md)), dont 5 élevés |

## 4. Risques principaux

1. **Privilèges persistants** : un administrateur rétrogradé, ou un utilisateur désactivé, garde ses droits jusqu'à 7 jours (AUTH-01).
2. **Élévation de privilège** : par la connexion Cloud (F1) et par le Copilot (F6).
3. **Le Cloud ignore les rôles** : un opérateur muni d'un jeton pourrait, par l'API, faire ce que le Desktop lui interdit. C'est une conséquence déduite du code, non exécutée.
4. **Super-administrateur du Hub fragile sur `main`** : trois sources, une adresse par défaut, une MFA facultative. Corrigé par la branche F3, non intégrée.
5. **Secret SMTP** transmis à l'opérateur.

## 5. Recommandation

- Conserver **les deux rôles d'entreprise** (Administrateur, Opérateur), garder la valeur `user` et retirer les alias.
- Isoler **le super-administrateur** dans `platform_admins` (F3).
- Faire de **`lib/permissions.ts` la seule table**, appelée par l'interface **et** par une garde serveur qui **relit l'utilisateur à chaque action**.
- Supprimer les mécanismes morts : drapeaux du store, listes du proxy, `duplicateQuote`.
- Ajouter quatre règles qui manquent : `viewSecrets`, `manageCustomOptions`, `editDraftInvoice`, `deleteLedgerEntry`.

La mise en œuvre est proposée en lots ordonnés, sécurité d'abord ([09](09-MIGRATION-AND-REGRESSION-PLAN.md)), après le versionnement du travail existant.

**Décisions attendues** : D-R1 à D-R11 ([11](11-OPEN-BUSINESS-DECISIONS.md)). Aucune évolution du modèle ne sera engagée sans votre approbation.
