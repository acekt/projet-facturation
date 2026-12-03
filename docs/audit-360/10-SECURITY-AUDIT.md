# 10 — Cybersécurité et revue OWASP (passive)

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).
>
> **Méthode.** Revue **passive** du code et des configurations : aucun test d'intrusion, aucun fuzzing, aucune exploitation, aucun scan réseau.
>
> **Secrets.** Les valeurs de secrets n'ont été ni lues pour elles-mêmes ni reproduites. Seuls leur **type**, leur **emplacement** et leur **forme** ont été qualifiés : préfixe, longueur, valeur tronquée ou non.

## 1. Surface d'exposition

- **Desktop**
  - Le serveur Next écoute sur `127.0.0.1` (`main/server.js:343`). Il n'est donc pas joignable depuis le réseau, mais il l'est depuis **tout processus et tout utilisateur de la machine**.
  - La fenêtre est isolée : `contextIsolation`, `sandbox`, `nodeIntegration: false` (`main/window.js:182-187`).
  - Les nouvelles fenêtres et la navigation sont filtrées (`setWindowOpenHandler`, `will-navigate`, `window.js:373-390`).
  - `webSecurity` est désactivé en développement seulement (`window.js:187`).
- **Hub** : application web exposée sur Internet, sous réserve d'un déploiement réel, NON VÉRIFIÉ. Elle accède à la base par la clé `service_role`.
- **Cloud** : Supabase, avec RLS.

## 2. Registre des risques

Gravité : **Critique / Élevée / Moyenne / Faible**. Elle tient compte du contexte d'usage, décrit dans la colonne « Scénario ».

