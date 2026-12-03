# ADR-0092: Synchronisation Cloud activable par poste, instance unique et splash de démarrage

## Status

Accepted

## Scope

- Area: authentification Desktop, synchronisation SQLite ↔ Supabase, processus principal Electron
- Library or platform: Electron 42 (`app.requestSingleInstanceLock`, événement `second-instance`), `@supabase/supabase-js` (client navigateur, `persistSession`), Next.js 16.4.3 (actions serveur)
- Installed version: Next.js 16.4.3, Electron 42.11.2
- Related files:
  - `apps/desktop/lib/cloud/cloudSyncPreference.ts`, `apps/desktop/app/actions/cloud-preference.actions.ts`
  - `apps/desktop/lib/auth/supabaseSession.ts`, `apps/desktop/app/login/login-client.tsx`, `apps/desktop/components/cloud-sync-runner.tsx`
  - `apps/desktop/app/actions/sync.actions.ts`, `apps/desktop/app/actions/setup.actions.ts`, `apps/desktop/lib/sync/CloudSyncService.ts` (type `SyncReport`)
  - `apps/desktop/components/features/settings/CloudSyncSettingsCard.tsx`, `apps/desktop/components/pages/settings.tsx`
  - `apps/desktop/main.js`, `apps/desktop/main/window.js`
  - Tests : `tests/unit/cloud-sync-preference.test.ts`, `tests/unit/main-single-instance-splash.test.ts` ; adaptés : `tests/unit/cloud-sync.test.ts`, `tests/unit/supabase-session-logout.test.ts`, `tests/unit/security/tenant-isolation-hardening.test.ts`

## Documentation Source

- Context7 source: non disponible dans la session
- Official fallback source :
  - **Electron**, `app.requestSingleInstanceLock()` et événement `second-instance` : le verrou est lié au dossier `userData`, d'où sa demande après `app.setName` ;
  - **auth-js** : clé de stockage par défaut `sb-<référence>-auth-token`, et rafraîchissement automatique d'une session persistée dès la création du client ;
  - **Next.js**, actions serveur appelées depuis un composant client.
- Date checked: 2026-11-23

## Context

- **Supabase contacté sans demande**. L'écran de connexion ouvrait une session Supabase après **chaque** connexion locale réussie, pour la synchronisation Cloud. Si la connexion locale échouait, il tentait aussi une connexion Supabase (repli Cloud).
  - De plus, le client Supabase était créé au chargement de la page. Une session déjà enregistrée pouvait donc être rafraîchie automatiquement, donc contacter Supabase.
  - Aucun réglage ne permettait de l'empêcher. Constaté le 2026-11-23 pendant une reproduction : une connexion de test a atteint le Supabase réel.
  - **Décision de l'utilisateur** : un réglage activable, sans supprimer la synchronisation.
- **Deux instances simultanées**. Le 23/11, deux instances ont tourné en même temps sur la même base, avec deux serveurs (ports 3000 et 3001). L'application ne demandait aucun verrou d'instance unique.
- **Pas de splash en production**. `main.js` ne l'ouvrait qu'en développement. En production, rien ne s'affichait pendant le démarrage du serveur embarqué (environ 10 s le 23/11), ce qui explique le double lancement.

## Decision

1. **Réglage « Synchronisation Cloud » par poste, désactivé par défaut**.
   - **Stockage** : fichier `cloud-sync.json` à côté de la base locale. Il n'est pas dans la table `settings`, qui est synchronisée : activer le Cloud sur un poste ne doit pas l'activer ailleurs.
   - **Modification** : administrateur uniquement, depuis Paramètres > Système, avec trace dans le journal d'audit.
   - **Lecture** : possible sans session, car l'écran de connexion doit savoir s'il peut contacter Supabase. L'action ne renvoie qu'un booléen.
