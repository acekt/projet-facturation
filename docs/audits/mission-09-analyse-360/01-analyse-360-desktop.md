# Mission 09 — Analyse à 360° de l'application desktop Facturier

**Date** : 2026-11-24. **Périmètre** : l'application desktop seule (Electron + Next.js + SQLite local). Le Hub web et le cloud sont hors périmètre, sauf quand le poste les contacte.

**Posture** : on juge la logique métier, on ne se contente pas de la décrire. Pour chaque module, l'analyse donne :
- les user stories attendues ;
- le fonctionnement réellement constaté dans le code ;
- un verdict de cohérence ;
- les éléments parasites.

## Méthode et niveaux de preuve

| Niveau | Signification |
|---|---|
| **CODE** | Constaté par lecture du code, avec le fichier et la ligne. |
| **DONNÉES** | Constaté sur une **copie en lecture seule** de la base installée (`%APPDATA%\Facturier`, copiée le 23/11). La base contient en partie des données de démonstration : les chiffres illustrent un mécanisme, ils ne mesurent pas l'activité. |
| **EXÉCUTÉ** | Vérifié par un test automatisé ou par l'application construite (mission 08). |

Aucune donnée réelle n'a été modifiée. Aucune correction n'a été faite pendant cette analyse.

Les anomalies M08-002 à M08-024, corrigées pendant la mission 08, ne sont pas reprises ici, sauf quand elles éclairent un constat nouveau.

---

## 1. Synthèse

L'application est **solide sur son cœur comptable**. Les points forts :
- **Pièces émises** : une facture émise ne se modifie pas, et l'annulation passe par un avoir (mission 08).
- **Paiements** : ils sont plafonnés au reste à payer, en tenant compte des avoirs.
- **Traçabilité** : écritures automatiques au livre des comptes, journal d'audit, isolation par organisation.

Les faiblesses tiennent moins aux calculs qu'à la **cohérence des règles** entre les écrans, entre les chemins de code et dans le temps. Le même acte métier suit des règles différentes selon le bouton utilisé, et l'écran propose des actions que le serveur refuse ensuite. Certains réglages donnent aussi une fausse assurance.

### Les dix constats prioritaires

| # | Constat | Gravité | Module | Preuve |
|---|---|---|---|---|
| C1 | Le **délai d'inactivité de session** (60 min par défaut, réglable) n'est appliqué nulle part. La session dure 7 jours | **P1 sécurité** | Accès | CODE |
| C2 | **Rembourser un avoir** sort de la caisse son montant total, sans vérifier que le client a payé. L'opérateur peut le faire seul | **P1 trésorerie** | Avoirs | CODE |
| C3 | **Conversion d'un devis** (bouton de la page Devis) : règles différentes de l'éditeur. Le client inactif n'est pas contrôlé, et un `catch` vide avale toute erreur de déduction de stock. *Rectifié le 2026-11-24 : un contrôle de stock préalable existait déjà ; ce n'était pas « tout stock insuffisant ignoré ». Voir §7.* | **P1 stock** | Devis → Factures | CODE |
| C4 | Une **facture brouillon consomme un numéro définitif**. Supprimer un brouillon laisse un trou dans la numérotation | **P1 fiscal** | Factures | CODE, DONNÉES |
| C5 | **Un paiement erroné ne peut pas être corrigé** : aucune interface de suppression, et une facture payée ne peut plus être annulée | **P1 fonctionnel** | Paiements | CODE |
| C6 | **Aucune restauration de sauvegarde** : les sauvegardes quotidiennes ne peuvent être réutilisées par aucun écran ni aucune action | **P1 continuité** | Persistance | CODE |
| C7 | **Expiration des devis selon trois règles différentes**. Un devis est déclaré expiré et inconvertible dès 01:00 le dernier jour de sa validité | P2 | Devis | CODE |
| C8 | **L'écran propose des actions que le serveur refuse** : annuler ou supprimer une facture, créer un article depuis l'éditeur (opérateur) | P2 | Factures, Catalogue | CODE |
| C9 | **Messages d'erreur du serveur remplacés par des messages génériques** (suppression, annulation, paiement) | P2 | Factures, Paiements | CODE |
| C10 | **Modèle de confidentialité incohérent pour l'opérateur** : il ne voit que ses propres factures, mais toute la trésorerie de l'entreprise dans le livre des comptes | P2, décision | Rôles | CODE |

---

## 2. Rôles : qui fait quoi

L'application connaît deux rôles : **administrateur** (`admin`) et **opérateur** (`user`). La constante `ROLES.OPERATOR = 'operator'` existe, mais aucun compte ne porte ce rôle. C'est un élément parasite (§4).

### 2.1 Matrice réelle des droits (serveur)

| Domaine | Opérateur | Administrateur |
|---|---|---|
| Clients | Créer, modifier, voir tous. Pas de suppression | Tout |
| Catalogue (articles et prestations) | **Voir seulement** | Créer, modifier, supprimer |
| Stock | Entrées et sorties manuelles tracées (ADR-0090, amendement 1), voir tout | Tout |
| Devis | Créer, modifier, convertir **ses** devis. **Seul rôle autorisé à dupliquer** | Tout sauf dupliquer, supprimer |
| Factures | Créer et modifier **ses** brouillons, **voir ses** factures | Tout, dont annuler et supprimer les brouillons |
| Paiements | Encaisser **ses** factures, voir **ses** paiements | Tout, dont supprimer (action sans écran) |
| Avoirs | Créer sur ses factures, **rembourser** | Tout, dont supprimer (action sans écran) |
| Livre des comptes | **Voir tout**, saisir, supprimer ses écritures manuelles | Tout |
| Tableau de bord | **Ses** chiffres | Chiffres de l'entreprise, performance par opérateur |
| Utilisateurs, journal d'audit, paramètres, option Cloud | — | Tout |

