# 15 — Exploitation, sauvegardes et maintenance

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).
>
> **Limites.** Aucune procédure n'a été déroulée pendant cet audit. Les emplacements réels sont constatés par les **métadonnées** de `%APPDATA%\Facturier` relevées dans l'empreinte initiale : noms, tailles, dates, sans lecture du contenu.

## 1. Cycle d'exploitation reconstitué

| Étape | Mécanisme | Automatisé ? | Documenté ? | Fichiers |
|---|---|---|---|---|
| **Installation** | Installeur NSIS x64. Configurations contradictoires : installation guidée ou en un clic ([DEV-02](21-EVIDENCE-REGISTER.md)). Données conservées à la désinstallation (`deleteAppDataOnUninstall: false`) | Oui | Partiellement (`docs/RUNBOOK.md` §4) | `electron-builder.yml` |
| **Premier démarrage** | Assistant en 6 étapes : identité, entreprise, facturation, banque, sécurité, administrateur | Oui | Oui (catalogue de la mission 09) | `app/setup/*`, `setup.actions.ts` |
| **Utilisateurs** | Création, rôle, suspension, retrait, réinitialisation par l'administrateur | Oui | Catalogue de la mission 09 | `user.actions.ts`, `components/pages/users.tsx` |
| **Sauvegarde quotidienne** | Au démarrage du serveur, au plus une par jour : `db.backup()` dans un fichier partiel, `PRAGMA integrity_check`, contrôle des comptages, renommage. **7 conservées** | Oui | ADR-0089. Le RUNBOOK est **contredit** (§3) | `instrumentation-node.ts:35`, `lib/backup.ts:38-150` |
| **Sauvegarde avant migration** | `VACUUM INTO` vérifié en lecture seule, avant chaque migration | Oui | ADR-0089 | `lib/db/migrations/index.ts:40-80` |
| **Vérification d'intégrité** | Seulement au moment de la sauvegarde | Oui | ADR-0089 | `lib/backup.ts:53-60` |
| **Restauration** | **Aucune fonction dans l'application** ([OPS-02](21-EVIDENCE-REGISTER.md)) | Non | RUNBOOK §1.1 : copie manuelle, **inexacte** (§3) | — |
| **Mise à jour** | electron-updater : vérification au démarrage, téléchargement et installation à la demande (Paramètres > Système) | Partiellement | ADR-0020 | `main/updater.js`, `UpdateManager.tsx` |
| **Journalisation** | `main.log` dans le dossier de données (environ 300 Ko constatés) ; sortie de Next redirigée vers ce journal ; journal d'audit métier en base | Oui | RUNBOOK §4.1 | `main/logging.js`, `lib/logger.ts` |
| **Rotation des journaux** | Aucune trouvée ([OPS-04](21-EVIDENCE-REGISTER.md)) | — | — | `main/logging.js` |
| **Surveillance** | Côté éditeur, télémétrie des postes et alertes métier du Hub, **seulement si le Cloud est activé**. Aucune surveillance technique locale | Partiellement | ADR-0039 | `TelemetryReporter.ts`, Hub |
| **Incidents** | Message de démarrage impossible, avec le chemin du journal (ADR-0092) ; procédures de synchronisation du RUNBOOK §2 **obsolètes** | Partiellement | — | `main.js`, `docs/RUNBOOK.md` |
| **Arrêt propre** | Message `facturier:shutdown` → fermeture de SQLite | Oui | ADR-0089 | `instrumentation-node.ts:19-27` |

## 2. Emplacements sur un poste installé

D'après le code et les métadonnées.

