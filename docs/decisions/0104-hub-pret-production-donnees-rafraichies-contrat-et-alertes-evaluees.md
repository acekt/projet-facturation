# ADR-0104: Vérification Hub et desktop pour la production du 27/12 — écrans rafraîchis, contrat modifiable, alertes évaluées, Net HT et PDF natif Electron

## Status

Accepted

## Scope

- Area: Web Hub, Supabase, Desktop. Concerne les écrans d'administration (annonces et alertes, finance, adoption, licences, sécurité), la palette de commandes, la vue 360° d'une organisation (formule et licence) et l'évaluation des règles d'alerte. Côté desktop, le Net HT imprimé dans le PDF, et le PDF et l'impression natifs d'Electron.
- Library or platform: Next.js 16.4.3 (App Router, server actions, `router.refresh()`), React 19, PostgreSQL / Supabase (PL/pgSQL, pg_cron), Electron 42 (`webContents.printToPDF`), Tailwind CSS v4
- Installed version: Next.js 16.4.3 (Hub), @supabase/supabase-js (version du dépôt)
- Related files:
  - Écrans rafraîchis : `src/components/admin/adoption-funnel-view.tsx`, `announcements-alerts-view.tsx`, `finance-overview-view.tsx`, `licences-management-view.tsx`, `security-audit-view.tsx`
  - Palette : `src/components/admin/command-palette.tsx` (prop `onOpen`), `src/components/admin/header.tsx`
  - Journal de sécurité : `src/lib/kpi/securityQueries.ts`, `src/components/admin/security-audit-view.tsx`
  - Vue 360° : `src/app/admin/tenants/[id]/page.tsx`, `src/components/admin/tenant-360-view.tsx` (carte « Contrat & licence »)
  - Alertes : `src/lib/kpi/announcementActions.ts`, `supabase/migrations/20261227120000_hub_alerts_evaluation.sql` (nouveau)
  - Desktop : `apps/desktop/components/pdf-document.tsx` (`computePdfNetHT`), `apps/desktop/components/printable-document.tsx`, `apps/desktop/lib/electron-print.ts` (`buildPrintHtml`, `collectDocumentCss`)
  - Tests : `apps/web-hub/tests/hub-pages-render.test.ts`, `apps/desktop/tests/unit/pdf-net-ht-2026-12-27.test.ts` et `apps/desktop/tests/unit/electron-print-html-2026-12-27.test.ts` (nouveaux)

## Documentation Source

- Context7 source : non consulté pour ce lot. Les changements réutilisent des API déjà présentes dans le dépôt (`router.refresh()`, `supabase.rpc`, `cron.schedule`).
- Official fallback source : `node_modules/next/dist/docs/` (App Router : un rafraîchissement renvoie de nouvelles props aux composants client sans réinitialiser leur état).
- Date checked: 2026-12-27

## Context

Avant la mise en production, toutes les fonctions du Hub ont été testées le 27/12 contre une pile Supabase locale (Docker : Postgres, GoTrue avec MFA, PostgREST). Le Hub tournait sur :4000 et était piloté par Playwright. Constats :

