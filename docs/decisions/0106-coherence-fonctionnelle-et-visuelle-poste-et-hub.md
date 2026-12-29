# ADR-0106: Cohérence du 28/12 — une seule règle par notion, un seul mot, un seul composant, sur le poste et dans le Hub

## Status

Accepted

## Scope

- Area: Desktop (Next.js et Electron), Web Hub, `packages/ui`, Supabase.
- Library or platform:
  - Next.js 16.4.3 (App Router, Cache Components, server actions, `error.js`, `unstable_cache`)
  - React 19, Radix UI via `@workspace/ui`, cmdk, sonner, react-day-picker 9.13.2, Tailwind CSS v4
  - supabase-js / PostgREST, Supabase Auth (TOTP), PostgreSQL
  - better-sqlite3
- Installed version: Next.js 16.4.3 (Hub et desktop), Electron 42.11.2
- Related files:
  - **Règles communes du poste** (`apps/desktop/lib`) :
    - factures, clients, avoirs : `utils/invoice-payment.ts`, règles de situation d'un client, nature et état d'un avoir ;
    - périodes, recherche et tri, horodatages à l'heure de Libreville ;
    - stock, livre des comptes, identifiants de l'entreprise, numéros et taux des documents
  - **Composants communs** (`packages/ui/src/components`) : calendrier, champ de date, pagination, confirmation, état vide, indicateur chiffré, graphique, en-tête de page ; thème `packages/ui/src/styles`
  - **Garde de saisie** : garde de navigation commune à l'application, utilisée par les éditeurs, les paramètres et les fenêtres
  - **Lien poste – Cloud** : `apps/desktop/lib/sync/CloudSyncService.ts`, `apps/desktop/lib/api/license.ts`, `apps/desktop/lib/api/hub-cache.ts`, `apps/desktop/components/layout/announcement-banner.tsx`
  - **Règles communes du Hub** (`apps/web-hub/src/lib`) : `format.ts`, `labels.ts`, `constants.ts`, `navigation.ts`, `search.ts`, `db-error.ts`, `auth/auth-errors.ts`, `kpi/alerts.ts`, `kpi/rules.ts`, `kpi/fetch-all.ts`, `kpi/documents.ts`
  - **Écrans du Hub** : `apps/web-hub/src/components/admin/*`, `src/components/auth/*`, `src/app/login/*`, `src/app/mfa/*`, `src/app/error.tsx`, `src/app/not-found.tsx`
  - **Accès à Supabase depuis le Hub** : `apps/web-hub/src/utils/supabase/*` (délai maximal dans `fetch.ts`)
  - **Base** : `supabase/migrations/20261228140000_document_draft_status.sql` (nouveau) ; recherche du support dans `20261228130000_break_glass_grants.sql`
  - **Tests** :
    - desktop : `regles-documents`, `periodes-et-dates`, `regles-communes`, `actions-serveur`, `composants-communs`, `coherence-documents` et `canal-hub-et-essai` (tous datés 2026-12-28)
    - Hub : `apps/web-hub/tests/regles-hub-2026-12-28.test.ts`, `tests/helpers/fake-supabase.ts` (faux client qui applique vraiment filtres, tri et pagination)

## Documentation Source

- Context7 sources :
  - `/gpbl/react-day-picker` (9.13.2) : langue `fr`, libellés des boutons, jours désactivés, choix du mois et de l'année.
  - `/supabase/supabase-js` : `order` puis `range` pour lire par pages, `count: "exact"`, filtre sur une relation imbriquée.
  - `/websites/radix-ui_primitives`, `/shadcn-ui/ui`, `/websites/sonner_emilkowal_ski` : mêmes sources que l'ADR-0105.
- Official fallback sources :
  - `node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md` : avec Cache Components, l'écran quitté reste dans la page, caché.
  - `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md` : `retry` relit les données, `reset` ne fait que réafficher.
  - `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/unstable_rethrow.md`.
  - `node_modules/next/dist/server/request/connection.js` : pendant le préchargement d'un lien, `connection()` suspend le rendu ; dans une visite ou une action serveur, elle rend la main aussitôt.
  - `node_modules/@supabase/postgrest-js/dist/index.mjs` : une lecture interrompue par un délai (`TimeoutError`) n'est pas relancée.
  - `node_modules/@supabase/auth-js/dist/module/lib/error-codes.d.ts` : codes d'erreur de la version installée.