| ID | Catégorie OWASP | Description | Fichier (origine) | Preuve | Scénario de risque | Gravité | Recommandation |
|---|---|---|---|---|---|---|---|
| **SEC-01** (F1) | A01 Contrôle d'accès, A07 Authentification | `syncSupabaseSession` émet une session et crée ou promeut un utilisateur à partir d'un rôle et d'un tenant **fournis par l'appelant**, sans vérifier de jeton | `app/actions/auth.actions.ts:468-570` [LOCAL-MODIFIÉ ; HEAD comprenait en plus une promotion par le préfixe `admin@`] | Lecture du code : aucun `getUser(jwt)` côté serveur | Un utilisateur ou un processus local invoque l'action avec `role: 'admin'` et obtient une session administrateur, puis l'accès complet | **Élevée** | Vérifier le jeton côté serveur (`auth.getUser`), imposer le rôle et le tenant lus dans `profiles`, refuser si le Cloud est désactivé |
| **SEC-02** (F2) | A01 | `runCloudSync(accessToken)` : jeton fourni par le navigateur. Le jeton est bien **vérifié auprès de Supabase** (`sb.auth.getUser`, `CloudSyncService.ts:270-271`). Mais `resolveContext` ré-étiquette ensuite **toutes** les données locales au tenant du profil cloud de ce jeton (`reconcileLocalTenantId`, l.344) | `app/actions/sync.actions.ts` ; `lib/sync/CloudSyncService.ts:269-345` [LOCAL-MODIFIÉ] | Lecture | Un jeton d'un autre tenant ré-étiquette et pousse les données locales vers ce tenant | **Élevée si le Cloud est activé** ; nulle sinon | Refuser tout changement de tenant pendant la synchronisation ; vérifier l'expiration |
| **SEC-03** (F4) | A01 (isolation) | `buildTenantFilter` renvoie un filtre vide si le tenant est absent | `lib/api/tenant.ts:58-70` [HEAD] | Lecture | Une requête sans tenant voit toutes les lignes de la base | Moyenne : une base contient en pratique un seul tenant | Lever une erreur si le tenant est absent |
| **SEC-04** (F5) | A01 | Repli sur le tenant du premier administrateur | `lib/api/tenant.ts:39-46` [HEAD] | Lecture | Une session sans tenant hérite du tenant administrateur | Moyenne | Supprimer le repli |
| **SEC-05** (F6) | A01, A04 | Copilot sans session : contexte du premier utilisateur actif, en privilégiant un administrateur. Données métier envoyées au fournisseur d'IA | `app/actions/ai-copilot.actions.ts:129-150`, `1149`, `1227` [NON-SUIVI] | Lecture | Un appel local sans session obtient des réponses portant sur les données de l'entreprise, et consomme la clé d'IA | **Élevée si une clé d'IA est configurée** ; Faible sinon | Exiger la session ; activation explicite par l'administrateur |
| **SEC-06** | A01, A02 (exposition) | `getSettings` renvoie `SELECT *` de `settings`, dont **`smtpPass` en clair**, à toute session, opérateur compris. Le mot de passe est stocké en clair (migration 0008) | `app/actions/settings.actions.ts:13-24` [HEAD] ; `lib/db/migrations/0008_smtp_settings.ts` | Lecture | Un opérateur lit le mot de passe de la messagerie de l'entreprise dans les outils de développement ou le store | **Élevée** | Ne jamais renvoyer le secret ; le chiffrer au repos (`secretStore`) |
| **SEC-07** | A02 (secrets) | `secrets.json` (`SESSION_SECRET`, `PASSWORD_SALT`) écrit **en clair** dans `%APPDATA%\Facturier`. `mode: 0o600` est sans effet sous NTFS (INTERPRÉTATION). La documentation annonce des « secrets chiffrés par machine » | `main/secrets.js:13-46` [HEAD] ; `docs/ARCHITECTURE.md` §4 | Lecture ; présence du fichier constatée par ses métadonnées (193 octets) | Quiconque lit le profil Windows forge des cookies de session (HMAC) | Moyenne | `safeStorage` d'Electron (DPAPI) |
| **SEC-08** | A02 | Mots de passe en bcrypt (coût 10). Ancien `sha256(mot de passe + sel)` accepté et converti à la connexion | `auth.actions.ts:89-135` | Lecture | Les anciens hachages non convertis restent faibles | Faible | Forcer la conversion, ou réinitialiser les comptes concernés |
| **SEC-09** | A05 (configuration) | Secret de développement de repli **codé en dur**, utilisé si `NODE_ENV=development` ou `VITEST` | `auth.actions.ts:75-86` ; `lib/api/auth.ts:4-20` | Lecture | Une construction lancée par erreur en mode développement signerait les sessions avec un secret public | Faible | Échec franc hors tests |
| **SEC-10** | A07 | Limitation des tentatives de connexion **en mémoire**, par identifiant | `auth.actions.ts:30-73` | Lecture | Un redémarrage remet le compteur à zéro ; aucune limite par source | Faible (poste local) | Persister le compteur |
| **SEC-11** | A07 | Cookie HMAC de 7 jours, `sameSite` non précisé, rôle figé dans le cookie, aucune révocation | `lib/api/auth.ts:87-118` ; `auth.actions.ts:266-270` | Lecture | Un compte désactivé ou rétrogradé garde ses droits dans les actions jusqu'à l'expiration ([AUTH-01](21-EVIDENCE-REGISTER.md)) | Moyenne | Relire `users` dans `getSession` ; `sameSite: 'strict'` |
| **SEC-12** | A04 (IPC) | `validateSender` accepte toute origine `127.0.0.1` ou `localhost`, **quel que soit le port**. `app:show-item-in-folder` accepte un chemin quelconque | `main/ipc.js:12-21, 126-135` [LOCAL-MODIFIÉ] | Lecture | Une page locale servie sur un autre port, si elle était chargée dans la fenêtre, pourrait appeler l'IPC. Risque limité par le filtrage de la navigation | Faible | Lier la vérification au port du serveur |
| **SEC-13** | A01, A07 (Hub) | `requireSuperadmin` [HEAD] accorde le rôle super-administrateur à partir de `profiles.role`, d'une claim `app_metadata`, **ou d'une liste d'e-mails avec une valeur par défaut codée en dur**. MFA non obligatoire | `apps/web-hub/src/lib/auth/dal.ts:51-81` [HEAD] | Lecture | Toute personne qui contrôle l'adresse par défaut ou un profil `superadmin` accède au Hub, qui lit avec la clé `service_role`, sans second facteur | **Critique si le Hub est déployé depuis `main`** | Intégrer la branche F3 (`platform_admin_status`, AAL2 obligatoire), présente dans [AUTRE-WORKTREE:facturier-sec-f3] et **non intégrée** |
| **SEC-14** | A05 (Hub) | Le client administrateur se replie sur la clé anon, puis sur une clé factice ; URL de projet codée en dur en repli | `apps/web-hub/src/utils/supabase/admin.ts` [HEAD] ; `app/admin/settings/page.tsx` | Lecture | Une configuration manquante passe inaperçue (comportement dégradé silencieux) | Moyenne | Échouer franchement si `SUPABASE_SERVICE_ROLE_KEY` est absente |
| **SEC-15** | A01 (Next.js) | Actions invocables depuis les routes publiques `/login` et `/setup` (identifiants d'action globaux) | `proxy.ts` [HEAD] | **SUPPOSITION** sur le fonctionnement de Next ; non testé | Rend atteignables sans session les actions sans garde (SEC-01, SEC-05, `hub.actions`) | Dépend de SEC-01 et SEC-05 | Garde de session dans **chaque** action |
| **SEC-16** | A03 Injection SQL | Aucune concaténation de données utilisateur dans du SQL trouvée. Les fragments interpolés sont des filtres de tenant paramétrés, des noms de table internes ou une direction de tri en liste blanche (`audit.actions.ts:103-107`) | `app/actions/*`, `lib/repositories/*`, `lib/sync/*` | Recherche des interpolations dans les requêtes | — | Faible | Garder le SQL paramétré |
| **SEC-17** | A03 XSS | Aucun `dangerouslySetInnerHTML`. Le HTML envoyé aux IPC d'impression vient du rendu React | `components/**` ; `main/ipc.js:52+` | Recherche | — | Faible | — |
| **SEC-18** | A02, A04 (données sortantes) | Copilot : appel Gemini avec la clé dans l'URL (`?key=`) ; contexte métier (clients, factures) envoyé à un tiers | `ai-copilot.actions.ts:1149, 1227` [NON-SUIVI] | Lecture | Fuite de données vers un fournisseur ; clé visible dans les journaux d'un proxy | Moyenne | Activation explicite, avertissement, en-tête `x-goog-api-key` |
| **SEC-19** | A02 | Les mots de passe des membres en attente de création cloud sont chiffrés en AES-GCM, avec une clé dérivée de `SESSION_SECRET` | `lib/crypto/secretStore.ts` [HEAD] | Lecture | La protection tombe si `secrets.json` est lu (SEC-07) | Faible | — |
| **SEC-20** | A05 / données | **Fichier d'exemple suivi par Git** `apps/web-hub/.env.example` (commit `acd121e`, 23/10) : les clés Supabase y sont **tronquées** (se terminent par `...`) donc inutilisables ; l'URL de projet et une valeur `SESSION_SECRET` de 58 caractères ne sont **pas génériques** | `apps/web-hub/.env.example` [HEAD] | Forme des valeurs, sans lecture du contenu | Si cette valeur de `SESSION_SECRET` a servi dans un environnement réel, elle est publique dans l'historique Git | Moyenne (NON VÉRIFIÉ : usage réel inconnu) | Remplacer par des valeurs génériques ; changer le secret s'il a servi |
| **SEC-21** | A05 | Instantané de session Playwright suivi par Git : `apps/desktop/tests/e2e/.auth/adminState.json`, avec un cookie `auth_session@localhost` expiré le 03/10/2026 | [HEAD] | Noms des cookies seulement | Signé avec un secret de développement : risque faible | Faible | Exclure du dépôt |
| **SEC-22** | A08 (intégrité de la livraison) | Installeur **non signé** ; mise à jour par GitHub Releases sans signature de code configurée | `electron-builder.yml`, `package.json` (bloc `build`) | Absence de `certificateFile`, `cscLink` et des clés de signature | Avertissement SmartScreen ; confiance de la mise à jour limitée à HTTPS et GitHub | Moyenne | Signature Authenticode |
| **SEC-23** | A09 (journalisation) | Journal d'audit présent pour les actions métier. Les modifications des listes personnalisables ne sont pas tracées. Le journal `main.log` n'a pas de rotation | `custom-options.actions.ts` ; `main/logging.js` | Lecture | Traçabilité incomplète ; croissance du journal | Faible | — |
| **SEC-24** | A06 (composants) | Next 16.4.3 et Electron 42.11.2 : avis de sécurité signalés le 18/11 (`CURRENT_STATE.md` §4 et §5.3) | `package.json` | **Historique**, non revérifié (pas d'accès réseau) | Selon l'avis concerné | NON ÉVALUABLE | Vérifier les avis, puis mettre à jour dans un environnement isolé |

## 3. Couverture des thèmes demandés

| Thème | Conclusion | Référence |
|---|---|---|
| IDOR / BOLA | Les lectures sont volontairement ouvertes à toute l'équipe du tenant (ADR-0097). Les écritures contrôlent l'auteur via `Permissions`. Le risque inter-tenant dépend de F4 et F5 | SEC-03, SEC-04 |
| CSRF | Server Actions : Next vérifie l'origine des requêtes d'action (mécanisme du framework, NON VÉRIFIÉ ici). Cookie sans `sameSite` explicite | SEC-11 |
| SSRF | Le serveur n'appelle que des URL fixes (Supabase, Gemini, OpenAI, SMTP configuré). L'hôte SMTP est choisi par l'administrateur, ce qui est attendu | — |
| Affectation de masse | Validation zod dans la plupart des actions d'écriture. `updateClient` est désormais partiel et sur liste blanche (M08-007) | [07](07-BACKEND-API-AUDIT.md) §2 |
| Traversée de chemin | Noms de PDF nettoyés (`sanitizePdfFilename`, `ipc.js:45-50`) ; `show-item-in-folder` ne fait que révéler un fichier | SEC-12 |
| Fichiers téléversés | Logo et justificatifs stockés en base64. Taille et type non vérifiés en détail | NON VÉRIFIÉ |
| Communications | Supabase et IA en HTTPS. SMTP par un **client écrit à la main**, en TLS ou STARTTLS (`SmtpMailer.ts`) : robustesse de la validation des certificats NON VÉRIFIÉE | [INT-03](21-EVIDENCE-REGISTER.md) |
| Dépendances | Non vérifiable hors ligne | SEC-24 |
| Masquage des journaux | `lib/logger.ts` masque tokens et mots de passe (`***REDACTED***`), d'après la documentation et la lecture des noms de fonctions | PARTIELLEMENT CONFIRMÉ |

## 4. Les failles F1 à F6 : contexte historique et état statique actuel

**Source** : la suite `apps/desktop/tests/unit/security/tenant-isolation-hardening.test.ts` [NON-SUIVI], écrite par la mission de sécurité 03. Elle compte 41 cas, en 5 groupes : A tenant, B session cloud, C synchronisation, D actions inter-tenant, E Copilot.

**Résultats historiques**
- 26 échecs volontaires, relevés le 18/11 (`CURRENT_STATE.md` §6, à partir des fichiers JSON de résultats).
- 25 échecs le 24/11, après la correction de B6, d'après ADR-0093 [NON-SUIVI, source interne à la mission 09].

Ces chiffres **ne sont pas transposés** au 30/11 : aucun test n'a été exécuté pendant cet audit.

| Faille | Mécanisme mis en cause | Présent dans le code au 30/11 ? |
|---|---|---|
| F1 | Rôle et tenant fournis par le client dans `syncSupabaseSession` | **Oui** (SEC-01) ; la promotion par `admin@` a été retirée |
| F2 | Ré-étiquetage du tenant pendant la synchronisation | **Oui** (SEC-02) |
| F3 et E1 | Cloud : `profiles`, `platform_admins`, `attach_member` | Corrigé **seulement** sur la branche F3, non intégrée à `main` (SEC-13) |
| F4 | Filtre vide | **Oui** (SEC-03) |
| F5 | Repli sur le premier administrateur | **Oui** (SEC-04) |
| F6 | Copilot sans session | **Oui** (SEC-05) |

Cette colonne est un **constat statique sur le code**, pas un résultat de test.