2. **Désactivé, aucun contact avec Supabase** :
   - **Client navigateur** : il n'est créé qu'une fois le réglage confirmé par le serveur local. Avant cela, l'accès au client lève `CloudSyncDisabledError`.
   - **Session enregistrée** : elle est effacée localement, sans requête réseau.
   - **Connexion** : ni session Cloud en arrière-plan, ni repli Cloud. La réinitialisation du mot de passe par e-mail, qui passe par le Cloud, renvoie un message explicite.
   - **Synchronisation** : `runCloudSync` renvoie `skipped` avec le motif `disabled`, sans appeler `syncWithCloud`. Le module de synchronisation ne démarre pas.
   - **Configuration initiale** : aucun compte Cloud n'est créé (`provisionCloudAccount`).
   - **Déconnexion** : effacement local uniquement.
3. **Activé** : le fonctionnement antérieur reprend à la connexion suivante.
4. **Rattachement à une organisation Cloud existante** (assistant de configuration) : c'est un choix explicite de l'utilisateur, qui suppose le Cloud. Le réglage est donc activé une fois le rattachement réussi.
5. **Instance unique**.
   - **Verrou** : `app.requestSingleInstanceLock()` est demandé juste après `app.setName('Facturier')`, avant le journal, les IPC, la base et le serveur.
   - **Second lancement** : il quitte aussitôt et remet au premier plan la fenêtre principale, ou le splash si le démarrage est en cours.
6. **Splash en production**.
   - **Ouverture** : avant le démarrage du serveur embarqué.
   - **Fermeture** : à l'affichage de la fenêtre principale, ou avant le message d'erreur de démarrage, que le splash, toujours au premier plan, masquerait sinon.
   - **Délai de secours** : 15 s. Au-delà, la fenêtre principale est affichée même sans le signal de rendu de l'interface.

## Risks

- **Postes qui synchronisaient déjà** : ils cessent de synchroniser après la mise à jour, jusqu'à ce qu'un administrateur active le réglage. Ce comportement est voulu, car il est le plus sûr par défaut, mais il doit être connu.
- **Fichier `cloud-sync.json` illisible ou absent** : il vaut « désactivé ».
- **Splash et instance unique** : vérifiés par tests statiques sur `main.js` et `main/window.js`, sans lancer Electron. Un lancement réel ouvrirait le dossier de données de l'utilisateur.

## Verification

- `tests/unit/cloud-sync-preference.test.ts` (7 tests) :
  - désactivé par défaut ;
  - modification réservée à l'administrateur ;
  - `runCloudSync` sans appel à `syncWithCloud` quand le réglage est désactivé, puis avec appel une fois activé ;
  - aucun client Supabase créé quand le réglage est désactivé ;
  - session enregistrée effacée localement, sans requête.
- `tests/unit/main-single-instance-splash.test.ts` (4 tests) :
  - ordre des opérations dans `main.js` (verrou demandé avant toute initialisation, splash ouvert avant le serveur, splash fermé avant le message d'erreur) ;
  - délai de secours du splash.
- **Installeur reconstruit** (2026-11-23 20:46, SHA-256 `A078A59C…92D3A7`) :
  - l'archive `main.js` embarquée contient le verrou d'instance unique et le splash de production ;
  - **essai dans l'application construite**, sur une copie de la base, avec un navigateur limité à `127.0.0.1` :
    - réglage désactivé : **0** requête externe après la connexion et le premier cycle de synchronisation (12 s) ;
    - l'interrupteur de Paramètres > Système passe à « Activée » et écrit `cloud-sync.json` dans la copie ;
    - après reconnexion, la session Cloud est de nouveau tentée (requête bloquée par le test).
- **Tests existants** :
  - `cloud-sync.test.ts` et `supabase-session-logout.test.ts` réussissent, avec le réglage activé explicitement, puisqu'ils portent sur la synchronisation ;
  - `tenant-isolation-hardening.test.ts` retrouve exactement ses 26 échecs volontaires connus.