### 2.2 Verdict expert sur le modèle de rôles

- **C10, confidentialité à géométrie variable.** L'opérateur ne voit que ses factures, ses paiements et ses avoirs, et son tableau de bord ne compte que son chiffre. Il voit pourtant **tout le livre des comptes** (`ledger.actions.ts:19`, aucun filtre par auteur) : la trésorerie de l'entreprise, chaque encaissement de chaque collègue avec le nom du client et le montant. Il faut choisir un modèle et l'appliquer partout :
  - **A. Cloisonnement** : l'opérateur ne voit que ce qu'il a produit. Le livre est alors filtré sur ses écritures et sur celles liées à ses factures.
  - **B. Transparence d'équipe** : l'opérateur voit tous les documents, mais n'agit que sur les siens. Les listes de factures et de devis s'ouvrent alors en lecture.

  La recommandation est **A**, cohérente avec le tableau de bord actuel et avec la prudence habituelle en matière de trésorerie.
- **Encaissement réservé à l'auteur de la facture** (`payment.actions.ts`, refus « You can only record payments for your own invoices »). Un client qui paie au guichet auprès d'un autre opérateur ne peut être encaissé que par l'administrateur. La règle se défend pour la responsabilité de caisse, mais elle n'est écrite nulle part dans l'interface, et l'opérateur reçoit un message générique (C9). **Décision à prendre**, puis à afficher clairement.
- **Duplication des devis réservée à l'opérateur** (`QuoteService.ts:264`). L'administrateur ne peut pas dupliquer, ce qui est contre-intuitif. De plus, **aucun écran n'appelle la duplication** : la fonction est morte. Il faut l'exposer aux deux rôles, ou la retirer.
- **Remboursement d'avoir ouvert à l'opérateur.** Une sortie de caisse sans validation, cumulée au constat C2, est le point le plus risqué du modèle. La recommandation est de réserver le remboursement à l'administrateur, ou de le plafonner au trop-perçu réel.

---

## 3. Modules : user stories, fonctionnement réel, verdict

### 3.1 Installation et premier démarrage

**User stories**
- En tant que **gérant**, j'installe Facturier et je configure mon entreprise (identité, fiscalité, banque, sécurité, premier administrateur), afin d'émettre des documents conformes dès le premier jour.
- En tant que **gérant d'un second poste**, je rattache ce poste à mon organisation existante.

**Fonctionnement réel**
- **Assistant en 6 étapes** (`app/setup`). Il crée le premier administrateur et les paramètres.
- **Garde** : `SetupService.isInitialized` interdit de relancer l'installation dès qu'un utilisateur actif existe.
- **Compte Cloud** : il n'est créé que si l'option Cloud est active (ADR-0092).
- **Pages de connexion et d'installation** : elles lisent la base locale à chaque ouverture (M08-023 corrigé).

**Verdict**
- **Cohérent pour un poste seul.**
- **Rattachement d'un second poste sans écran** (`enrollExistingTenant` n'est appelé par aucune interface, constat R01 de l'inventaire). Le mode multi-postes est donc annoncé par l'architecture, mais inaccessible depuis le produit.
- **Réinstallation possible par-dessus les données** (R13) : si tous les utilisateurs sont désactivés, l'assistant redevient accessible.

### 3.2 Connexion et session

**User stories**
- En tant qu'**utilisateur**, je me connecte avec mon identifiant ou mon e-mail, et je suis déconnecté automatiquement après une période d'inactivité.
- En tant qu'**administrateur**, je règle ce délai.

**Fonctionnement réel**
- **Vérification locale** : bcrypt ; anciennes empreintes SHA-256 mises à niveau à la volée. Blocage après plusieurs échecs (compteur **en mémoire**, remis à zéro au redémarrage).
- **Cookie de session** : signé, valable **7 jours** (`auth.actions.ts:19`).
- **Option Cloud** : si elle est active, une session Supabase est ouverte en parallèle (ADR-0092).

**Verdict**
- **C1 (P1).** `sessionTimeout` est proposé dans l'assistant et dans Paramètres > Sécurité, enregistré en base, et **lu par aucun code de session**. L'utilisateur croit son poste verrouillé après 60 minutes : il reste ouvert 7 jours. Un réglage de sécurité inopérant est pire qu'un réglage absent. Il faut l'appliquer : expiration glissante côté serveur et mise en veille de l'interface.
- **Promotion par l'adresse e-mail.** En repli Cloud, une adresse qui commence par `admin@` donne le rôle administrateur (`login-client.tsx:194`, `auth.actions.ts:483`). C'est un constat de la mission sécurité (test B6, volontairement rouge), à corriger dans ce lot.
- **Compteur de blocage** : il repart à zéro à chaque redémarrage, ce qui reste acceptable sur un poste local.

### 3.3 Clients

**User stories**
- En tant qu'**opérateur**, je crée et je mets à jour la fiche d'un client, afin de le facturer.
- En tant qu'**administrateur**, je désactive ou je supprime un client sans perdre l'historique de ses documents.

**Fonctionnement réel**
- **Création** : unicité du nom et de l'e-mail par organisation. La modification ne touche que les champs transmis, avec la même unicité du nom (M08-007 et M08-008).
- **Suppression** : logique, et refusée s'il reste des factures impayées.
- **Client inactif** : il ne peut pas être facturé depuis l'éditeur (`InvoiceService.assertActiveClientForInvoice`).

