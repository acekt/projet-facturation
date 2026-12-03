# 07 — Risques de sécurité et de sur-privilège

> **Audit statique, 03/12/2026.** Les constats antérieurs (F1, F4 à F6, SEC-06, API-01, AUTH-01) ont été **revérifiés dans le code actuel**. Aucune exploitation n'a été tentée ; les effets décrits sont déduits du code.

## 1. Registre des risques

| ID | Risque | Catégorie | Preuve | Revérifié le 03/12 | Gravité | Probabilité |
|---|---|---|---|---|---|---|
| RB-01 | **Maintien des privilèges après rétrogradation** : un ancien administrateur garde tous ses droits jusqu'à 7 jours | Maintien de privilèges | Rôle lu dans le cookie dans 36 contrôles ; aucune révocation (`docs/audit-360-getsession/03`) | Oui (AUTH-01) | **Élevée** | Moyenne (poste partagé) |
| RB-02 | **Utilisateur désactivé ou supprimé encore actif** jusqu'à 7 jours, ou jusqu'au délai d'inactivité | Maintien de privilèges | Idem ; tests A8 et A9 rouges volontaires | Oui (AUTH-01) | Moyenne | Moyenne |
| RB-03 | **Rôle fourni par l'appelant à la connexion Cloud**, recopié dans `users.role` et dans le cookie | Élévation de privilège | `auth.actions.ts:477-507` (`supabaseUser.role` vient de l'écran) | Oui (F1) | **Élevée** | Faible à moyenne (suppose le Cloud et un appel forgé) |
| RB-04 | **Copilot sans session** : contexte du premier utilisateur actif, administrateur de préférence, ou du pseudo-utilisateur `system-copilot` avec le rôle `admin` | Élévation de privilège ; données sortantes | `ai-copilot.actions.ts:130-158` | Oui (F6) | **Élevée** si une clé d'IA est configurée | Moyenne |
| RB-05 | **Mot de passe SMTP remis à l'opérateur**, et chargé dans l'état de l'interface | Accès à un secret | `settings.actions.ts:16-22` (personnel, `SELECT *`) ; `ShareDocumentModal.tsx:181` | Oui (SEC-06) | Moyenne | Élevée (à chaque chargement) |
| RB-06 | **Listes personnalisables sans contrôle de rôle** | Contournement | `custom-options.actions.ts:72, 138` | Oui (API-01) | Faible | Élevée |
| RB-07 | **Repli sur le premier administrateur** dans le tableau de bord, quand l'utilisateur de la session est introuvable et que le cookie dit « admin » | Usurpation de périmètre | `dashboard.actions.ts:33-37` | Nouveau | Faible à moyenne : indicateurs d'un autre utilisateur, lecture seule | Faible |
| RB-08 | **Attribution d'un document au premier administrateur** quand l'auteur n'existe pas en base | Traçabilité faussée | `InvoiceService.ts:20-25` (`resolveValidLocalUserId`) | Nouveau | Moyenne : le journal et la propriété des documents deviennent faux | Faible |
| RB-09 | **Tenant résolu par repli** (premier administrateur), et **filtre vide** si le tenant est absent | Accès horizontal | `lib/api/tenant.ts:39-46, 58-70` [H] | Oui (F4, F5) | Moyenne | Faible (une base par entreprise) |
| RB-10 | **Le Cloud n'applique pas la distinction entre administrateur et opérateur** : les politiques RLS ne filtrent que par tenant | Contournement par une autre voie | `20261013_desktop_sync.sql:293-294` | Nouveau (déduit) | **Élevée** si le Cloud est en production | Faible à moyenne (suppose un jeton et des connaissances techniques) |
| RB-11 | **Super-administrateur du Hub désigné par trois sources indépendantes**, dont une liste d'e-mails avec une valeur par défaut codée en dur ; MFA facultative | Comptes trop privilégiés | `web-hub/src/lib/auth/dal.ts:51-79` | Oui (SEC-13 ; corrigé sur la branche F3, non intégrée) | **Élevée** si le Hub est déployé | Moyenne |
| RB-12 | **`is_superadmin()` ouvre toutes les données de tous les tenants**, à partir de `profiles.role` | Comptes trop privilégiés | `20261013_desktop_sync.sql:50-53, 76-97, 293` | Oui (F3) | Élevée, combiné à RB-11 | — |
| RB-13 | **Interface et serveur divergent sur l'émission d'un avoir** (page Avoirs) | Incohérence | `credit-notes.tsx:71` contre `credit-note.actions.ts:125` | Nouveau | Faible : le serveur refuse | Élevée |
| RB-14 | **Traçabilité incomplète** : le changement de rôle est journalisé sans l'ancien ni le nouveau rôle ; aucun `logAudit` n'a été trouvé pour la conversion d'un devis, ni dans l'action ni dans `QuoteService` et `InvoiceService` (non vérifié ailleurs). La suppression d'une écriture du livre **est** tracée, dans `LedgerRepository.ts:236` | Actions non tracées | `user.actions.ts:200` ; `quote.actions.ts:446+` | Nouveau (statique) | Moyenne : contrôle interne affaibli | — |
| RB-15 | **Rattachement Cloud sans garde « déjà installé »** | Réinitialisation | `setup.actions.ts:102-107` ; garde présente dans `setupApp` (l. 22) | NV | Moyenne (suppose des identifiants Cloud valides) | Faible |