- **H1, écrans figés** : cinq vues copiaient leurs données dans `useState(initialData)`. Après une action (désactiver une annonce, acquitter une alerte, prolonger une licence) ou « Actualiser », `router.refresh()` apportait les nouvelles données sans que l'écran change. Les compteurs ne bougeaient qu'au rechargement complet.
- **H2, palette** : en mode contrôlé, Ctrl+K n'ouvrait rien, parce que l'en-tête ne recevait jamais la demande d'ouverture.
- **H3, journal de sécurité faux** : les actions sont journalisées en minuscules (`tenant.suspend`, `tenant.break_glass_access`) ou en majuscules (`LICENSE_EXTEND`). Les compteurs et les filtres comparaient en majuscules seulement. « Bris de glace » et « Suspensions » restaient donc à 0.
- **H4, contrat non modifiable** : `updateTenantPlanAction` et `extendLicenseAction` existaient, mais aucun écran ne permettait de changer la formule d'une organisation. Le bouton « Prolonger » n'apparaissait que pour les licences échéant sous 30 jours.
- **H5, alertes jamais levées** : `hub_evaluate_alerts` n'était appelée par rien. `hub_metric_value` lisait aussi une colonne `expires_at` qui n'existe pas, et la règle d'échéance de licence ne pouvait jamais se déclencher. Une alerte fermée à la main revenait aussi au cycle suivant.
- **D1, Net HT du PDF** : le PDF calculait le Net HT comme `taxBase − CSS`. Les factures enregistrées avant que la CSS n'entre dans la base taxable ont `taxBase = HT`. Pour FAC-063 (HT 210 000 FCFA, sans remise), le PDF imprimait donc « Net HT 207 900 FCFA », alors que l'aperçu A4, les détails et les exports affichaient 210 000.
- **D2, PDF natif Electron** : dans l'application installée, « Télécharger PDF », « Imprimer » et le PDF joint au partage passent par une fenêtre cachée et `printToPDF`. Le HTML envoyé chargeait Tailwind depuis Internet (`cdn.tailwindcss.com`, en v3), alors que l'application utilise Tailwind v4.
  - Constaté dans la vraie fenêtre Electron : le logo par défaut occupait la moitié de la page (`h-15` n'existe pas en v3), l'en-tête se chevauchait, et le bas de la facture (montant en lettres, signature, pied de page) était rogné par la feuille de 296,5 mm.
  - Hors ligne, le PDF sortait sans style. Le chargement pouvait même dépasser le délai de 15 s et faire échouer l'export, ce qui contredit le fonctionnement hors ligne de l'application.

## Decision

- **H1** : les cinq vues lisent directement `initialData` (`const data = initialData`). Les vues qui resynchronisent déjà leur état par `useEffect` (`sync-fleet-view`, `tenants-table`) ne changent pas.
- **H2** : `CommandPalette` reçoit `onOpen`, appelée quand le raccourci ouvre la palette. L'en-tête la branche sur `setIsCommandOpen(true)`.
- **H3** : la comparaison des actions se fait en majuscules, côté requête (`securityQueries.ts`) et côté filtres (`security-audit-view.tsx`).
- **H4** : la vue 360° reçoit le catalogue des formules actives et affiche une carte « Contrat & licence ». On y choisit une formule, puis on prolonge de 30, 90, 180 ou 365 jours, avec un motif obligatoire. Chaque action est journalisée par les server actions existantes. Le texte de la carte annonce qu'une prolongation réactive une organisation suspendue ou expirée, comme le fait déjà `extendLicenseAction`.
- **H5** : migration `20261227120000_hub_alerts_evaluation.sql`, idempotente.
  - `hub_metric_value` corrigée :
    - erreurs de synchronisation sur 24 h ;
    - jours depuis la dernière synchronisation, 0 sans poste ;
    - jours avant échéance de `license_expires_at`, sinon `trial_ends_at`, et 9999 sans échéance.
  - `hub_evaluate_alerts` :
    - réservée au super-administrateur ou au rôle service ;
    - ne recrée pas une alerte ouverte ou acquittée ;
    - respecte 24 h de silence après une fermeture manuelle ;
    - résout d'elle-même une alerte dont la condition a disparu.
  - Trois règles par défaut, ajoutées seulement si absentes : `sync_errors_high`, `device_stale_7d` et `license_expiring_soon`.
  - Planification pg_cron toutes les 15 minutes, si l'extension est présente.
  - L'ouverture de la page « Annonces & alertes » lance aussi une évaluation. Un échec est seulement journalisé.
- **D1** : `computePdfNetHT` calcule le Net HT comme HT brut moins remise, comme les autres écrans. Un avoir n'a pas de remise propre et garde `taxBase − CSS`. Le document imprimable suit la même règle.
- **D2** : `buildPrintHtml` n'appelle plus aucune ressource Internet.
  - Il embarque les feuilles de style de la page (`document.styleSheets` : Tailwind v4 compilé et le `<style>` du gabarit A4). Le PDF est donc identique à l'aperçu affiché.
  - Un `<base>` pointe vers le serveur local, pour les URL relatives.
  - En impression, le masquage global du thème (`body * { visibility: hidden }`) est neutralisé dans ce document, dont la feuille A4 est le seul contenu.

## Alternatives Considered

- Garder un CSS externe pour l'impression Electron (fichier Tailwind précompilé livré avec l'application) : écarté. Il faudrait le maintenir en phase avec les classes du gabarit, alors que les feuilles de la page sont déjà exactes.
- Garder `useState` et ajouter un `useEffect` de resynchronisation dans chaque vue : écarté. Ces vues ne modifient pas leurs données localement, donc l'état n'apporte rien.
- Évaluer les alertes uniquement par pg_cron : écarté comme seul moyen, car l'extension peut manquer. L'évaluation à l'ouverture de la page garantit au moins des alertes à jour quand on les consulte.
- Empêcher qu'une prolongation réactive une organisation suspendue à la main : non tranché, car c'est une règle métier. Le comportement actuel est conservé et affiché.

## Risks

- La migration `20261227120000` n'est pas appliquée à la base Cloud réelle : c'est à l'utilisateur de l'appliquer. Sans elle, l'appel à `hub_evaluate_alerts` échoue, l'échec est journalisé, et la page s'affiche quand même.
- pg_cron absent en production : il n'y a ni évaluation périodique ni rollup `kpi_tenant_daily`, et les indicateurs historiques restent vides.
- Points ouverts, non traités ici :
  - les quotas `max_users` et `max_devices` des formules ne sont appliqués nulle part ;
  - le bris de glace ne débloque rien de plus que le bandeau, et ce bandeau disparaît au rechargement ;
  - la liste « Prolonger » de la page Licences ne montre que les échéances sous 30 jours (la vue 360° couvre désormais le reste).