- Date checked: 2026-12-28

## Context

Demande du 28/12 : analyser chaque fonctionnalité, écran, formulaire, bouton et composant, avec tous les scénarios possibles, et corriger les bugs subtils et les incohérences, pour que tout soit logique dans l'ensemble de l'application.

La revue a montré une cause commune à la plupart des défauts : la même notion était recalculée à plusieurs endroits, avec des règles différentes. Quelques exemples constatés :

- **Argent** : « reste dû », « en retard » et « à rembourser » ne donnaient pas le même résultat dans la liste, la fiche, le tableau de bord, l'assistant et le Hub. Sur la copie de la base réelle, 4 avoirs étaient annoncés « à rembourser » alors qu'aucun trop-perçu n'existait.
- **Dates** : un jour calculé en UTC changeait de date entre minuit et 1 h du matin au Gabon.
- **Essai** : la fin d'essai n'était pas transmise au poste ; un essai ne finissait donc jamais.
- **Hub** : PostgREST rend au plus 1 000 lignes sans erreur, et les totaux étaient faux au-delà. Les brouillons et les factures annulées étaient comptés dans le chiffre d'affaires.
- **Brouillons** : le poste enregistre des brouillons, mais les contraintes du Cloud les refusaient ; ils restaient en échec de synchronisation.
- **Mots** : une même page s'appelait « Tenants & Clients », « Tenants & Entreprises » ou « Entreprises Clientes » selon l'endroit.
- **Échecs invisibles** : une modification refusée par une règle d'accès ne renvoie pas d'erreur ; le Hub annonçait un succès.

## Decision

- **Une règle par notion.** Chaque calcul partagé vit dans un seul module, utilisé par la liste, la fiche, les filtres, les compteurs, l'export et les documents imprimés. Les règles du Hub (`kpi/rules.ts`) reprennent celles du poste.
- **Documents** :
  - Reste dû = total − règlements − avoirs actifs. Une facture est en retard à partir du lendemain de son échéance.
  - Seul un trop-perçu réel est à rembourser ; un crédit gardé à la demande du client ne l'est pas.
  - Les brouillons, les factures annulées et les documents supprimés sont exclus de tous les totaux.
  - Le numéro provisoire affiché vient du serveur, qui attribue le numéro définitif à l'émission.
- **Dates** :
  - Tout jour est un jour de Libreville, sur le poste comme sur le serveur du Hub.
  - Une date de règlement, d'écriture ou de facture ne peut pas être dans le futur.
- **Actions sensibles** : une confirmation commune, qui reste ouverte pendant l'opération, bloque le double clic et affiche l'échec. La conversion d'un devis, le remboursement d'un avoir et la déconnexion avec une saisie en cours passent par elle.
- **Saisie non enregistrée** : une seule garde pour le menu, Ctrl+K, les notifications et l'assistant.
- **Mots de passe et codes** : ils sont effacés quand l'écran est quitté, car Next.js le garde caché dans la page.
- **Licence et essai** :
  - Le poste reçoit la fin d'essai et l'applique comme une échéance : 7 jours de grâce, puis lecture seule.
  - Créer une entreprise avec la formule d'essai la met à l'essai, avec une date de fin.
  - Lever une suspension rend l'état d'avant. Une formule payante transforme un essai en cliente, sans perdre l'échéance.
  - Une annonce ou une alerte retirée dans le Hub disparaît du poste.
  - Complément du 29/12 : en consultation seule, aucun document n'est émis, quel que soit le chemin. Le même refus (`licenseCreationRefusal`) couvre la création, la reprise d'un brouillon de facture ou de devis, la conversion d'un devis, l'avoir et l'annulation d'une facture, qui émet un avoir. Consulter, exporter et supprimer un brouillon restent permis.
- **Fenêtres superposées** (complément du 29/12) : l'aperçu A4 est posé sur `<body>`, au même niveau que les fenêtres du design system ; la dernière ouverte passe devant.
- **Hub, messages** (complément du 29/12) : ouvrir un tiroir ferme les confirmations affichées, qui recouvraient ses boutons. Une erreur reste, au-dessus du pied du tiroir, et la fermer ne ferme pas le tiroir.
- **Hub, chiffres** :
  - Toutes les lectures de tables passent par `fetchAll`, qui lit toutes les pages. Une erreur de lecture affiche l'écran d'erreur, jamais un « 0 ».
  - Une formule annuelle compte pour un douzième dans le revenu mensuel ; un essai et une licence expirée comptent pour zéro.