| Élément | Chemin | Remarque |
|---|---|---|
| Base | `%APPDATA%\Facturier\data\database.sqlite` (avec `-wal` et `-shm`) | Environ 3,3 Mo constatés |
| Sauvegardes quotidiennes | Dossier `backups` à côté de la base (`resolveBackupDir`, `lib/backup.ts:130`) | Les anciennes sauvegardes Electron `backup_AAAA-MM-JJ.sqlite` sont conservées sans gestion |
| Secrets | `%APPDATA%\Facturier\secrets.json` | En clair ([SEC-07](21-EVIDENCE-REGISTER.md)) |
| Préférence Cloud | `cloud-sync.json`, à côté de la base | Absent : Cloud désactivé |
| Journal | `%APPDATA%\Facturier\main.log` | — |
| PDF partagés | `Documents\Facturier\Partages` | `main/ipc.js:33-43` |
| Dossier `standalone\` | `%APPDATA%\Facturier\standalone\` | Origine non expliquée par le code actuel ([DEV-07](21-EVIDENCE-REGISTER.md)) |

## 3. Contradictions du `docs/RUNBOOK.md`

Ce document date du 28/10 et n'est pas modifié ([OPS-03](21-EVIDENCE-REGISTER.md)).

| RUNBOOK | Code réel | Conséquence |
|---|---|---|
| « Sauvegarde quotidienne via `main/backup.js` » | `main/backup.js` ne fait plus que journaliser ; la sauvegarde est faite par le serveur Next (`lib/backup.ts`) | Diagnostic erroné |
| Base dans `%APPDATA%\Facturier\database.sqlite` | Base dans `%APPDATA%\Facturier\data\database.sqlite` | La procédure manuelle **copierait le mauvais fichier** |
| Sauvegarde et restauration par `Copy-Item` du seul `.sqlite` | Base en mode WAL : il faut traiter le WAL, ou fermer proprement l'application avant | Risque de perdre les dernières transactions (ADR-0089 l'explique) |
| Tables `local_mutations` et `tenant_sync_state` | **N'existent pas** ; ce sont `sync_meta`, `sync_failures`, `sync_conflicts` | Procédures de synchronisation inapplicables |
| Secret dans `userData/session-secret.key`, régénéré sur 32 octets | `secrets.json` : `SESSION_SECRET` (48 octets) et `PASSWORD_SALT` | La rotation décrite ne s'applique pas ; supprimer `secrets.json` invalide aussi les anciens hachages |
| « Paramètres > Synchronisation > Synchroniser maintenant » | L'onglet s'appelle « Système » (carte Cloud). L'existence d'un bouton de synchronisation immédiate n'a pas été vérifiée | NON VÉRIFIÉ |

## 4. Ce qu'un administrateur ou un technicien doit savoir aujourd'hui

1. **Sauvegarder** : l'application le fait chaque jour, au démarrage, en gardant 7 copies. Pour une copie manuelle fiable, **fermer complètement Facturier** (instance unique) puis copier tout le dossier `data\`, fichiers `-wal` et `-shm` compris.
2. **Restaurer** : il n'y a pas d'écran. La seule voie est manuelle et **non documentée correctement** :
   1. fermer Facturier ;
   2. mettre de côté le dossier `data\` actuel ;
   3. placer la sauvegarde sous le nom `database.sqlite`, sans `-wal` ni `-shm` résiduels ;
   4. relancer.

   Cette procédure est déduite du code et **n'a pas été testée** : statut SUPPOSITION.
3. **Ne jamais supprimer `secrets.json`** sans savoir que toutes les sessions seront invalidées.
4. **Diagnostic** : `main.log`.
5. **Mise à jour** : Paramètres > Système > « Vérifier maintenant ». Elle dépend d'une publication GitHub, non vérifiée.
6. **Cloud** : désactivé par défaut. L'activer suppose un compte Supabase rattaché ; c'est la décision D3 (nature du projet Supabase).

## 5. Maintenance et support

- **Données de démonstration** : `scripts/seed*.ts`, `scripts/demo-seed/`, dont un jeu de données nommé d'après une entreprise réelle (voir [DET-07](17-TECHNICAL-DEBT-RISKS.md)).
- **Outils de diagnostic** : `scripts/diagnose-invoices-without-lines.ts`, `audit_database_coherence.ts`. Les scripts `clean-db-anomalies.js` et `deduplicate-database.js` ne sont **pas suivis** et **modifient une base** : à n'utiliser que sur une copie.
- **Aucun canal de support** (rapport d'erreur, envoi des journaux) n'est intégré à l'application.
