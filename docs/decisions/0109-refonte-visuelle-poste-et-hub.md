# ADR-0109: Refonte visuelle du poste et du Hub

## Status

Accepted

## Scope

- Area: Desktop (Next.js et Electron), Web Hub, `packages/ui`.
- Library or platform:
  - Next.js 16.4.3 (App Router, Cache Components, `next/font/local`)
  - React 19, Tailwind CSS 4.3.3, Radix UI via `@workspace/ui`, cmdk, sonner 1.7.4, lucide-react 0.564.0, next-themes
  - Electron 42.11.2 (barre de titre dessinée par-dessus la page)
- Installed version: Next.js 16.4.3 (Hub et desktop), Electron 42.11.2, Tailwind CSS 4.3.3
- Related files:
  - **Thème et images** (`packages/ui/src`) : `styles/theme.css`, `fonts/` (Figtree, licence SIL OFL 1.1 jointe), `assets/illustrations/` (11 objets et 3 photos)
  - **Composants communs** (`packages/ui/src/components`) : `photo-hero`, `kpi-slab`, `filter-cards`, `list-row`, `data-table`, `icon-tile`, `status-badge`, `popover-parts`, `search-bar`, `page-header`, `illustration`, `brand-logo`, `auth-scene`, `theme-switch`, `focus-origin`, `section-card`, `field-row`, `password-input`, `segmented`, `counted-tabs`, `timeline`, `details`, `meter`, `quick-choices`, `notice-bar`, `empty-state`, `show-more`
  - **Règles communes** (`packages/ui/src/lib`) : `french` (nombres en lettres, élisions, listes), `amount-axis`, `curve`, `use-narrow-window`, `use-show-more`
  - **Poste** (`apps/desktop`) : `components/layout/`, `components/dashboard/`, `components/pages/`, `components/editor/`, `components/features/common/`, `app/login/`, `app/setup/`
  - **Règles d'affichage du poste** (`apps/desktop/lib/utils`) : `dashboard-view`, `dashboard-period`, `french`, `date-time`, `document-status`, `list-headlines`, `client-file`, `ledger`, `audit-view`, `role-rights`, `protection`, `sample-document`
  - **Hub** (`apps/web-hub/src`) : `components/admin/`, `components/auth/`, `app/`, et les règles d'affichage de `lib` (`navigation`, `overview`, `attention`, `tenant-file`, `alert-look`, `audit-look`, `sync-runs`, `labels`, `format`, `use-fresh-data`, `use-field-errors`)
  - **Fenêtre Electron** : `main/window.js`, `main/ipc.js`, `preload.js`, `public/splash.html`
  - **Icône** : `build/icon.svg`, `build/icon-petite.svg`, `scripts/generate-icons.js` (remplace la source décrite dans l'ADR-0023 ; écrit aussi `icon.png`, `apple-icon.png` et `favicon.ico` du Hub)

## Documentation Source

- Context7 sources :
  - `/electron/electron` (v42) : `titleBarStyle: 'hidden'` avec `titleBarOverlay`, `win.setTitleBarOverlay()`, couleurs transparentes, `app-region: drag`, variables CSS `titlebar-area-*`.
  - `/tailwindlabs/tailwindcss.com` (v4) : `@theme`, `@theme inline`, `--text-color-*`, requêtes de conteneur.
- Official fallback source, dans `node_modules/next/dist/docs/01-app/03-api-reference` :
  - `02-components/font.md` (police locale, sans appel réseau), `02-components/form.md`, `02-components/link.md` ;
  - `03-file-conventions/01-metadata/app-icons.md` (icônes du Hub servies par convention de fichier).
- Vérifié dans le CSS produit par Tailwind 4.3.3 : `outline-none` et `outline-hidden` mettent aussi `--tw-outline-style` à `none`.
- Date checked: 2026-12-30

## Context

Le poste et le Hub fonctionnaient, mais leur apparence restait celle d'un gabarit : cartes grises identiques, étiquettes en capitales, montants en police de machine à écrire, tableaux sans hiérarchie. Une première direction, puis une deuxième, ont été refusées. La troisième, présentée en 14 écrans, a été acceptée le 29/12.

Contraintes :

- le poste travaille sans Internet : police, photos et objets sont dans l'application ;
- les documents imprimés (facture, devis, avoir) ne changent pas : ils sont déjà chez les clients ;
- aucune fonction ne disparaît, et aucun bouton ne promet ce que l'application ne fait pas ;
- la version d'avant la refonte reste téléchargeable (étiquette Git `v1.1.0`).

## Decision

### Langage visuel

- **Structure** : menu bleu nuit avec Libreville en pied, bandeau photo selon l'heure (matin, jour, soir) sur l'accueil, une seule dalle blanche pour les chiffres, un objet en trois dimensions par section.
- **Une couleur, un sens**, la même partout : royal = action et sommes à recevoir ; turquoise = payé, reçu ; ambre = à surveiller, dépense ; corail = retard, blocage ; violet = devis, assistant, comptage. Le jaune est réservé à « Nouvelle facture ».
- **Texte** : Figtree, chiffres de largeur égale. Pas de capitales espacées, pas de police de machine à écrire pour les montants, pas de points médians ni de tirets comme séparateurs.
- **Contraste** : 4,5:1 au moins pour le texte, en clair et en sombre. Le contour des champs est sous 3:1 ; un champ se reconnaît aussi à son libellé et à son fond.
- **Mouvement** : court, en réponse à un geste, et retiré quand le système demande moins d'animations.
- **Derrière une feuille A4** : un gris doux, sombre la nuit (`--fond-feuille`), le même en plein écran, à côté des listes, dans les éditeurs, l'envoi et les paramètres. Il remplace le bleu vif du départ, retiré le 30/12 à la demande de l'utilisateur. Les aperçus sans feuille (client, article, compte) gardent la scène bleue.

### Tailles

Le 30/12, l'application a été jugée trop zoomée. Mesure : les planches acceptées étaient dessinées pour 1440 × 900, alors qu'un écran 1920 × 1080 réglé à 125 % dans Windows n'en offre que 1280 × 816 à la fenêtre du poste. Le texte faisait en moyenne 15 px (13 avant la refonte), les boutons 44 px (36 avant), avec 10 à 13 tailles de texte par écran, et la liste des factures montrait 5 lignes au lieu de 8.

- **Un pas** : `--spacing` vaut 3,6 px au lieu de 4. Marges, hauteurs et icônes s'écrivent en pas (`w-90`, `--spacing(30)`), jamais en pixels, sauf les traits de 3 px et moins.
- **Une échelle de textes** : 11, 12, 13, 14, 16, 18, 20, 24, 30 et 36 px. 11 pour un compteur, 12 pour une précision, 13 pour le texte, 14 pour ce qui se lit d'abord. Les rares titres qui suivent la largeur de leur carte restent entre deux bornes. Un texte sans taille précisée fait 13 px : trente textes du tableau de bord prenaient les 16 px du navigateur.
- **Une hauteur de commande** (`--commande`, 36 px) pour les boutons, champs, listes, onglets, choix groupés et en-têtes de tableau. 32 px dans une carte serrée, 40 px pour le bouton final d'une fenêtre.
- **Lignes de liste** : 48 px, toutes égales, même quand une précision (« Reste… », « Valable encore… ») passe sous l'état.
- **Seuils d'affichage** réduits dans la même proportion : le contenu étant plus petit, chaque disposition tient dans une fenêtre 10 % plus étroite.
- **Téléphone** (moins de 480 px, Hub) : pas de 4 px, commandes de 44 px et textes un cran au-dessus, car on touche du doigt.
- **Feuille A4** : elle garde son pas de 4 px et ses propres textes. Les documents imprimés et les PDF ne changent pas.
- **Fenêtre du poste** : elle s'ouvre à la taille des planches, 1440 × 900, sans dépasser la place libre de l'écran (`main/window-size.js`). Elle s'ouvrait à 1280 × 820, plus haute que cette place sur un écran 1920 × 1080 à 125 %.

### Bulles et fenêtres

- Une bulle s'ouvre au clic, porte une seule idée, se ferme avec Échap ou un clic dehors, et rend le curseur au bouton d'origine.
- Une bulle ne sert jamais à émettre, encaisser, annuler, supprimer, suspendre ou prolonger une licence : ces actions gardent une fenêtre qui reste ouverte jusqu'à la réponse.
- Toute fenêtre rend le curseur à ce qui l'a ouverte (`useFocusOrigin`). Radix ne le fait que pour ses propres déclencheurs ; le clavier repartait du haut de la page.
- Rien ne bouge pendant une saisie : une aide cède sa place à l'erreur, sur la même ligne. Une erreur affichée sous son champ n'est pas répétée dans une notification. La fenêtre de recherche est ancrée en haut, car centrée, elle sautait à chaque lettre.
- Les bulles du navigateur (« Please fill out this field ») ne s'affichent plus : chaque formulaire écrit ses erreurs en français, sous le champ.

### Listes et fiches

- Une liste montre d'abord ses filtres principaux avec leur nombre, puis autant de lignes que la fenêtre en tient. Une ligne a un seul arrêt au clavier ; les flèches passent de l'une à l'autre.
- Au-delà de 850 px, un aperçu montre l'élément choisi avec ses actions. En dessous, la ligne ouvre la fiche.
- La fiche d'un client est une page, avec ses documents, ses délais de paiement et son histoire.

### Éditeurs

- La feuille A4 se remplit pendant la saisie, avec le vrai composant d'impression.
- Émettre passe par une dernière lecture : client, total, dates, numéro prévu et sorties de stock. Une facture émise ne se modifie plus.
- L'échéance suit la date de la facture avec le délai choisi. Une remise en pourcentage est calculée en FCFA et reste modifiable.
- Choisir un article déjà présent augmente sa quantité. Une ligne déjà remplie n'est jamais remplacée sans le dire.

### Hub

- **Centre de contrôle** : une phrase dit combien d'entreprises attendent quelque chose, puis « À traiter aujourd'hui » les liste, une ligne par entreprise, avec son point le plus urgent.
  - Ordre : bloquée, période de grâce, erreurs, licence puis essai qui se terminent sous 7 jours, silence, échéance plus lointaine déjà signalée, quota atteint.
  - Une entreprise suspendue n'y est pas : elle l'est par décision. Une entreprise bloquée depuis plus de 30 jours en sort, sauf si une alerte est encore ouverte.
  - Prendre une alerte en charge retire l'entreprise de la liste.
- **Listes** : cartes de filtre avec leur nombre, recherche, tri. La ligne entière ouvre la fiche et les flèches passent d'une ligne à l'autre. Le bouton « Fiche » et le fil d'Ariane disparaissent, remplacés par la ligne et un lien de retour.
- **Fiche d'une entreprise** : chiffres sur la photo, onglets Contrat, Utilisateurs, Postes et Journal, et une carte « Ce qu'elle facture » à la place de l'onglet Finance.
- **Fraîcheur** : la page est relue toutes les cinq minutes quand l'onglet est visible, qu'aucune fenêtre n'est ouverte et que le Hub répond. Sans cette dernière vérification, une coupure remplaçait la page par l'écran d'erreur du navigateur.
- **Téléphone** : quatre rubriques en bas de l'écran, les autres sous « Plus ». L'état passe sous le nom quand la colonne manque.
- **Accès support** : un bandeau reste visible sur toutes les pages tant qu'un accès est ouvert. Le document choisi s'ouvre à côté de la liste.
- Prolonger, suspendre, libérer un poste et ouvrir un accès support gardent une fenêtre avec motif. Les règles de l'ADR-0105 ne changent pas.

### Clavier

- Tout ce qui se clique montre un contour de 3 px au clavier : bleu sur les pages, jaune sur la photo et le menu.
- `outline-none` ne s'écrit jamais à côté de `focus-visible:outline-*` : avec Tailwind 4 il annule aussi le style de ce contour, et 64 éléments en étaient privés. `contour-clavier.test.ts` lit les sources des deux applications.

### Règles réunies

- Compte d'un règlement (banque, Mobile Money, caisse, autres) : une seule fonction, `ledgerAccountOf`, pour le tableau de bord et le livre des comptes. Elle existait en double avec des listes de mots différentes.
- États des documents, délais en toutes lettres et phrases de tête : `document-status`, `date-time`, `french`, `list-headlines`.
- Droits affichés : lus dans `lib/permissions.ts`. Si une règle change, la bulle et le formulaire changent avec elle.
- Jours restants d'une licence : comptés au calendrier de Libreville, de la même façon sur le poste et dans le Hub, qui pouvaient afficher un jour d'écart. L'accès, lui, dépend toujours de l'heure exacte et des 7 jours de grâce.
- Français commun aux deux applications : élision (« d'Électricité »), « 1er janvier », pluriels accordés sans « (s) », espaces insécables avant « ? », « : » et dans les guillemets.
- Une constante lue par du code serveur ne vient jamais d'un module « use client » : elle n'y est qu'une référence, sans erreur ni aux types ni à la construction. La cloche annonçait 9 alertes et n'en montrait aucune. `frontiere-serveur-client.test.ts` lit les imports du Hub.

### Vocabulaire

- « Déduit de la facture » remplace « Imputé sur facture ». « Soldée » est gardé.
- Client : Inactif, En retard, À recevoir, À jour, Aucune facture. Compte utilisateur : Actif, Désactivé.
- Paramètres : Entreprise, Factures et numéros, Banque et règlement, Protection des données, Mises à jour.
- Hub : « État » remplace « Statut » ; « Échues » réunit la période de grâce et les licences expirées ; « Dernier jour » ou « Aujourd'hui » remplacent « 0 jour » ; « Non renseigné » remplace un tiret. Les en-têtes des exports CSV ne changent pas.
- Score d'adoption : Activité des postes, Factures émises, Synchronisations, Factures réglées.

### Fonctions ajoutées avec la refonte

- Délai moyen de paiement d'un client, factures par service, derniers mouvements de stock, inventaire et ajustement du stock, soldes par compte sur douze mois, documents créés par compte.
- Facture d'exemple vivante dans l'installation et les paramètres, avec les vrais calculs. Elle n'est jamais enregistrée.
- **Sauvegarde vérifiée avant chaque mise à jour** (`createBackupBeforeUpdateAction`), y compris quand un opérateur l'installe. Elle est limitée dans le temps et n'empêche pas l'installation : la sauvegarde du jour et la copie faite avant un changement de structure restent là.
- **Comptes retenus à la connexion** : seulement ceux dont la personne a coché « Retenir mon identifiant » sur ce poste. L'écran ne lit rien dans la base avant la connexion et ne garde aucun mot de passe.
- **Liens externes** : la liste du processus principal accepte deux sites de plus, `commons.wikimedia.org` et `creativecommons.org`, pour les sources des photos citées dans « À propos ».

### Fonctions dessinées mais non créées

Relance rédigée par l'assistant, ton du message, commande fournisseur depuis le stock, date du dernier essai de restauration, mot de passe fort imposé, note interne et contact d'un client, clôture mensuelle. Aucun bouton ne les annonce.

### Défauts trouvés et corrigés en chemin

- Poste : une connexion refusée avec un identifiant inconnu manquait au journal et provoquait, au démarrage suivant, une copie de la base et la reprise des anciennes données ; cette copie oubliait les dernières écritures (journal WAL) ; un logo illisible était accepté ; le flou des éléments posés sur la photo faisait saccader l'ouverture.
- Hub : cloche vide, curseur perdu après un code refusé, écran « Accès refusé » illustré par un bouclier coché.
- Impression : « Imprimer », depuis l'aperçu d'une facture, d'un devis ou d'un avoir, sortait une **feuille blanche** (déjà en 1.1.0). La copie envoyée à l'imprimante gardait la classe `hidden` de son conteneur ; seule la feuille `.doc-a4` est envoyée maintenant. « Télécharger PDF » et les pièces jointes étaient justes.
- Aperçu en plein écran : 200 à 550 px de vide défilaient sous la feuille, qui pouvait sortir de l'écran après un zoom (déjà en 1.1.0). La place réservée suit maintenant la taille affichée.
- Feuille A4 : les nouvelles couleurs de l'écran avaient changé un orangé de l'avoir. La règle `.doc-a4` fixe toutes les teintes employées sur la feuille, et `feuille-couleurs-2026-12-30.test.ts` le contrôle.
- Clavier : le contour manquait sur la ligne choisie d'une liste, et le curseur se perdait quand une fenêtre en remplaçait une autre.

## Alternatives Considered

- Garder la barre de titre de Windows : le menu et la photo s'arrêtaient sous une bande blanche. Les boutons de la fenêtre restent ceux de Windows, dessinés par-dessus la page.
- Une police chargée depuis Internet : le poste doit s'ouvrir sans réseau.
- Réduire toute l'interface avec le zoom d'Electron ou `zoom` en CSS : aussi rapide, mais les textes tombaient entre deux pixels, les documents auraient changé avec le reste, et les 13 tailles seraient restées.
- Une bulle pour les confirmations : un clic dehors la ferme, ce qui convient mal à une action définitive.
- Changer aussi les documents imprimés : refusé, voir Contexte.

## Risks

- Risk: une photo illisible sous le texte selon l'heure du jour.
- Mitigation: un voile sombre fixe sous le texte ; contraste mesuré sur les trois photos.
- Risk: des fenêtres trop hautes sur un petit écran (900 × 600).
- Mitigation: tailles réduites sous 650 px de haut ; le contenu défile, les boutons restent visibles.
- Risk: les anciens scénarios Playwright (`tests/e2e`) ne correspondent plus aux écrans.
- Mitigation: ils ne correspondaient déjà plus avant la refonte et aucune action GitHub ne les lance. Les parcours sont couverts par les tests unitaires et de composants.
- Risk: sur une machine lente, le premier import d'un écran dépasse les 5 secondes par défaut de Vitest.
- Mitigation: limite portée à 20 secondes dans les deux applications. Un test bloqué échoue toujours.

## Verification

- Command: `npm run typecheck`, `npx vitest run` et construction de production des deux applications ; `npm run quality:decisions`.
- Test: le 30/12, 136 fichiers et 1 231 tests réussis sur le poste, 18 fichiers et 186 tests dans le Hub. Nouveaux fichiers : `refonte-*-2026-12-30`, `feuille-couleurs-2026-12-30`, `code-double-facteur-2026-12-30`, `contour-clavier` et `frontiere-serveur-client`. Ajoutés ensuite : `fond-feuille-2026-12-30`, pour le gris derrière les feuilles, et `densite-2026-12-30` dans les deux applications : il refuse toute taille écrite en pixels et contrôle l'échelle, la hauteur des commandes et ce que la feuille A4 garde pour elle. Après le réglage des tailles : 141 fichiers et 1 324 tests réussis sur le poste, 19 fichiers et 187 tests dans le Hub ; les six modèles imprimés dans sept cas (42 PDF) sont identiques au pixel près à ceux d'avant.
- Hors du lot habituel : `tests/integration/QuoteService.test.ts` et `quote-service.test.ts` échouent (6 tests, données sans organisation). Ces fichiers et le service testé n'ont pas changé depuis la 1.1.0.
- Manual check:
  - Écrans : chaque page des deux applications sur des données fictives, en clair et en sombre ; poste de 900 × 600 à 1920 × 1080, avec un administrateur et un opérateur ; Hub aussi sur téléphone (390 px).
  - Impression : sept documents (factures partielle, brouillon, annulée et soldée, deux devis, un avoir) comparés à la 1.1.0 au pixel près, sans aucune différence.
  - Fenêtre Electron réelle, à trois tailles : les boutons de Windows ne couvrent aucun bouton de l'application, et l'impression donne une facture complète.
  - Clavier : parcours à la touche Tab de toutes les pages du poste et des pages principales du Hub ; aucun élément sans contour.
  - Mise à jour : tous les états, de l'annonce à l'installation, avec un pont Electron simulé : aucune vraie version 1.2.0 n'a été publiée ni installée.
- Non vérifié à l'écran : l'activation du Cloud et l'envoi réel d'un e-mail ou d'un message WhatsApp.
