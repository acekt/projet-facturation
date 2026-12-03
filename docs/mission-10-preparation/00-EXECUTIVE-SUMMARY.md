# 00 — Synthèse : sécurisation du patrimoine de travail et préparation de la reprise

> **Mission 10, 01/12/2026. Préparation en lecture seule.** Aucune modification applicative, aucune opération Git modificatrice, aucun test, aucune construction et aucun accès réseau. Les seuls fichiers créés sont les 13 documents de ce dossier. Le contrôle de préservation est détaillé dans [11](11-PRESERVATION-REPORT.md).

## 1. Situation

La copie de travail de `main` contient **346 changements non versionnés** :
- **172** fichiers suivis modifiés ;
- **174** fichiers non suivis ;
- **0** fichier supprimé, **0** fichier indexé.

Le dernier commit, `cabf247`, date du **09/11/2026**. Tout le travail fait depuis existe uniquement sur ce poste.

**Ce patrimoine est sauvegardé et traçable.**
- Une photographie Git complète du **17/11 à 02:46**, faite au début des missions de Claude, est conservée et intacte (manifeste vérifié).
- Les journaux de session de Claude Code permettent de dater chaque écriture.
- Ensemble, ces deux sources séparent **exactement** le travail préexistant du travail de Claude.

## 2. D'où viennent les changements

| Origine | Fichiers | Confiance |
|---|---:|---|
| Travail de mission de **Claude Code**, en entier (missions 03, 05, 06, 08, 09, audit 360 ; ADR 0088 à 0097) | **151** | Confirmée (journaux, photographie du 17/11, rejeu des écritures, recoupement des dates) |
| **Mixtes** : modification préexistante, puis apport de Claude | **57** | Séparation **exacte** au 17/11 |
| **Préexistants** (10/11 au 17/11), auteur **non déterminé** (l'utilisateur ou un outil qu'il pilotait ; indice temporel compatible avec Antigravity) | **137** | Préexistence confirmée ; auteur inconnu, **non attribué à Claude Code** |
| **Généré** par `next dev` (`apps/desktop/AGENTS.md`) | **1** | Probable |

## 3. Conclusions principales

1. **Rien n'est perdu à ce jour, mais rien n'est protégé par Git.** Une perte du poste ferait disparaître trois semaines de travail. Les seules copies de secours sont partielles et se trouvent sur le même disque.
2. **Un versionnement propre est possible sans toucher aux fichiers de travail.**
   - Les commits sont construits uniquement dans l'index.
   - D'abord le **socle préexistant** (état exact du 17/11, 6 groupes), puis le **travail de Claude** (contenu actuel, 11 groupes par domaine).
   - Le contrôle final `git diff HEAD` vide prouve qu'aucun fichier n'a été perdu ni altéré.
3. **Dépendances critiques** :
   - le Copilot (défaut F6) est importé par l'interface : il doit être versionné avec elle ;
   - les migrations 0011 à 0014 et leur registre forment un bloc ;
   - `permissions.ts`, `session-activity.ts` et `cloudSyncPreference.ts` conditionnent l'ordre des groupes.
4. **Conflit à anticiper avec la branche F3.** Le test pgTAP `tenant_isolation_rls.test.sql` existe en deux versions. La version locale, non suivie, bloquerait la fusion de F3.
5. **Aucun secret dans les fichiers à versionner**, et les 155 fichiers sensibles sont tous ignorés.
   - En revanche, **des identifiants de base Supabase ont été transmis en clair dans une session Claude Code le 17/11**. Le mot de passe doit être changé (D-13).
   - Des **données personnelles** et une **entreprise réelle** figurent dans quelques fichiers (D-04, D-05).
6. **Les défauts de sécurité restent présents** : F1, F2, F4, F5, F6, l'exposition de `smtpPass` et l'absence de révocation des sessions. F3 n'est corrigé que sur sa branche. **Rien n'a été corrigé.**
7. **Risque de schéma** : la migration 0010, déjà publiée, a été modifiée localement (D-06). La migration 0014 réécrit des statuts : aucun commit intermédiaire ne doit être construit ni livré.

## 4. Ce qui est proposé

- **17 groupes d'intégration** ([04](04-INTEGRATION-GROUPS.md)), avec les fichiers exacts, les messages de commit, les commandes et leurs effets ([08](08-PROPOSED-COMMIT-PLAN.md)).
- Des **points de contrôle** :
  - à la fin du socle (comparé au relevé historique du 17/11) ;
  - après le groupe métier ;
  - à la fin, avec un installeur construit depuis le code commité, dans une copie isolée.
- La **feuille de route de reprise** ([09](09-RESTART-ROADMAP.md)) :
  - **P0** : changer le mot de passe exposé, versionner, corriger F1, F6 et `smtpPass`, préparer la PR F3 ;
  - **P1** : F2, F4, F5, révocation, restauration, RUNBOOK, CI, livraison ;
  - **P2** : pagination, documentation, tests, accessibilité, nettoyage ;
  - les évolutions métier, après décision.

## 5. Décisions attendues

**17 décisions** ([10](10-USER-DECISIONS.md)), dont 12 bloquent le versionnement. Les plus importantes :

| ID | Objet |
|---|---|
| D-01 | Stratégie |
| D-02 | Auteur du socle préexistant |
| D-03 | Copilot avec F6 |
| D-04 et D-05 | Données réelles et scripts qui écrivent en base |
| D-07 | Version du test pgTAP |
| D-08 | Suite rouge dans la CI |
| D-12 | Publication |
| D-13 | Mot de passe Supabase exposé |

**Aucune action de staging, de commit, de création de branche ou de push ne sera entreprise sans votre autorisation explicite.**

## 6. Tableau de synthèse

| Domaine | État | Confiance | Décision nécessaire |
|---|---|---|---|
| Modifications locales | 346 entrées non versionnées (172 suivies modifiées, 174 non suivies) ; aucune perte ; état du 17/11 archivé | Élevée | D-01 |
| Origine des fichiers | 151 Claude, 57 mixtes (séparation exacte), 137 préexistants (auteur inconnu), 1 généré | Élevée (auteur du socle : inconnue) | D-02 |
| Migrations | 0011 (préexistante) et 0012 à 0014 (Claude) à intégrer en bloc ; 0010 publiée puis modifiée | Élevée | D-06 |
| Tests | 85 fichiers de test dans l'inventaire, aucun versionné ; dernière exécution complète le 18/11, ciblée le 24/11 ; suite F1 à F6 volontairement rouge | Moyenne (historique, non rejoué) | D-08, D-11 |
| Sécurité | F1, F2, F4, F5, F6, `smtpPass` et révocation présents ; F3 sur sa branche ; mot de passe Supabase exposé dans un journal | Élevée | D-13, D-14, D-15, D-17 |
| Copilot | Préexistant, indispensable à la construction, F6 présent, données envoyées à un tiers | Élevée | D-03 |
| Synchronisation | Version non destructive (M06, ADR-0092) présente localement, désactivée par défaut ; F2 présent ; fonctionnement réel non vérifié | Moyenne | D-17 |
| Worktrees | F3 poussée et non fusionnée, 1 fichier en conflit ; `.gemini` sans commit propre (9 modifications d'août dans l'un) | Élevée | D-07, D-14, D-16 |
| Versionnement | Plan en 17 groupes, uniquement par l'index, réversible ; aucun ajout global | Élevée | D-01, D-04, D-05, D-09, D-10, D-12 |