**Verdict**
- **Cohérent**, à une exception près.
- **Devis possible pour un client inactif** (`quote.actions.ts:108` ne vérifie que l'existence du client). Sa conversion sera refusée depuis l'éditeur, et acceptée par le bouton de la page Devis (C3). Il faut appliquer la même règle aux trois chemins.

### 3.4 Catalogue : articles et prestations

**User stories**
- En tant qu'**administrateur**, je tiens le catalogue des prestations et des articles, avec leur prix et, pour les articles, le suivi du stock.
- En tant qu'**opérateur**, je choisis dans ce catalogue en rédigeant un devis ou une facture.

**Fonctionnement réel**
- **Écriture** réservée à l'administrateur (`service.actions.ts:59`).
- **Stock initial** et ajustements tracés en mouvements (M08-003 et M08-004).
- **Nouvel élément** inséré à sa place alphabétique, et page révélée (M08-024).

**Verdict**
- **C8.** L'éditeur de facture et de devis affiche « Nouveau service » à **tous** (`EditorItemsTable.tsx:167`). Pour un opérateur, le serveur refuse ensuite la création. Il faut masquer le bouton pour l'opérateur, ou ouvrir la création « à la volée » d'une prestation simple, sans stock.

### 3.5 Stock

**User stories**
- En tant qu'**opérateur ou administrateur**, je consulte le stock de chaque article, son historique propre et ses alertes de seuil.
- En tant que **responsable**, je sais **qui** a fait chaque mouvement et pourquoi.

**Fonctionnement réel**
- **Mouvements** : manuels (entrée, sortie) et documentaires (déduction à l'émission d'une facture, réintégration par un avoir, ressortie à la suppression d'un avoir).
- **Contrôles** : stock négatif refusé, auteur tracé, historique propre à chaque article (M08-002 à M08-022).

**Verdict**
- **Cohérent depuis la mission 08**, sauf le chemin de conversion des devis.
- **C3 (P1).** `QuoteService.ts:230` entoure la déduction de stock d'un `try { } catch { /* Ignore if service does not track stock */ }`. Le commentaire ne prévoit que le cas d'un article non suivi, mais le `catch` avale **toutes** les erreurs, dont « Stock insuffisant ». Résultat : la facture est émise, le stock n'est pas déduit, et personne n'est prévenu. Il faut valider le stock **avant** la conversion, comme `InvoiceService`, et ne plus jamais ignorer d'erreur de stock.
- **Avoir sur brouillon : risque latent.** Ni le serveur ni le service des avoirs n'interdisent un avoir sur une facture brouillon : seul l'écran filtre les brouillons. Or un brouillon n'a jamais déduit de stock, et l'avoir le réintégrerait quand même. Il faut ajouter la garde côté serveur.

### 3.6 Devis

**User stories**
- En tant qu'**opérateur**, je rédige un devis, je l'envoie, je le relance, puis je le marque accepté (conversion en facture), refusé ou expiré.
- En tant qu'**administrateur**, je pilote le portefeuille de devis en attente.

**Fonctionnement réel**
- **Création** : statut `EN_ATTENTE`, numéro attribué immédiatement.
- **Modification** : interdite une fois le devis converti.
- **Conversion** : deux chemins, le bouton de la page Devis (`convertQuoteToInvoice`, via `QuoteService`) et l'éditeur de facture ouvert depuis un devis (`InvoiceService.createInvoice` avec `quoteId`).

**Verdict : cycle de vie incomplet et incohérent**
- **Transitions sans écran.** `updateQuoteStatus` (envoyé, refusé) n'est appelée par **aucun** écran. Les statuts « Envoyé » et « Refusé » existent dans les filtres, les exports et les indicateurs, mais l'utilisateur ne peut jamais les donner. La page Devis ne sait donc distinguer ni un devis envoyé d'un devis en préparation, ni un devis refusé d'un devis oublié. Le portefeuille « en attente » du tableau de bord est faussé d'autant.
- **Vocabulaire des statuts.** La base accepte 13 valeurs (`0002_schema_hardening.ts:131` : `EN_ATTENTE`, `VALIDE`, `BROUILLON`, `ENVOYE`, `CONVERTI`, `EXPIRE`, `EXPIRED`, `draft`, `sent`, `accepted`, `rejected`, `converti`, `REFUSE`). La liste des statuts « terminés » est recopiée, avec des variantes, dans au moins 6 fichiers (`MetricsRepository.ts:147`, `749` et `862`, `quotes.tsx`, `QuoteViews.tsx`, `DataExportModal.tsx`, `ExportService.ts`, `ai-copilot.actions.ts:784`). Il faut une seule énumération et une seule fonction « devis en cours ».
- **C7, expiration selon trois règles :**
  - **serveur** : `new Date(validUntil) < maintenant` (`QuoteRepository.ts:38`, `QuoteService.ts:84`, `InvoiceService.ts:178`). La date « 2026-11-24 » est lue comme minuit UTC, donc 01:00 à Libreville. Le devis est **expiré et inconvertible pendant toute sa dernière journée de validité** ;
  - **écran Devis** : `validUntil < date du jour locale`, donc expiré seulement le lendemain ;
  - **tableau de bord** : `date(validUntil) >= date('now')` en UTC (`MetricsRepository.ts:147`).

  De plus, `QuoteRepository` remplace à l'affichage **tout** statut non converti par « EXPIRED », y compris « Refusé » et « Brouillon ». La règle doit être : un devis est valable **jusqu'à la fin du jour** `validUntil`, heure locale, appliquée par une seule fonction partagée.
- **Expiration et numérotation.** L'année du numéro vient de la date de création, pas de la date du document (`numbering.ts:46`). Un devis ou une facture daté du 31/12 et saisi le 02/01 reçoit le millésime de la nouvelle année. Le cas est rare, mais il doit être tranché.

### 3.7 Factures

**User stories**
- En tant qu'**opérateur**, je prépare une facture en brouillon, puis je l'émets. À l'émission, elle reçoit son numéro définitif et le stock est déduit.
- En tant qu'**administrateur**, j'annule une facture émise par un avoir, et je supprime un brouillon inutile.
- En tant que **responsable**, je dispose d'une numérotation continue, sans trou, conforme aux exigences fiscales.

**Fonctionnement réel**
- **Création** : brouillon ou émission directe.
- **Modification** : réservée aux brouillons ; une facture émise est immuable.
- **Annulation** : par un avoir, seulement si la facture n'a reçu aucun paiement (M08-012 à M08-014).
- **Suppression d'un brouillon** : logique.

**Verdict**
- **C4, numérotation (P1 fiscal).** `InvoiceService.ts:192` attribue le numéro **définitif** dès la création, **brouillon compris**. La base installée contient deux brouillons, FAC-064 et FAC-065, qui détiennent déjà leur numéro. Si l'un est supprimé, la série a un trou. Une numérotation de factures doit être chronologique et continue. La règle saine :
  - un brouillon n'a qu'une référence provisoire, par exemple `BROUILLON-…` ;
  - le numéro définitif est attribué **à l'émission**.

  La même question se pose pour les devis, avec un enjeu moindre.
- **C8, actions proposées puis refusées.** `InvoiceViews.tsx:176-177` affiche « Annuler la facture » et « Supprimer le brouillon » à l'opérateur pour ses propres factures. Le serveur (`invoice.actions.ts`) les réserve à l'administrateur. L'opérateur clique, puis reçoit un refus. Il faut une seule source de vérité des droits, partagée par l'écran et le serveur.
- **C9, erreurs masquées.** `invoices.tsx:161` et `189` remplacent tout refus du serveur par « Erreur lors de la suppression » ou de l'annulation. Le message utile disparaît, par exemple « Cette facture a déjà reçu des paiements… ».
- **Impasse.** Ce même message conseille de « supprimer d'abord les paiements », ce qu'aucun écran ne permet (C5).
- **Annulation et devis d'origine.** L'annulation remet le devis d'origine « en attente » (`invoice.actions.ts:225`). Il redevient convertible, ce qui est un choix acceptable. Il doit cependant être **visible** : l'écran d'annulation propose aussi de supprimer le devis, sans dire qu'à défaut il sera rouvert.

### 3.8 Paiements

**User stories**
- En tant qu'**opérateur**, j'encaisse tout ou partie d'une facture (espèces, virement, chèque, Airtel Money, Moov Money), et l'écriture apparaît au livre des comptes.
- En tant qu'**administrateur**, je corrige un encaissement erroné.

**Fonctionnement réel**
- **Contrôles** : facture annulée ou brouillon refusée, montant plafonné au reste à payer (paiements et avoirs déduits).
- **Effets** : écriture « Ventes & Facturation » au livre, statut de la facture recalculé, trace d'audit.

**Verdict**
- **Cœur cohérent.**
- **C5 (P1).** `deletePayment` existe, réservé à l'administrateur, et retire proprement l'écriture liée au livre. Mais **aucun écran ne l'appelle**. Une saisie erronée (mauvais montant, mauvaise facture) est définitive, et la facture ne peut plus être annulée, puisqu'elle a reçu un paiement. Il faut un écran « Annuler ce paiement », réservé à l'administrateur, avec un motif obligatoire.
- **C9.** `invoices.tsx:276` remplace les refus du serveur par « Failed to record payment ». L'opérateur ne sait donc pas si la facture est un brouillon, si le montant dépasse le reste à payer, ou si la facture n'est pas la sienne.
- **Références de paiement.** La référence générée `REG-JJMMAAAA-NNNN` repose sur un tirage aléatoire de 4 chiffres (`payment.actions.ts:112`). Elle n'est pas garantie unique : il faut une séquence.
- **DONNÉES** : 3 paiements n'ont aucune écriture au livre des comptes. Ce sont probablement des données de démonstration antérieures à l'écriture automatique, mais le livre et les encaissements divergent d'autant. Un contrôle de cohérence au démarrage, ou dans le journal d'audit, le signalerait.

### 3.9 Avoirs

**User stories**
- En tant qu'**opérateur**, j'émets un avoir partiel ou total sur une facture : retour de marchandise (le stock est réintégré) ou geste commercial.
- En tant qu'**administrateur**, je rembourse le client **quand il a payé plus que ce qu'il doit**.

**Fonctionnement réel**
- **Création** : le cumul des avoirs est plafonné au total de la facture, une même ligne ne peut pas apparaître deux fois, et le stock est réintégré.
- **Annulation de facture** : elle produit automatiquement un avoir du reste dû.
- **Suppression d'un avoir** : elle ressort le stock réintégré (M08-016).

**Verdict**
- **C2 (P1 trésorerie).** `refundCreditNoteAction` (`credit-note.actions.ts:205`) passe l'avoir à « applied » (ligne 237) et inscrit au livre **une sortie égale au total de l'avoir**. Il ne vérifie pas ce que le client a payé. Exemple : une facture de 100 000 FCFA impayée reçoit un avoir de 30 000 FCFA, qui réduit simplement la dette. Le bouton « Rembourser » (`CreditNoteViews.tsx:171`, visible sur tout avoir ouvert) fait pourtant sortir 30 000 FCFA de la caisse. La règle comptable :
  - **remboursable** = montant payé + avoirs − total de la facture, si ce montant est positif ;
  - sinon l'avoir **s'impute** sur la créance, sans sortie d'argent.
- **Garde inopérante.** `CreditNoteService.ts:149` refuse un avoir sur une facture annulée en comparant avec `'cancelled'` en minuscules, alors que le calcul du statut écrit `'CANCELLED'` (`invoice-logic.ts:78`). La garde ne joue jamais. Le plafond protège en pratique, mais l'écran propose ces factures (`CreateCreditNoteModal.tsx:65` filtre aussi en minuscules), et l'utilisateur obtient ensuite un message de plafond incompréhensible.
- **Garde absente.** Aucun contrôle côté serveur n'interdit un avoir sur un brouillon (§3.5).

### 3.10 Livre des comptes

**User stories**
- En tant que **gérant**, je vois toutes les entrées et sorties d'argent, automatiques (encaissements, remboursements) et manuelles (dépenses, apports), par période et par catégorie, avec leur auteur.
- En tant qu'**opérateur**, je saisis une dépense de caisse, et je peux supprimer ma propre saisie erronée.

**Fonctionnement réel**
- **Écritures liées** à un paiement ou à une facture : protégées. Écritures manuelles : supprimables par leur auteur, ou par l'administrateur.
- **Traçabilité** : auteur affiché, trace d'audit (mission 08).
- **Synchronisation** : le livre n'est **pas synchronisé** avec le cloud (R14).

**Verdict**
- **Cohérent dans ses règles internes.**
- **C10** pour la visibilité (§2.2).
- **Sauvegarde** : le livre n'existe que sur le poste. Avec l'absence de restauration (C6), la perte du poste est la perte de la comptabilité de caisse.

### 3.11 Tableau de bord

**User stories**
- En tant que **gérant**, je vois en un coup d'œil ce que j'ai encaissé, ce qui reste à encaisser, ce qui est en retard, le portefeuille de devis, le stock critique et la performance de l'équipe.
- En tant qu'**opérateur**, je vois mes propres chiffres.

**Fonctionnement réel**
- **Indicateurs** : calculés en SQL (`MetricsRepository`), filtrés par auteur pour l'opérateur.

**Verdict**
- **« CA Encaissé »** = somme des paiements, mais **seulement** sur les factures dont le statut **actuel** est exactement `PAID` ou `PARTIALLY_PAID` (`MetricsRepository.ts:23`, comparaison sensible à la casse). Un encaissement réel disparaît donc de l'indicateur si la facture change de statut par la suite (avoir qui solde, statut `OVERDUE` enregistré, autre casse). Un indicateur de trésorerie doit partir des **paiements**, pas du statut de la facture.
- **Encaissements TTC.** Le « CA » encaissé inclut la TVA, la TPS et la CSS, qui reviennent à l'État. Le libellé « CA Encaissé » est honnête, mais un gérant lit « CA » comme du hors taxes. Il faut afficher HT et TTC, ou renommer en « Encaissements TTC ».
- **Retard.** `getOverdueRevenue` se fonde sur l'échéance, et accepte les statuts `OVERDUE`, `PENDING`, `SENT` et `OPEN`, que le code ne produit jamais. **DONNÉES** : 3 factures ont le statut `OVERDUE` enregistré, alors que 6 factures échues gardent `UNPAID`. Le retard doit être **calculé** à partir de l'échéance, jamais enregistré (voir §5).
- **Portefeuille de devis** : faussé par le cycle de vie incomplet (§3.6).

### 3.12 Notifications

**User stories**
- En tant qu'**utilisateur**, je suis alerté des factures échues, des ruptures et seuils de stock, et des avoirs à traiter, et je marque ces alertes comme lues.

**Fonctionnement réel**
- **Calcul** : à l'affichage, à partir des données chargées.
- **Échéance** : `dueDate < date du jour locale`.
- **Lecture** : l'état « lu » est enregistré dans le stockage local du poste.

**Verdict**
- **Principe sain.**
- **État « lu » partagé** : il est rangé dans le stockage du poste, pas dans celui de l'utilisateur (`store.ts`, `readNotificationIds`). Sur un poste partagé, ce qu'un collègue a lu disparaît pour les autres. Il faut l'indexer par utilisateur.

### 3.13 Documents, partage et exports

**User stories**
- En tant qu'**opérateur**, j'imprime, j'exporte en PDF et j'envoie par e-mail ou par WhatsApp un devis, une facture ou un avoir, à l'identité de mon entreprise.
- En tant que **gérant**, j'exporte mes listes vers Excel.

**Fonctionnement réel**
- **Documents** : format A4 commun, impression et PDF par des fenêtres Electron dédiées.
- **Envoi** : SMTP pour l'e-mail ; ouverture de WhatsApp.
- **Exports** : ils passent par `DataExportModal`.

**Verdict**
- **Export mort et marqué au nom d'un client.** `lib/services/ExportService.ts` est importé par `invoices.tsx:10` et `quotes.tsx:19`, mais **jamais appelé**. Il écrit en dur « GLOBAL MAINTENANCE — Rapport des Factures » et « logiciel de gestion Global Maintenance ». C'est du code mort qui porte le nom d'une entreprise cliente dans un produit générique : à supprimer.
- **Partages non tracés.** Les partages ne sont pas inscrits au journal d'audit (R12). Pour un document envoyé à un client, la trace « qui a envoyé quoi, à qui, quand » a une valeur probante.

### 3.14 Utilisateurs

**User stories**
- En tant qu'**administrateur**, je crée les comptes de mes collaborateurs, je leur donne un rôle, je les suspends ou je les retire, sans jamais perdre l'historique ni me retrouver sans administrateur.

**Fonctionnement réel**
- **Retrait** : désactivation logique.
- **Garde-fous** : le dernier administrateur actif est protégé, et l'on ne peut ni se supprimer soi-même ni se rétrograder.
- **Mot de passe** : changement obligatoire à la première connexion ; trace d'audit.

**Verdict**
- **Cohérent.**
- **Documents d'un opérateur retiré** : ils ne sont visibles que de l'administrateur, conséquence directe du modèle de cloisonnement (C10). Aucune réaffectation n'est prévue.

### 3.15 Paramètres

**User stories**
- En tant qu'**administrateur**, je règle l'identité de l'entreprise, la fiscalité (taux de TVA, de TPS et de CSS), les préfixes de numérotation, la banque, la messagerie, la sécurité, la synchronisation Cloud et les mises à jour.

**Fonctionnement réel**
- **Écriture** réservée à l'administrateur.
- **Taux** : ils s'appliquent aux nouveaux documents ; les documents émis gardent leurs montants.

**Verdict**
- **C1** : le délai de session est inopérant.
- **Taxes par défaut figées.** À l'ouverture d'un document, « TVA » et « CSS » sont cochées et « TPS » décochée, en dur, dans les deux éditeurs (`invoice-editor.tsx:295-297`, `quote-editor.tsx:274-276`). Aucun réglage ne permet d'adapter ce défaut à une entreprise dont l'activité relève de la TPS. C'est une source d'erreurs fiscales répétées : il faut un réglage « taxes appliquées par défaut ».
- **Changement de code ou de préfixe en cours d'année.** La numérotation continue sous le nouveau préfixe, si bien que deux séries coexistent la même année. Il faut l'avertir à l'écran.

### 3.16 Journal d'audit

**User stories**
- En tant qu'**administrateur**, je retrouve qui a fait quoi, quand, sur chaque document, chaque paiement, chaque mouvement de stock et chaque réglage.

**Fonctionnement réel**
- **Consultation** : réservée à l'administrateur, paginée et filtrable.
- **Écriture** : par les actions métier ; depuis la mission 08, aussi pour le stock, le livre et l'option Cloud.

**Verdict**
- **Cohérent.**
- **Manques** : les partages de documents et les synchronisations ne sont pas tracés (R12).

### 3.17 Copilot IA

**User stories**
- En tant qu'**utilisateur**, je pose une question sur mon activité ou je fais préremplir un document, sans exposer mes données sans le savoir.

**Fonctionnement réel**
- **Appels externes** : Gemini ou OpenAI, avec une clé lue dans l'environnement du serveur.
- **Installeur** : aucune clé n'y est intégrée (vérifié sans lire de valeur). Le Copilot est donc affiché, mais **sans service réel** dans l'application installée.

**Verdict**
- **Élément parasite en l'état** : un module visible et mis en avant dans la barre du haut (« Copilot IA, Ctrl+J »), sans fonctionnement réel.
- **Envoi de données** : s'il est un jour activé, il enverra des données d'activité à un service externe. Ce contact n'est **pas** couvert par l'option Cloud (ADR-0092), alors qu'un utilisateur qui l'a désactivée s'attend à « aucun contact extérieur ». Il faut l'activer explicitement par l'administrateur, avec un avertissement, ou le masquer.
- **Accès sans session** : repli sur un utilisateur fictif `system-copilot` au rôle administrateur (constat sécurité E1 à E4, tests volontairement rouges).
- **Nom codé en dur** : « Global Maintenance » est inscrit en repli (`ai-copilot.actions.ts:173` et `179`).

### 3.18 Synchronisation Cloud

**User stories**
- En tant que **gérant**, je choisis si ce poste synchronise ses données avec le cloud. Quand c'est le cas, je retrouve mes données sur mes autres postes.

**Fonctionnement réel**
- **Option du poste** : désactivée par défaut (ADR-0092).
- **Tables synchronisées** : clients, catalogue, documents, paiements, avoirs, audit et paramètres.

**Verdict**
- **Cohérent depuis ADR-0092.**
- **Périmètre partiel.** Le **livre des comptes, le stock, les séquences de numérotation et les listes personnalisables ne sont pas synchronisés** (R14). Deux postes qui synchronisent partagent leurs factures, mais pas le stock que ces factures ont déduit, ni la caisse, et chacun numérote de son côté. Le mode multi-postes n'est donc pas cohérent en l'état. Comme il est aussi inaccessible (§3.1), c'est un chantier à part entière, à ne pas présenter comme disponible.

### 3.19 Persistance, sauvegardes, socle Electron

**Fonctionnement réel**
- **Base** : SQLite locale, migrations versionnées (version 13), sauvegarde quotidienne vérifiée et sauvegarde avant chaque migration.
- **Démarrage** : instance unique et splash (ADR-0092). Échec explicite si le serveur interne ne démarre pas (M08-021).

**Verdict**
- **C6 (P1).** Il n'existe aucune **restauration**. Les sauvegardes s'accumulent dans `%APPDATA%\Facturier\backups`, mais leur seul usage possible est une manipulation de fichiers par un technicien. Il faut un écran administrateur « Restaurer une sauvegarde », avec :
  - une sauvegarde de l'état actuel avant restauration ;
  - un contrôle d'intégrité ;
  - un redémarrage.
- **Brouillons enregistrés sans être relus.** Le brouillon de facture ou de devis en cours est écrit dans le stockage du poste à chaque frappe (`store.ts`, `invoiceDraft` et `quoteDraft`). Mais l'éditeur **l'efface à chaque ouverture** (`invoice-editor.tsx:285`) et ne le restaure jamais. Le mécanisme ne rend aucun service, et il laisse sur le poste, après la déconnexion, le client, les lignes et les prix du dernier document saisi. Il faut le supprimer, ou bien proposer réellement la reprise du brouillon, rattachée à l'utilisateur et effacée à la déconnexion.

---

## 4. Éléments parasites

Un élément parasite est un élément qui n'apporte rien, ou qui induit en erreur.

| Élément | Nature | Effet | Action recommandée |
|---|---|---|---|
| `sessionTimeout` (assistant, Paramètres) | Réglage inopérant | Fausse assurance de sécurité | **Appliquer** (C1) |
| Bouton « Rembourser » sur tout avoir ouvert | Action mal bornée | Sortie de caisse injustifiée | Borner au trop-perçu (C2) |
| `updateQuoteStatus` (envoyé, refusé) | Action sans écran | Cycle des devis incomplet | Exposer à l'écran |
| `duplicateQuote` (opérateur seulement) | Action sans écran, règle contre-intuitive | Fonction morte | Exposer aux deux rôles, ou retirer |
| `deletePayment` | Action sans écran | Paiement erroné impossible à corriger | Exposer à l'administrateur, avec un motif |
| `enrollExistingTenant` | Action sans écran | Multi-postes inaccessible | Chantier dédié, ou retrait de l'annonce |
| `lib/services/ExportService.ts` | Code mort, marqué « GLOBAL MAINTENANCE » | Confusion, risque de réactivation | **Supprimer** |
| `features/invoices/InvoiceFilters`, `features/quotes/QuoteFilters`, `printable-document` | Composants orphelins (aucun import) | Maintenance inutile | Supprimer |
| `useAnimatedNumber` (deux exemplaires) | Doublon | Divergence possible | Fusionner |
| `ROLES.OPERATOR = 'operator'` | Rôle fantôme | Requêtes qui le prévoient sans objet (`MetricsRepository.ts:209`) | Supprimer |
| `QUOTE_STATUS.EXPIRE` et `EXPIRED` ; 13 statuts de devis admis par la base | Vocabulaire en double | Filtres et indicateurs divergents | Une seule énumération |
| `INVOICE_STATUS` en casses mélangées (`PAID`, `cancelled`, `draft`) ; `OVERDUE`, `PENDING` et `SENT` jamais produits | Vocabulaire incohérent | Gardes inopérantes (§3.9) | Une seule énumération, en majuscules |
| `PAYMENT_METHODS` (`cash`, `virement`…) | Constantes inutilisées (la base contient des libellés) | Fausse piste | Supprimer, ou normaliser les données |
| `invoiceDraft` et `quoteDraft` enregistrés sur le poste | État écrit et jamais relu | Données de facture laissées sur le poste | Supprimer, ou mettre en œuvre la reprise |
| `readNotificationIds` par poste | État mal rattaché | Notifications « lues » par un collègue | Rattacher à l'utilisateur |
| « Global Maintenance » en dur (Copilot, repli des exports) | Valeur propre à un client | Marque d'un client dans le produit | Supprimer, utiliser les paramètres |
| Rôle administrateur déduit du préfixe `admin@` | Règle implicite dangereuse | Élévation de privilèges en repli Cloud | Supprimer (test B6) |
| Copilot IA visible sans clé | Module sans service réel | Promesse non tenue, risque de confidentialité | Activation explicite, ou masquage |
| 17 `console.log` dans le code applicatif | Bruit | Journaux pollués | Passer par le journal structuré |

---

## 5. Incohérences transversales

1. **Un acte métier, plusieurs chemins, plusieurs règles.**
   - La conversion d'un devis passe par `QuoteService` (bouton) ou par `InvoiceService` (éditeur), avec des contrôles différents : stock, client inactif.
   - Le statut d'une facture est écrit à quatre endroits, avec deux casses différentes.
   - Il faut **un service par acte métier**, et faire passer chaque écran par lui.
2. **Les droits sont décidés deux fois.**
   - L'écran (`InvoiceViews`, `EditorItemsTable`) et le serveur n'ont pas les mêmes règles (C8).
   - Il faut une table unique des permissions, par exemple `lib/permissions.ts`, lue par les deux.
3. **Le temps.** Les dates métier (`validUntil`, `dueDate`) sont des dates locales du Gabon (UTC+1), mais elles sont comparées tantôt en UTC, tantôt en heure locale. Il faut une seule fonction « aujourd'hui (Libreville) » et une seule comparaison « date ≤ aujourd'hui ».
4. **États enregistrés ou calculés.** « Expiré » est calculé à l'affichage (devis), tandis que « en retard » est tantôt enregistré, tantôt calculé (factures). Un état qui dépend du calendrier doit **toujours être calculé**, et jamais enregistré.
5. **Les erreurs.** Le serveur rédige des messages précis en français, que l'écran remplace parfois par un message générique (C9). La règle : **afficher le message du serveur**, et ne prévoir un message générique que pour les erreurs techniques.

---

## 6. Plan de correction proposé

Aucune de ces corrections n'est faite. Chaque lot attend votre accord.

| Lot | Contenu | Constats | Décisions à prendre d'abord |
|---|---|---|---|
| **L1, sécurité et trésorerie** | Délai d'inactivité appliqué ; remboursement plafonné au trop-perçu ; garde contre l'avoir sur brouillon ; suppression de la promotion par `admin@` | C1, C2, §3.5, §3.2 | Qui peut rembourser (administrateur seul ?) |
| **L2, cohérence du cycle commercial** | Une seule conversion de devis (stock et client inactif contrôlés) ; expiration unique, jusqu'à la fin du jour local ; statuts « Envoyé » et « Refusé » exposés ; statuts normalisés, avec migration des données ; retard calculé | C3, C7, §3.6, §5 | Garder « Envoyé » ? Le devis d'origine est-il rouvert à l'annulation ? |
| **L3, numérotation fiscale** | Numéro définitif attribué à l'émission, brouillons sans numéro ; millésime issu de la date du document | C4, §3.6 | Règle de millésime (date du document ou date de saisie) |
| **L4, corrections d'erreurs et écrans** | Écran « Annuler un paiement » (administrateur, motif) ; droits uniques écran et serveur ; messages du serveur affichés | C5, C8, C9 | Encaissement par un autre opérateur : autorisé ou non ? |
| **L5, confidentialité de l'opérateur** | Modèle A (cloisonnement) ou B (transparence) appliqué partout, livre compris ; notifications lues rattachées à l'utilisateur ; brouillons du poste supprimés | C10, §3.12, §3.19 | **Modèle A ou B** |
| **L6, continuité** | Écran « Restaurer une sauvegarde » (administrateur) | C6 | — |
| **L7, nettoyage** | Suppression de `ExportService`, des composants orphelins, de `ROLES.OPERATOR`, des constantes mortes et des valeurs « Global Maintenance » ; Copilot activé explicitement ou masqué ; taxes par défaut configurables | §4 | Copilot : garder (activation explicite) ou masquer ? |

**Ordre recommandé** : L1 puis L4 (risques d'argent et de blocage), L3 (exigence fiscale), L2, L5, L6, L7. Chaque lot aura des tests, une fiche de décision si la règle change, et un nouvel installeur.

---

## 7. Suivi des lots

| Lot | État | Détail |
|---|---|---|
| **L1, sécurité et trésorerie** | **Fait le 2026-11-24** (ADR-0093) | **C1** : délai d'inactivité appliqué côté serveur et côté interface. **C2** : remboursement réservé à l'administrateur (décision de l'utilisateur) et plafonné au trop-perçu ; avoirs classés « À rembourser (trop-perçu) » ou « Imputé sur facture » partout. Gardes : pas d'avoir sur un brouillon, garde « annulée » insensible à la casse. Promotion par le préfixe `admin@` supprimée. |
| **L4, corrections d'erreurs et écrans** | **Fait le 2026-11-24** (ADR-0094) | **C5** : annulation d'un paiement (administrateur, motif obligatoire) depuis la fiche de la facture. **C8** : table unique des droits `lib/permissions.ts`, lue par l'écran et le serveur. **C9** : messages du serveur affichés. Décisions : tout opérateur encaisse n'importe quelle facture émise ; l'opérateur supprime ses brouillons. |
| **L3, numérotation fiscale** | **Fait le 2026-11-24** (ADR-0095) | **C4** : brouillon sans numéro définitif (référence provisoire `BRO-…`), numéro attribué à l'émission. Décision : année du numéro = année de la date de la facture, avec garde chronologique (ni date future, ni antérieure à la dernière facture émise). Conversion d'un devis datée du jour local. Constat en cours de lot : pour une nouvelle facture, « Enregistrer Brouillon » ne gardait le brouillon que sur le poste, où il était perdu à la réouverture de l'éditeur ; il crée désormais un vrai brouillon sur le serveur. Anciens brouillons déjà numérotés (FAC-064, FAC-065) : à trancher. |
| **L2, cycle commercial** | **Fait le 2026-11-24** (ADR-0096) | **C7** : validité unique des devis (fin du jour local). **C3** : conversion alignée sur l'éditeur (client actif, stock, organisation, aucune erreur de déduction avalée). **Rectification de C3** : la conversion contrôlait déjà le stock ; son défaut était le `catch` vide sur la déduction, le contrôle sans filtre d'organisation et l'absence de contrôle du client. Devis refusé pour un client inactif. Statuts « Envoyé » et « Refusé » à l'écran (décision de l'utilisateur). Réouverture du devis annoncée à l'annulation. Migration 0014 (statuts normalisés, retard calculé) : 3 factures concernées dans la base installée. Classement des clients sans factures annulées. |
| **L5, confidentialité de l'opérateur** | **Fait le 2026-11-24** (ADR-0097) | Décision : « tout voir, agir sur les siens ». L'équipe voit tous les devis, factures, avoirs et paiements ; les écritures restent réservées à l'auteur ou à l'administrateur (nouveau contrôle du serveur sur l'émission d'un avoir) ; le tableau de bord de l'opérateur reste personnel. Brouillons de devis enregistrés sur le serveur (même défaut que pour les factures : brouillon perdu à la réouverture). Le poste ne garde plus de brouillon de document ; notifications lues rangées par utilisateur. |
| L6, L7 | En attente | Décisions listées au §6. Rappel : l'encaissement d'une facture de collègue ne sera accessible depuis l'écran qu'après la décision de visibilité du lot 5. |
