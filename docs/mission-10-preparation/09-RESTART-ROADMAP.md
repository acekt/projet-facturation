# 09 — Ordre recommandé des prochaines missions de développement

> **Recommandation, sans correction.** Chaque action renvoie à un constat de l'audit 360 ([21](../audit-360/21-EVIDENCE-REGISTER.md), [10](../audit-360/10-SECURITY-AUDIT.md)) et à sa recommandation (R-xx, [19](../audit-360/19-RECOMMENDED-ROADMAP.md)). Les priorités tiennent compte de ce que la mission 10 a appris sur l'ordre d'intégration.

## Vue d'ensemble

```mermaid
flowchart TD
  M0[Mission 11 — Intégration du patrimoine\nV01 à V17 et contrôle final] --> P0a[P0 — F1 connexion Cloud]
  M0 --> P0b[P0 — F6 Copilot]
  M0 --> P0c[P0 — smtpPass]
  M0 --> F3[P0 — PR F3, sans déploiement]
  P0a --> P1a[P1 — F2, F4, F5]
  P0b --> P1b[P1 — CI exploitable]
  F3 --> P1a
  P1a --> P1c[P1 — Révocation des sessions]
  P1b --> P1d[P1 — Livraison fiable]
  P1c --> P1e[P1 — Restauration + RUNBOOK]
  P1e --> P2[P2 — Pagination, documentation, tests, accessibilité, nettoyage]
```

## P0 — Protection et sécurité

| Ordre | Action | Constat | R | Préalable | Critère d'acceptation |
|---:|---|---|---|---|---|
| 0 | **Changer le mot de passe de la base Supabase** exposé dans un journal de session | [07](07-VERSIONING-RISKS.md) §1 | — | D-13 | L'ancien mot de passe est refusé |
| 1 | **Préserver et versionner le travail** selon [08](08-PROPOSED-COMMIT-PLAN.md) | GIT-01 | R-01 | D-01 à D-12 | `git diff HEAD` vide sur les fichiers intégrés ; points de contrôle V04 et V12 au vert |
| 2 | **Corriger F1** : vérifier le jeton Supabase côté serveur dans `syncSupabaseSession`, lire le rôle et le tenant dans `profiles`, refuser si le Cloud est désactivé | SEC-01 (`auth.actions.ts:468` et suivantes) | R-02 | 1 | Tests F1 de `tenant-isolation-hardening` au vert |
| 3 | **Corriger F6** : exiger la session dans les actions du Copilot ; passer la clé en en-tête et non dans l'URL | SEC-05, SEC-18 (`ai-copilot.actions.ts:130-142`) | R-03 | 1 (D-03) | Tests F6 au vert ; aucun appel sans session |
| 4 | **Ne plus exposer `smtpPass`** : `getSettings` sans le secret, exclusion de la synchronisation | SEC-06, SYN-09 (`settings.actions.ts:20, 78`) | R-04 | 1 | Un opérateur ne reçoit jamais le mot de passe |
| 5 | **Préparer l'intégration de F3** : pull request, revue indépendante ; **déploiement seulement après D-17** | SEC-13, SEC-14 | R-05 | D-14, D-17 | PR fusionnée ; plan de déploiement écrit ; aucune migration distante sans décision |

## P1 — Isolation et exploitation

| Ordre | Action | Constat | R | Préalable | Critère |
|---:|---|---|---|---|---|
| 6 | **Corriger F2** : interdire le ré-étiquetage vers un autre tenant pendant la synchronisation | SEC-02, SYN-10 | R-07 | 2, 5 | Tests F2 au vert |
| 7 | **Corriger F4 et F5** : erreur si le tenant est absent ; suppression du repli sur le premier administrateur | SEC-03, SEC-04 (`lib/api/tenant.ts`) | R-06 | 1 | Tests F4 et F5 au vert ; suite d'isolation entièrement verte |
| 8 | **Révoquer les sessions** : relire `users` (actif, rôle) dans `getSession` | AUTH-01, SEC-11 | R-12 | 1 | Un utilisateur désactivé est refusé à l'action suivante |
| 9 | **Restauration des sauvegardes** dans l'application | OPS-02 | R-08 | 1 | Restauration réussie sur une copie, avec sauvegarde préalable de l'état courant |
| 10 | **Réécrire le RUNBOOK** | OPS-03 | R-09 | 9 | Chaque commande vérifiée sur une copie |
| 11 | **CI exploitable** : CI sur pull request ; suite d'isolation dans un job dédié tant qu'elle est rouge ; publication sur tag seulement si tout est vert | DEV-01, DEV-05 | R-11 | 1, D-08 | PR vertes ; publication bloquée en cas d'échec |
| 12 | **Livraison fiable** : une seule configuration electron-builder, version alignée, signature, `data/` exclu du traçage, inspection du paquet | DEV-02, DEV-03, DEV-04, DAT-08 | R-10 | 11 | Paquet sans base ; installeur signé |
| 13 | **Migration 0015** idempotente pour les index de 0010 (si D-06 a) | [07](07-VERSIONING-RISKS.md) R1 | — | 1 | Même schéma, quel que soit l'historique d'installation |
| 14 | **Mises à jour de sécurité** de Next et d'Electron | SEC-24, DEV-06 | R-13 | 11 | Construction et tests au vert |

## P2 — Améliorations techniques

| Action | Constat | R |
|---|---|---|
| Pagination serveur, chargement progressif à la connexion | PERF-01, PERF-02 | R-18 |
| Documentation : `.antigravity`, `AGENTS.md` racine, `ARCHITECTURE.md`, `.env.example` (PowerSync, secrets) | DOC-01, DOC-02, SYN-01 | R-19 |
| Remettre en état ou retirer les 26 suites d'intégration et les 4 de sécurité jamais exécutées | DEV-05, DET-10 | R-21 |
| Accessibilité (contraste, clavier, lecteurs d'écran) : à évaluer, non vérifiable statiquement | Audit 360, [22](../audit-360/22-AUDIT-COVERAGE.md) §3 | — |
| Nettoyage du code mort | DET-01 à DET-04, DET-08 | R-17 |
| Anonymisation : nom d'entreprise codé en dur, données personnelles de `admin.tsx`, démonstration (selon D-04) | DET-07 | R-15 |
| Copilot activé explicitement par l'administrateur | UI-01, SEC-18 | R-16 |
| Rotation de `main.log` | OPS-04 | R-22 |

## Évolutions métier : décision préalable obligatoire

| Sujet | Constat | Décision à prendre | Réf. |
|---|---|---|---|
| Numérotation sur plusieurs postes | Compteurs locaux ; collisions mises de côté sans arbitrage | Règle D1, avec l'expert-comptable | SYN-11, E-01 |
| Synchronisation du stock et du livre | Non synchronisés | Périmètre de synchronisation | SYN-02, E-01 |
| Arbitrage des conflits | Table `sync_conflicts` sans écran | Écran d'arbitrage (D4) | E-01 |
| Limites de licence | `max_users` et `max_devices` jamais appliqués | Modèle commercial | LIC-02, E-02 |
| Durée hors connexion | Aucune limite ; `last_checked_at` jamais lu | Durée maximale | LIC-01, E-02 |
| Rattachement d'un second poste | `enrollExistingTenant` n'est appelé nulle part | Parcours de rattachement | LIC-04, E-01 |
| Brouillons FAC-064 et FAC-065 de la base installée | Anciens brouillons portant un numéro définitif | Conserver, annuler ou renuméroter (opération sur la **base réelle**, qui demande une autorisation explicite) | E-05 |
