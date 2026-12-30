# ADR-0110: Modèles et couleur de la feuille A4

## Status

Accepted

## Scope

- Area: Desktop (feuille A4, paramètres, installation, synchronisation), `packages/ui` (thème), Supabase (`tenant_settings`).
- Library or platform: Next.js 16.4.3, React 19.3.0, Tailwind CSS 4.3.3, better-sqlite3, Electron 42.11.2 (impression et PDF), Supabase (PostgREST).
- Installed version: celles du dépôt au 30/12/2026
- Related files:
  - **Catalogue et couleurs** : `lib/utils/document-model.ts`
  - **Textes de la feuille** : `lib/utils/sheet-content.ts`, au-dessus de `lib/utils/printable-document.ts` (ADR-0106)
  - **Dessin** : `components/document-a4.tsx` et `components/features/document-a4/models/`
  - **Choix** : `components/features/settings/DocumentModelPicker.tsx`, `DocumentModelTab.tsx`, `SampleDocument.tsx`, `app/setup/components/StepModel.tsx`
  - **Données** : `lib/db/migrations/0016_document_model.ts`, `lib/sync/CloudSyncService.ts`, `supabase/migrations/20261230120000_document_model.sql`

## Documentation Source

- Context7 source:
  - `/websites/postgrest_en` : une colonne inconnue dans un envoi donne l'erreur `PGRST204`, dans une lecture l'erreur `42703` ; `notify pgrst, 'reload schema'` relit le schéma.
  - `/tailwindlabs/tailwindcss.com` (v4) : `@theme` crée des variables lues à l'affichage, `@theme inline` écrit la valeur dans la classe.
- Official fallback source: `node_modules/next/dist/docs/`, pour la limite entre code serveur et modules « use client ».
- Date checked: 2026-12-30

## Context

Toutes les entreprises imprimaient la même feuille, bleue, avec le même tableau. Seuls le logo et les textes changeaient : deux sociétés voisines envoyaient des factures jumelles.

Contraintes :

- une entreprise qui ne choisit rien garde sa feuille actuelle, au pixel près ;
- un modèle ne doit jamais pouvoir changer un montant ni oublier une mention ;
- le choix vaut pour toute l'entreprise, donc pour tous ses postes ;
- l'application travaille sans Internet, et la fenêtre qui fabrique le PDF ne charge pas la police de l'application ;
- un poste peut être mis à jour avant le Cloud, ou l'inverse.

## Decision

### Six modèles, un seul contenu

| Modèle | Dessin | Police | Couleur propre |
|---|---|---|---|
| Classique | La feuille d'origine, sans changement | Inter ou Segoe UI | `#003399` |
| Bandeau | Bandeau et total à fond perdu | Bahnschrift | `#0f5c4d` |
| Colonne | Coordonnées dans une colonne teintée, sur chaque page | Segoe UI | `#1f4e9e` |
| Épuré | Aucun aplat, économe en encre | Segoe UI | `#1c2433` |
| Registre | Tableau ligné, dans un cadre | Cambria | `#2b3a55` |
| Élégant | Centré, en lettres classiques | Palatino Linotype | `#7c1f3f` |

- Un seul choix par entreprise, pour les factures, les devis et les avoirs. Il s'applique aussi aux documents déjà émis quand on les ouvre ou les réimprime, comme le logo et l'adresse. Leur contenu ne change pas.
- `buildSheetContent` prépare tous les textes et tous les montants. Un modèle les place, il ne calcule rien.
- Un modèle inconnu, reçu d'un poste plus récent, est dessiné en « Classique ».
- Polices de Windows uniquement, présentes sur chaque poste.

### Couleur

- Neuf couleurs proposées, ou n'importe quelle couleur `#rrggbb`. « Couleur du modèle » laisse à chaque modèle la sienne.
- `sheetPalette` en tire l'aplat, le texte posé dessus, les titres, la teinte et le filet. Le contraste est calculé : au moins 4,5:1 partout. Une couleur claire est gardée pour l'aplat et assombrie pour les titres ; l'écran le dit.
- `--color-brand-*` passe de `@theme inline` à `@theme` : les classes lisent maintenant la variable, ce qui permet à « Classique » de suivre la couleur choisie. Sa feuille par défaut ne change pas.

### Où l'on choisit

- Paramètres, rubrique « Modèle de document », et onglet « Modèle » de l'installation. Chaque vignette est la vraie feuille, avec le logo et les coordonnées de l'entreprise.
- L'aperçu des paramètres montre au choix une facture, un devis ou un avoir.
- Réservé à l'administrateur, comme les autres réglages de l'entreprise.

### Données et synchronisation

- Deux colonnes de texte : `documentModel` et `documentColor` (`document_model` et `document_color` dans le Cloud).
- **Vide veut dire « jamais choisi »**, pas « Classique ». Une valeur vide n'est jamais envoyée et n'efface jamais celle d'un autre poste. Le retour à la couleur du modèle s'écrit `auto`.
- Un Cloud sans ces colonnes répond `PGRST204`. Le poste renvoie alors les paramètres sans les deux champs : le reste continue de se synchroniser. Le choix part de lui-même au premier passage qui suit la migration du Cloud.
- La validation contrôle la forme de la valeur, pas la liste des modèles : un modèle plus récent ne doit pas empêcher d'enregistrer un numéro de téléphone.

