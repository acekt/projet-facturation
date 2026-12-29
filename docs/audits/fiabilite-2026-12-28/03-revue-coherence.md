# Revue de cohérence — poste et Hub

Date : 28/12/2026. Ce document résume ce que la revue a trouvé et corrigé, ce qui a été vérifié et comment, et ce qui reste ouvert. Les règles retenues sont dans l'ADR-0106 ; les scénarios détaillés sont dans `01-catalogue-scenarios-hub.md` et `02-complement-catalogue-desktop.md`.

## 1. Ce qui change pour les utilisateurs du poste

| Sujet | Avant | Maintenant |
|---|---|---|
| Avoirs « à rembourser » | Tout avoir sur une facture soldée | Seulement un trop-perçu réel (4 avoirs annoncés à tort sur la copie de la base, 0 maintenant) |
| Numéro affiché avant l'émission | Pouvait différer du numéro attribué | Numéro provisoire donné par le serveur |
| Brouillons | Refusés par le Cloud, en échec permanent | Synchronisés, une fois la migration 20261228140000 appliquée |
| Dates | Un règlement ou une écriture pouvait être daté dans le futur ; un jour changeait entre minuit et 1 h | Dates futures refusées, jour de Libreville partout |
| Conversion d'un devis, remboursement, déconnexion avec une saisie en cours | Sans confirmation | Confirmation commune ; le double clic est bloqué |
| Saisie non enregistrée | Perdue en changeant de rubrique | Une seule garde pour le menu, Ctrl+K, les notifications et l'assistant |
| Essai gratuit | Ne finissait jamais sur le poste | Prend fin à la date prévue, puis 7 jours de grâce, puis consultation seule |
| Annonce retirée dans le Hub | Restait affichée | Disparaît à la synchronisation suivante |
| Mot de passe saisi | Restait dans la page cachée après connexion | Effacé en quittant l'écran |
| Numéro WhatsApp gabonais | Le « 0 » national et les anciens préfixes restaient après +241 : le numéro était introuvable | « 0 » retiré et préfixe d'avant 2019 converti (077 12 34 56 devient +241 77 12 34 56) |
| Calendrier, pagination, états vides, confirmations | Plusieurs versions selon l'écran | Un composant commun |
| Export CSV | Décimales avec un point, colonnes différentes de l'Excel | Virgule décimale, mêmes colonnes que l'Excel |

## 2. Ce qui change dans le Hub

| Sujet | Avant | Maintenant |
|---|---|---|
| Totaux au-delà de 1 000 lignes | Faux, sans avertissement | Toutes les lignes sont lues |
| Chiffre d'affaires | Brouillons et factures annulées compris, avoirs ignorés | Mêmes règles que le poste |
| Revenu mensuel | Une formule annuelle comptait douze fois trop | Un douzième par mois ; essais et licences expirées exclus |
| Statut d'une entreprise | « Active » après l'échéance | Calculé : active, à l'essai, période de grâce, expirée, suspendue |
| Réactivation après suspension | Toujours « active » | État d'avant la suspension |
| Alertes | Évaluées seulement à l'ouverture de leur page : le centre de contrôle affichait « Rien à traiter » | Évaluées partout où elles sont comptées |
| Message d'une alerte | « seuil : gte 7 », un jour d'écart avec la page des licences, valeur figée au déclenchement | Phrase claire, jours recalculés à chaque lecture |
| Modification refusée par la base | Annoncée comme réussie | Message d'échec |
| Base qui ne répond plus | Page blanche sans fin, ou « Accès refusé » à un administrateur en règle | « Vérification impossible » en 15 secondes environ ; l'accès reste fermé |
| Icônes des rubriques | Différentes entre le menu et la page pour trois rubriques | Identiques |
| Quota d'une formule | En rouge dès qu'il est atteint | Ambre s'il est atteint, rouge s'il est dépassé |
| « Réessayer » | Réaffichait la même erreur | Relit les données |
| Recherche | Ctrl+K ne trouvait pas les entreprises ; accents obligatoires dans la consultation support | Une seule recherche, sans accents ni ordre des mots |
| Connexion | Texte libre affichable par l'adresse, messages en anglais, boucle sur « Annuler » de la double authentification | Messages en français, boucle supprimée |
| Journal d'audit, détail d'une action | Noms techniques (`grantId`, `READ_ONLY_SUPPORT`) | Libellés et valeurs en français |
| Présentation | En-têtes, tableaux, attentes et marges différents d'une page à l'autre | Mêmes composants ; « entreprise », « formule » et « poste » partout |

