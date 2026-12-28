# Complément au catalogue desktop — fiabilité du 28/12/2026

Ce document complète le catalogue des 25 modules desktop de la mission 09 (`docs/audits/mission-09-analyse-360/02-catalogue-modules-et-user-stories.md`). Il contient les scénarios nouveaux ou modifiés par l'ADR-0105, et l'état des points restés ouverts dans ce catalogue (§G et §H). Légende des preuves : comme le catalogue Hub (`01-catalogue-scenarios-hub.md`).

## 1. Utilisateurs (module « Utilisateurs »)

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| U1 | Créer un utilisateur actif alors que le quota de la formule est atteint (quota connu par la dernière synchronisation, valable hors ligne) | Refus « Quota d'utilisateurs atteint (n/max) de la formule « X » », rien n'est écrit | T (`plan-quota-2026-12-28`) |
| U2 | Créer un utilisateur **inactif** quota plein | Accepté (il ne prend pas de place) | T |
| U3 | Poste jamais rattaché au Cloud (quota inconnu) | Aucune limite appliquée sur le poste | T |
| U4 | Réactiver un compte quota plein / dans la limite | Refusé / accepté | T |
| U5 | Modifier un compte déjà actif quota plein | Accepté (aucune place consommée) | T |
| U6 | Se désactiver soi-même en modifiant aussi son nom | Refus, **et le nom n'est pas modifié** (avant le 28/12, le nom ou le rôle étaient écrits avant le refus) | T |
| U7 | Changer l'email pour celui d'un autre compte, avec un nouveau mot de passe | « Un utilisateur avec cet email ou identifiant existe déjà », aucune écriture partielle (mise à jour en une transaction) | T |
| U8 | Le Cloud refuse le rattachement d'un membre (quota Cloud) | Motif lisible dans les erreurs de synchronisation (préfixe technique retiré) | Code |

## 2. Synchronisation Cloud

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| SY1 | Premier passage d'un poste : réservation de place (`claim_device_seat`) | Place réservée, poste « En attente » dans le Hub jusqu'à sa première synchronisation | SQL, É (Hub) |
| SY2 | Nouveau poste alors que le quota est atteint | Synchronisation refusée : « Quota de postes atteint (2/2)… Libérez un poste depuis le Hub » ; la connexion locale reste possible | SQL, Code |
| SY3 | Poste déjà enregistré quota plein | Synchronisation normale | SQL |
| SY4 | Base Cloud sans la migration des quotas | Réservation ignorée, synchronisation inchangée (compatibilité) | Code |
| SY5 | Version de l'application remontée au Hub | Version réelle (`FACTURIER_APP_VERSION` fournie par Electron), plus « 1.0.0 » codé en dur | Code |

## 3. Paramètres > Système > Sauvegardes et restauration (lot L6 de la mission 09)

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| R1 | Opérateur | La carte n'est pas affichée ; les actions refusent (« Seul un administrateur… ») | T (table des droits) |
| R2 | Liste des sauvegardes | Plus récentes d'abord, type (quotidienne, manuelle, avant restauration), taille | É |
| R3 | « Sauvegarder maintenant » | Sauvegarde vérifiée (intégrité et comptages), notification de chargement résolue en succès ou en échec, auditée | É |
| R4 | « Vérifier » une sauvegarde | Intégrité, schéma, nombre de factures, devis, clients et règlements, date du dernier document | É |
| R5 | Sauvegarde endommagée, d'une **autre organisation**, d'une version **plus récente**, ou **sans administrateur actif** (faite avant la configuration du poste) | Restauration refusée avec le motif | T |
| R6 | Sauvegarde d'une version antérieure | Acceptée, avec un avertissement : mise à niveau au redémarrage | T |
| R7 | Nom de fichier hors du dossier des sauvegardes (`../database.sqlite`) | Refusé | T |
| R8 | Confirmation sans saisir « RESTAURER » | Bouton désactivé ; l'action serveur refuse aussi | É, Code |
| R9 | Préparer la restauration | Copie de la sauvegarde mise à part, sauvegarde de sécurité de l'état courant, restauration en attente ; aucune sauvegarde existante supprimée | T, É |
| R10 | Deuxième demande alors qu'une restauration attend | Refusée | T |
| R11 | Annuler avant le redémarrage | Marqueur et copie retirés, audité | T |
| R12 | Redémarrage (Electron : « Redémarrer maintenant » ; hors Electron : fermer puis relancer) | Échange avant l'ouverture de la base, ancienne base conservée à côté (avec son journal WAL) ; « Sauvegarde restaurée » affiché et audité une seule fois dans la base restaurée | T, É (arrêt forcé du serveur compris) |
| R13 | Copie endommagée au démarrage | Base courante conservée, échec affiché (« vos données n'ont pas été modifiées ») | T |
| R14 | Poste rattaché au Cloud | Prévenu : les documents déjà synchronisés reviennent à la synchronisation suivante | Texte de la confirmation |

## 4. Exports, Copilot, écrans

| # | Scénario | Résultat attendu | Preuve |
|---|---|---|---|
| E1 | Export Excel (rapports, données) | Auteur « Facturier » et pied de page « Document généré automatiquement par Facturier » ; avant, le nom d'un autre client, « Global Maintenance », figurait dans les fichiers de toutes les organisations | Code |
| E2 | Paramètres de l'entreprise absents | Repli « Votre entreprise » (export, Copilot) au lieu de « Global Maintenance » | Code |
| E3 | Avoir en PDF / aperçu navigateur | WebAssembly de react-pdf chargé (`connect-src data:` ajouté à la politique de sécurité du contenu) | Code ; à vérifier dans l'application installée |
| E4 | Mouvement de stock | Fenêtre avec titre et description (avertissement Radix supprimé) | Code |
| E5 | Bouton de thème avant chargement | Nom accessible « Changer de thème », désactivé | Code |

## 5. Points de la mission 09 (§G et §H) : état au 28/12

| Point | État |
|---|---|
| L6 Restauration de sauvegarde | **Fait** (section 3) |
| L7 Fichiers orphelins `InvoiceFilters`, `QuoteFilters`, `printable-document`, fenêtres de suppression en double sous `components/features/`, relais `hooks/useAnimatedNumber` | **Supprimés** (aucun import, tests compris) |
| L7 `lib/services/ExportService.ts` | Conservé : utilisé par les pages Factures et Devis (marque corrigée) |
| L7 `lib/api/permissions.ts` | Conservé : encore utilisé par deux suites de tests ; à fusionner avec `lib/permissions.ts` dans un lot dédié |
| L7 `ROLES.OPERATOR` | Conservé : inoffensif (rôle absent du schéma), retrait à faire avec la fusion ci-dessus |
| Messages d'erreur en anglais des actions | Traduits à l'affichage par `toUserMessage` ; les tests s'appuient sur les messages bruts. Pas de changement. |
| Brouillons anciens FAC-064 / FAC-065 | Décision métier en attente (garder ou supprimer) |
| Polices dans la fenêtre PDF cachée | Repli sur Segoe UI si la police n'est pas chargée : à vérifier dans l'application installée |
| Signature de l'installateur, numéro de version | Hors code : à décider avant diffusion |