### Impression

- Le débord d'un aplat est une ombre, à l'écran comme à l'impression : l'arrondi au pixel laissait un filet clair au bord. Un élément plus large que la page ferait réduire toute la feuille par Chromium. À l'écran, le cadre qui coupe ce débord n'a pas de fond blanc.
- La teinte de « Colonne » est en position fixe : elle se répète sur chaque page.
- Un montant ne se coupe jamais. Faute de place, il passe entier à la ligne ou agrandit sa colonne.
- Passage d'une page à l'autre, à respecter dans tout nouveau modèle :
  - pas de cadre autour du tableau et des totaux : Chromium le mesure avant la coupure, il finit trop court et le pied de page passe par-dessus. Dans « Registre », chaque bloc porte ses bords, une dernière ligne vide étire le tableau jusqu'aux totaux, et le pied du tableau, répété comme l'en-tête, ferme le cadre au bas de chaque page ;
  - pas de `box-decoration-break: clone` pour y arriver : Chromium ne compte pas les bords ainsi répétés, et le bloc suivant remonte sur le tableau ;
  - les traits du tableau sont ceux des cellules, sans fusion : fusionné, le trait clair d'une ligne recouvre celui de l'en-tête répété ;
  - la mention légale ne part jamais seule sur une dernière page, elle y emmène les totaux.

## Alternatives Considered

- Un modèle par type de document, ou choisi à chaque facture : un client recevrait des documents dépareillés d'une même entreprise.
- Figer le modèle sur chaque facture émise : le logo et l'adresse ne le sont pas non plus, et il faudrait alors tout figer. À reprendre si les documents émis doivent être archivés tels quels.
- Un éditeur libre de mise en page : trop facile d'y perdre une mention obligatoire.
- Refuser les couleurs trop claires : beaucoup de chartes ont un jaune ou un vert clair.

## Risks

- Risk: une police absente d'un poste Windows modifié.
- Mitigation: chaque modèle a une police de remplacement ; les lignes ne dépendent pas de la largeur exacte du texte.
- Risk: un poste resté en version 1.1.0 dessine toujours « Classique ».
- Mitigation: le contenu est le même ; il suit après sa mise à jour.
- Risk: le générateur PDF de secours (`lib/utils/document-pdf.tsx`) ne connaît que la feuille d'origine.
- Mitigation: il ne sert qu'au navigateur, en développement. L'application installée imprime toujours la vraie feuille.
- Risk: les noms très longs. « Bandeau » et « Élégant » passent alors sur une deuxième page quand « Classique » tient sur une.
- Mitigation: rien n'est coupé, et l'en-tête du tableau se répète.

## Verification

- Command: `npm run typecheck`, `npx vitest run` et construction de production ; `npm run quality:decisions`.
- Test: le 30/12, 139 fichiers et 1 300 tests réussis sur le poste, 18 fichiers et 186 tests dans le Hub. Trois tests ajoutés ensuite sur le bord des aplats. Nouveaux fichiers : `modeles-document-2026-12-30` (dessin et couleurs), `modeles-document-donnees-2026-12-30` (enregistrement) et `integrity/sync-modele-document` (synchronisation, y compris avec un Cloud sans les colonnes).
- Manual check:
  - Feuille par défaut : sept documents imprimés avec le bouton « Imprimer » (quatre factures, deux devis, un avoir) et comparés à la 1.1.0. Aucune différence, ni au pixel ni dans le texte.
  - Passage d'une page à l'autre : 265 factures des cinq nouveaux modèles, de 1 à 45 lignes, avec et sans règlement, contrôlées par un script. Aucun chevauchement, aucune ligne perdue, aucun en-tête ni pied de page seul. Même contrôle sur des noms très longs, un devis, un avoir, un brouillon et une facture annulée.
  - Electron réel, avec la fenêtre et les options de `main/ipc.js` : une facture de 46 lignes dans les six modèles, une facture et un avoir d'une page dans les cinq nouveaux. Bon nombre de pages, bonnes polices, texte sélectionnable.
  - Application réelle : `main.js` en mode production dans Electron, avec son propre serveur et une base fictive. Connexion, choix de « Bandeau », enregistrement, aperçu d'une facture et PDF créé par « Télécharger PDF ».
  - Écrans : paramètres, installation, listes, visionneuse, éditeur et envoi, en clair et en sombre, de 1024 × 680 à 1920 × 1080, avec un administrateur et un opérateur.
- Non vérifié : la synchronisation avec un vrai Supabase (les tests utilisent un faux serveur qui répond `PGRST204`) et l'impression sur papier. La plupart des imprimantes laissent un bord blanc de quelques millimètres : les fonds perdus de « Bandeau » et de « Colonne » ne sont complets que dans le PDF.
- Limite connue : « Classique » garde son comportement de la 1.1.0. Avec 9, 10 ou 40 lignes, sa mention légale peut se retrouver seule sur une dernière page.