## 2. Réponses aux questions du domaine

| Question | Réponse |
|---|---|
| L'opérateur peut-il effectuer des opérations qui devraient relever de l'administrateur ? | **Oui, sur trois points** : lire le mot de passe SMTP (RB-05) ; modifier les listes partagées (RB-06) ; et, par l'API Cloud, toute écriture dans son tenant (RB-10). Le reste est correctement réservé côté serveur |
| L'administrateur dispose-t-il de privilèges excessifs ? | Non, pour une PME. Il n'a aucun accès plateforme et ne peut pas se rétrograder seul. Point d'attention : il peut **tout annuler sans double validation** (décision métier, [11](11-OPEN-BUSINESS-DECISIONS.md)) |
| Les actions financières sensibles sont-elles protégées ? | Oui côté Desktop : annulation de facture et de paiement, remboursement, suppression d'avoir. **Non côté Cloud** (RB-10) |
| La consultation des paramètres expose-t-elle des secrets ? | **Oui** (RB-05) |
| Des rôles autorisent-ils des actions incompatibles entre elles ? | L'administrateur peut créer **et** annuler ses propres factures et paiements : c'est une absence de séparation des tâches, acceptable dans une PME. Aucune incompatibilité côté opérateur |
| Les privilèges du Hub sont-ils isolés de ceux du Desktop ? | **Oui** : refus du super-administrateur sur le Desktop, aucun rôle Desktop dans le Hub. Mais le super-administrateur a accès à toutes les données de toutes les entreprises côté Cloud (RB-12) |
| Existe-t-il des mécanismes de super-administration trop privilégiés ? | RB-11 et RB-12 sur `main` ; ils sont corrigés en grande partie par la branche F3 |
| Les changements de rôle ont-ils un effet immédiat ? | **Non** (RB-01), sauf pour la création et la conversion de devis, qui relisent le rôle en base |
| Les utilisateurs désactivés perdent-ils leurs droits ? | **Non**, jusqu'à l'expiration du cookie ou au délai d'inactivité (RB-02). Seul un rechargement de la page `/` les redirige vers la connexion |

## 3. Ordre de traitement suggéré (sans correction dans cette mission)

1. **RB-03** (F1) et **RB-04** (F6) : élévation de privilège.
2. **RB-01 et RB-02** (AUTH-01), avec RB-09 (F4, F5).
3. **RB-05** (`smtpPass`).
4. **RB-11 et RB-12** : intégration de F3 avant tout déploiement du Hub.
5. **RB-10** : décision sur la portée des droits côté Cloud ([11](11-OPEN-BUSINESS-DECISIONS.md)).
6. RB-06, RB-07, RB-08, RB-13, RB-14 et RB-15 : lot de cohérence.