## 3. Vérifications

| Contrôle | Résultat |
|---|---|
| Poste : vérification des types | 0 erreur |
| Poste : tests automatiques | Les 122 fichiers passent. Au premier passage, 3 fichiers ont échoué ou n'ont pas démarré parce que l'ordinateur manquait de mémoire ; relancés seuls, ils passent |
| Hub : vérification des types | 0 erreur |
| Hub : tests automatiques | 134 tests sur 134 |
| Hub : compilation de production | Réussie |
| SQL : les trois migrations du 28/12 | Appliquées sur une base Supabase locale ; les deux dernières rejouées après leur modification |
| Hub à l'écran, version de production et base locale | Connexion avec double authentification, 9 rubriques, fiche entreprise, accès support, exports CSV, formulaires, recherche, largeurs 390, 768 et 1 366 px, thèmes clair et sombre |
| Hub, pannes provoquées | Serveur arrêté et serveur figé : écran « Vérification impossible » en 15 secondes environ. Lecture refusée : écran d'erreur en 1,4 seconde, « Réessayer » recharge la page |
| Poste à l'écran | Parcours faits dans un navigateur, sur une copie de la base |

Non vérifié :

- la fenêtre Electron réelle : redémarrage après une restauration, fermeture avec une saisie en cours ;
- les écrans du poste après le dernier réglage de la couleur des textes secondaires ;
- la configuration initiale en thème sombre, avec « Autre banque » ou avec l'envoi d'un logo ;
- l'écran du mot de passe oublié, l'assistant avec une vraie clé, l'activation de la double authentification jusqu'au bout ;
- les tests de bout en bout du poste, mis à jour mais non lancés ;
- l'envoi réel d'un e-mail ou d'un message WhatsApp.

## 4. Reste à faire

- **En production, dans l'ordre** : appliquer `20261228120000_plan_quotas.sql`, `20261228130000_break_glass_grants.sql`, puis `20261228140000_document_draft_status.sql`. Les trois peuvent être rejouées sans risque.
- **Avant de mettre les postes à jour** : prolonger les essais déjà dépassés qui doivent continuer. Ils passeront sinon en période de grâce, puis en consultation seule.
- **Avant de lancer le Hub depuis cette machine** : recompiler. Le dossier `.next` contient une compilation de test reliée à une base locale.

## 5. Points connus, non traités

- Un brouillon repris garde l'échéance proposée le jour de sa création.
- La recherche SQL du poste (`lower()` de SQLite) ne met en minuscules que les lettres sans accent ; les listes affichées utilisent la recherche commune et ne sont pas concernées.
- Quelques composants du poste et du Hub ne sont plus utilisés ; ils sont conservés en attendant une décision.
- Une alerte clôturée à la main n'est pas recréée pendant 24 heures, même si le problème persiste (choix de l'ADR-0104).
- Un super-administrateur peut toujours lire les tables métier par une requête faite à la main ; l'accès support ne trace que ce que l'écran montre.

## 6. Complément du 29/12

Défauts trouvés en photographiant tous les écrans, puis corrigés :

| Défaut | Correction |
|---|---|
| Une entreprise suspendue ou échue émettait encore en reprenant un brouillon, en convertissant un devis ou en annulant une facture | Même refus que pour un document neuf ; aucun numéro consommé |
| « Envoyer au client » s'ouvrait derrière l'aperçu A4 : l'écran semblait bloqué | La fenêtre d'envoi s'ouvre devant l'aperçu |
| La confirmation « WhatsApp est ouvert » restait affichée au-dessus d'un numéro refusé | Elle disparaît à chaque nouvel essai |
| Hub : le message de confirmation recouvrait le bouton du tiroir ouvert juste après | Ouvrir un tiroir ferme les confirmations ; une erreur reste, au-dessus des boutons |