- Les polices à URL relative sont demandées au serveur local depuis une page `file://` : sans en-tête CORS, elles peuvent être refusées, et le PDF retombe alors sur Segoe UI, prévu dans la pile de polices du gabarit.
- Le moteur PDF tente de charger son module WebAssembly depuis une URL `data:`, refusée par `connect-src`. Il se rabat sur un autre chemin et le PDF est produit (environ 5,6 s), mais chaque génération inscrit deux erreurs dans la console. Ce point n'est pas corrigé : modifier la CSP demande une vérification dans l'application installée.
- Next.js 16.4.3 fait l'objet d'avis de sécurité, corrigés en 16.5.3 : une mise à jour séparée est recommandée.

## Verification

- Pile locale (Docker : Postgres, GoTrue, PostgREST, passerelle sur 127.0.0.1:54331), Hub sur :4000 piloté par Playwright avec MFA TOTP :
  - les 10 pages d'administration répondent ;
  - création, filtres, recherche et export CSV des organisations ;
  - onglets 360°, notes, bris de glace, suspension et réactivation ;
  - changement de formule et prolongation de 365 jours : échéance au 28/12/2027, MRR mis à jour et ligne `LICENSE_EXTEND` au journal ;
  - annonce ciblée, puis désactivée, avec mise à jour immédiate ;
  - alerte acquittée puis fermée, compteurs à 0 sans rechargement ;
  - filtres de sécurité justes (Bris de glace 1, Suspensions 3) et export CSV ;
  - export du parc, pages finance et adoption ;
  - palette Ctrl+K (ouverture, navigation, Échap) ;
  - affichage mobile à 390 px sans débordement ;
  - déconnexion, et redirection vers `/login` sans session ;
  - un compte non super-administrateur reçoit un 403.
- Migration d'alertes sur la base locale :
  - appliquée deux fois sans erreur ;
  - une alerte créée, sans doublon après acquittement ;
  - résolution automatique quand la condition disparaît ;
  - pas de recréation dans les 24 h suivant une fermeture manuelle, recréation après 25 h ;
  - refus pour un utilisateur d'organisation (« réservé au super-administrateur »).
- Hub : `npx tsc --noEmit` (0 erreur) et `npx vitest run` (9 fichiers, 77 tests). Deux contrôles ont été ajoutés : l'appel à `hub_evaluate_alerts`, et des compteurs d'audit justes quelle que soit la casse.
- Desktop, sur une copie de la base de développement (`next dev` :3108, réseau coupé), piloté par Playwright :
  - tour des sections, tableau de bord, recherche, notifications, copilote ;
  - création de client (doublon et téléphone invalide refusés), de facture et de devis (DEV-051) ;
  - prestations, stock (+5, et retrait supérieur au stock refusé avec message), livre des comptes ;
  - règlement partiel (100 000 FCFA, reste 154 660 proposé), avoir, annulation ;
  - conversion DEV-051 en FAC-069 (un devis expiré ou en brouillon n'est pas convertible, dans le menu comme dans les détails) ;
  - menus, mode sombre, prévisions, onglet Système, déconnexion et reconnexion ;
  - création d'un opérateur, première connexion avec changement de mot de passe imposé, puis tour de ses 6 sections ;
  - PDF de FAC-063 régénéré : « NET HT 210 000 FCFA ».
- Desktop : `npx tsc --noEmit` (0 erreur) ; `pdf-net-ht-2026-12-27.test.ts` et `audit-complet-2026-12-24.test.ts` : 18/18.
- Vraie fenêtre Electron 42 pilotée par Playwright (`_electron`, mode dev sur `next dev` :3005, profil `--user-data-dir` isolé ; dialogues, `print`, `shell` et dossier Documents neutralisés dans le processus principal) :
  - API du preload présente, version 1.0.0 ;
  - PDF de facture (FAC-063), de devis (DEV-050) et d'avoir (AVR-017) : une page, avec logo, en-tête, montant en lettres, signature et pied de page ;
  - impression transmise au moteur ; PDF du partage ; exports Excel et CSV ;
  - les 5 onglets des Paramètres ; vérification des mises à jour (message clair en dehors de l'application installée) ;
  - tour des 11 sections sans erreur console ; déconnexion.
  - Avant correction, le PDF de FAC-063 avait le logo sur la moitié de la page et un bas de facture rogné.
- Desktop : `electron-print-html-2026-12-27.test.ts` (4 tests) et `npx tsc --noEmit` (0 erreur).
- `npm run quality:decisions`.
