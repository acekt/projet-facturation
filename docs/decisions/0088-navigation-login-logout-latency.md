# ADR-0088: Latence de navigation, de connexion et de déconnexion (desktop)

## Status

Accepted

## Scope

- Area: Navigation client du shell protégé, connexion, déconnexion, session Supabase
- Library or platform: Next.js 16 (App Router, Server Actions), framer-motion, @supabase/auth-js
- Installed version: Next.js 16.4.3 (mise à jour 16.4.6 en attente), @supabase/auth-js 2.117.3
- Related files:
  - `apps/desktop/components/pages/protected-app-shell.tsx`
  - `apps/desktop/lib/auth/supabaseSession.ts`
  - `apps/desktop/components/layout/navigation.tsx`
  - `apps/desktop/components/layout/topbar.tsx`
  - `apps/desktop/components/auth/force-password-change-dialog.tsx`
  - `apps/desktop/app/login/login-client.tsx`
  - `apps/desktop/tests/unit/supabase-session-logout.test.ts`

## Documentation Source

- Context7 source: non disponible dans la session
- Official fallback source: `node_modules/next/dist/docs/01-app/02-guides/server-actions.md` (dispatch séquentiel des Server Actions), `node_modules/next/dist/docs/01-app/01-getting-started/07-mutating-data.md`, code source installé de `@supabase/auth-js` 2.117.3 (`GoTrueClient._signOut`, `_removeSession`)
- Date checked: 2026-11-17

## Context

L'application n'a que trois routes (`/`, `/login`, `/setup`) ; les « pages » sont des modules chargés par `next/dynamic` dans `ProtectedAppShell`. Lenteurs constatées à la lecture du code :

1. `AnimatePresence mode="wait"` attendait la fin de l'animation de sortie (200 ms) avant de monter la page suivante, puis jouait 200 ms d'entrée.
2. Chaque module n'était téléchargé et évalué qu'au premier clic (plusieurs secondes en dev webpack).
3. Déconnexion : `signOut()` d'auth-js attend la requête réseau `/logout`, sans délai maximal, et n'efface la session persistée qu'après ; `logoutUser()` n'était lancé qu'ensuite.
4. Connexion : un filet de sécurité rechargeait toute l'application si `router.push("/")` n'avait pas abouti en 1,2 s, ce qui interrompait une navigation encore en cours (compilation de `/` en dev, poste lent) et provoquait un double chargement.

## Decision

1. Le shell monte la page suivante immédiatement : plus d'animation de sortie, entrée en fondu de 150 ms.
2. Une fois les données chargées (`isDataLoaded`), les modules sont préchargés un par un pendant les temps morts (`requestIdleCallback`, repli `setTimeout`), avec les mêmes spécificateurs que les `dynamic()`.
3. `SupabaseSessionManager.logout(timeoutMs = 2000)` borne la révocation réseau. En cas de dépassement ou d'erreur, il arrête le rafraîchissement automatique et supprime lui-même les clés persistées commençant par la `storageKey` d'auth-js (jeton, utilisateur, vérificateurs PKCE). Les trois boutons de déconnexion lancent `supabaseSession.logout()` et `logoutUser()` en parallèle et attendent les deux avant de recharger `/login`.
4. Le filet de sécurité de la connexion passe de 1,2 s à 8 s.

## Alternatives Considered

- `signOut({ scope: 'local' })` : rejeté, auth-js 2.117.3 appelle quand même `/logout` sur le réseau avant d'effacer la session.
- Déconnexion sans attendre le Cloud (fire-and-forget) : rejeté, le rechargement de page pouvait interrompre `signOut` avant l'effacement local et laisser le jeton Cloud sur le poste.
- Déplacer `runCloudSync` et `logoutUser` vers des Route Handlers pour sortir de la file des Server Actions : reporté (nouvelle surface d'API authentifiée, décision distincte).

## Risks

- Risk: si la révocation réseau expire, la session Supabase reste valide côté serveur jusqu'à son expiration naturelle.
- Mitigation: le jeton est supprimé du poste ; la révocation continue tant que la page n'est pas rechargée.
- Risk: `storageKey` est une propriété interne d'auth-js.
- Mitigation: lecture défensive (absence = pas d'effacement manuel) et test unitaire dédié ; à revérifier à chaque mise à jour d'auth-js.
- Risk: les Server Actions restent sérialisées par client ; une synchronisation Cloud en cours retarde toujours les actions des pages et `logoutUser()`.
- Mitigation: hors périmètre de cette fiche (voir alternative reportée).
- Risk: le préchargement augmente la mémoire du renderer après la connexion.
- Mitigation: chargement séquentiel pendant les temps morts, annulé au démontage du shell.

## Verification

- Command: `npx vitest run tests/unit/supabase-session-logout.test.ts` (depuis PowerShell : sous Git Bash, le harnais charge Vitest en double et échoue avant tout test)
- Test: `tests/unit/supabase-session-logout.test.ts` (réseau bloqué → main rendue à 2 s et clés effacées ; erreur → clés effacées ; succès → nettoyage laissé à auth-js)
- Manual check: dans l'application, naviguer entre modules, se déconnecter réseau coupé ou lent, se reconnecter ; vérifier l'absence de clé `sb-*-auth-token` dans le stockage local après déconnexion.