- **Hub, écritures** : chaque modification demande la ligne modifiée et vérifie qu'elle existe. Les erreurs de la base et de Supabase Auth sont traduites d'après leur code ; le texte d'origine va dans le journal du serveur.
- **Hub, alertes** :
  - Les règles sont évaluées avant toute lecture qui compte les alertes. Le centre de contrôle affichait « Rien à traiter » tant que la page des alertes n'avait pas été ouverte.
  - Le titre et le message viennent de la mesure, recalculée à la lecture pour une alerte en cours. Les jours avant échéance sont arrondis comme sur les écrans.
- **Hub, recherche** : une seule fonction, sans accents ni majuscules, quel que soit l'ordre des mots. La consultation support applique la même règle dans la base.
- **Hub, service injoignable** : tout appel à Supabase est abandonné au bout de 15 secondes et l'écran d'erreur s'affiche. Sans délai, la page restait blanche sans fin. Si ce sont les droits du compte qui sont illisibles, l'accès reste fermé (403) mais l'écran dit « Vérification impossible » au lieu de « Accès refusé ».
- **Hub, vocabulaire** : « entreprise », « formule », « poste », « Journal d'audit », « Score de santé », « FCFA ». `navigation.ts` donne le nom de chaque rubrique au menu, au fil d'Ariane, à la recherche et au titre.
- **Hub, connexion** :
  - Le paramètre d'adresse `message` est supprimé : il affichait un texte libre dans la page de connexion.
  - « Annuler » pendant l'activation du double facteur ferme la session ; sinon la connexion renvoyait aussitôt au double facteur.
  - Une panne du service ne compte pas comme un code incorrect.
- **Base** (migration 20261228140000) : les listes de statuts du Cloud deviennent celles du poste ; l'agrégation quotidienne ignore les brouillons et les factures annulées ; la fin d'essai ne sert d'échéance qu'à une entreprise à l'essai ; un verrou empêche deux évaluations simultanées de créer la même alerte en double.

## Alternatives Considered

- Corriger chaque écran à sa place : rejeté. Les écarts reviendraient à la modification suivante.
- Convertir les brouillons en un statut accepté avant l'envoi au Cloud : rejeté. Un brouillon serait devenu une facture émise dans le Hub et sur les autres postes.
- Interdire l'envoi des brouillons : rejeté. Un brouillon commencé sur un poste doit pouvoir être repris sur un autre.
- Calculer les totaux du Hub par une fonction SQL : reporté. C'est la bonne solution à grande échelle, mais elle dupliquerait les règles tant qu'elles bougent.

## Risks

- **Migration non appliquée** : tant que la migration 20261228140000 n'est pas appliquée en production, les brouillons restent refusés par le Cloud.
  - Mitigation : l'appliquer après 20261228120000 et 20261228130000 ; elle peut être rejouée sans risque et ne modifie aucune ligne.
- **Chiffres du Hub différents d'hier** : brouillons et annulées exclus, avoirs déduits, formules annuelles ramenées au mois, toutes les lignes lues.
  - Mitigation : écart attendu, annoncé dans le compte rendu ; les règles sont testées.
- **Fin réelle des essais** : une entreprise dont l'essai est dépassé passera en période de grâce, puis en lecture seule, à sa prochaine synchronisation.
  - Mitigation : la page « Formules et licences » liste les échéances ; prolonger avant de mettre à jour les postes.
- **Chèques postdatés** : un règlement ne peut plus être daté dans le futur.
  - Mitigation : enregistrer le règlement le jour de l'encaissement, et noter le chèque dans la référence ou les notes.
- **Volume** : le Hub lit toutes les factures, par pages de 1 000.
  - Mitigation : résultats gardés 30 secondes ; à remplacer par des agrégats SQL quand le volume grandira.

- **Délai de 15 secondes** : une lecture plus longue échouerait alors qu'elle aurait abouti.
  - Mitigation : les pages mesurées répondent en 2 à 3 secondes avec 1 250 factures ; la valeur est une constante unique.

## Verification

- Commands : voir le tableau de résultats de `docs/audits/fiabilite-2026-12-28/03-revue-coherence.md`.
- Expected result : 0 erreur de typage, toutes les suites réussies, écrans du poste et du Hub parcourus sur des données d'essai locales. La migration reste à appliquer en production par l'utilisateur.
