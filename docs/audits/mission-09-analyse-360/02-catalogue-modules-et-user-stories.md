# Facturier desktop — catalogue des modules, fichiers et user stories

**Date** : 2026-11-30. **Périmètre** : l'application desktop (`apps/desktop`), dans l'état livré par l'installeur du 24/11/2026 à 15:35, après les lots 1 à 5 de la mission 09.

**Objet** : savoir, module par module, **où est le code**, **ce que l'application doit permettre** (user stories, avec le chemin réel dans l'écran), **quelles règles s'appliquent** et **dans quel état se trouve le module**. Le document se termine par ce qui reste à faire pour clore le cycle de développement et passer en production.

## Comment lire ce document

**Rôles**
- **Admin** : administrateur.
- **Opérateur** : rôle `user` dans le code.
- **Équipe** : les deux rôles.

**États**

| Symbole | Signification |
|---|---|
| ✅ | Conforme, corrigé et vérifié (tests et, quand c'est indiqué, application construite) |
| ⚠️ | Fonctionne, avec une limite connue |
| ⏳ | Travail prévu (lots L6 et L7) |
| 🔴 | Bloquant pour une mise en production propre |

**Chemins** : relatifs à `apps/desktop/`, sauf indication contraire.

**Architecture en une phrase.** Electron (`main.js`, `main/`) démarre un serveur Next.js autonome. L'interface (`app/`, `components/`) appelle des **actions serveur** (`app/actions/`), qui s'appuient sur des services et des dépôts (`lib/services/`, `lib/repositories/`) et sur une base SQLite locale (`lib/db.ts`, `lib/db/migrations/`). La synchronisation avec le Cloud (Supabase) est **désactivée par défaut**.

**Règle générale des droits**
- **L'équipe voit** tous les documents de l'organisation.
- **Chacun n'agit que sur les siens** ; l'administrateur agit sur tout.
- **Une table unique** fixe ces droits : `lib/permissions.ts`.
- **Décisions de l'utilisateur** : ADR-0093, 0094 et 0097.

---

## A. Socle et accès

### 1. Socle Electron (démarrage, fenêtres, système)

**Fichiers**
- **Processus principal** : `main.js`, `main/server.js` (serveur interne, contrôle de santé), `main/window.js` (splash, fenêtre principale, instance unique), `main/ipc.js` (canaux IPC : impression, PDF, dossiers, WhatsApp), `main/backup.js`, `main/secrets.js`, `main/logging.js`, `main/updater.js`.
- **Pont et types** : `preload.js`, `types/electron.d.ts`.
- **Splash** : `public/splash.html`.
- **Paquet** : `package.json` (bloc `build`, electron-builder), `next.config.mjs` (sortie `standalone`).

**User stories**
- En tant qu'**utilisateur**, je lance Facturier.
  - Un **splash** s'affiche pendant le démarrage du serveur interne, puis la fenêtre de connexion.
  - Un **second double-clic** remet au premier plan la fenêtre déjà ouverte, sans lancer de deuxième application.
- En tant qu'**utilisateur**, si le serveur interne ne démarre pas, je vois « Facturier ne peut pas démarrer… Aucune donnée n'a été ouverte », avec le chemin du journal.
- En tant qu'**administrateur**, je vérifie et j'installe une mise à jour depuis Paramètres > Système > « Vérifier maintenant ».

**Règles**
- Le serveur embarqué contient Next.js complet (M08-020).
- La fenêtre n'accepte que son propre serveur (M08-021).
- L'instance est unique et le splash s'affiche en production (ADR-0092).

**État**
- ✅ Démarrage, splash, instance unique, refus d'un serveur étranger.
- ⚠️ L'installeur n'est **pas signé** : Windows affiche un avertissement SmartScreen.

### 2. Serveur interne, base locale et sauvegardes

**Fichiers**
- **Base** : `lib/db.ts` (ouverture, migrations, délai de session), `lib/db/migrations/0001…0014` et `index.ts` (version actuelle : **14**), `lib/db/migrateLegacy.ts`.
- **Sauvegardes** : `lib/backup.ts`.
- **Démarrage et santé** : `app/api/health/route.ts`, `instrumentation.ts`, `instrumentation-node.ts`, `proxy.ts`.
- **Divers** : `lib/logger.ts`, `lib/env.ts`, `lib/device/deviceId.ts`.

**User stories**
- En tant que **gérant**, mes données restent sur mon poste, dans `%APPDATA%\Facturier\data\database.sqlite`.
- En tant que **gérant**, chaque mise à jour de la structure de la base est précédée d'une sauvegarde automatique.
- En tant que **gérant**, une sauvegarde quotidienne vérifiée est faite dans `%APPDATA%\Facturier\backups`.
- En tant que **gérant**, je **restaure** une sauvegarde depuis l'application après un incident. ⏳ **Pas encore possible** (lot L6).

**État**
- ✅ Migrations versionnées et sauvegardes.
- 🔴 **Aucune restauration** depuis l'application : constat C6, lot L6.

### 3. Installation (premier démarrage)

**Fichiers**
- **Écrans** : `app/setup/page.tsx`, `setup-client.tsx`, `hooks/useSetupWizard.ts`, `components/Step*.tsx` (Identité, Entreprise, Facturation, Banque, Sécurité, Admin), `SetupLeftPanel.tsx`.
- **Serveur** : `app/actions/setup.actions.ts`, `lib/services/SetupService.ts`, `lib/repositories/SettingsRepository.ts`.
- **Rattachement Cloud** : `lib/services/EnrollmentService.ts`.

**User stories**
- En tant que **gérant**, au premier lancement, je suis guidé en 6 étapes :
  - identité et entreprise (nom, logo, NIF, RCCM, adresse) ;
  - facturation (taux de TVA, de TPS et de CSS, préfixes, code entreprise, mentions) ;
  - banque ;
  - sécurité (délai d'inactivité) ;
  - premier compte administrateur.
- En tant que **gérant**, une fois l'installation faite, je n'y reviens plus : l'adresse `/setup` renvoie vers la connexion.

**Règles**
- Les pages sont lues à chaque requête, jamais figées à la construction (M08-023).
- Aucun compte Cloud n'est créé si la synchronisation est désactivée (ADR-0092).

**État**
- ✅ Poste seul.
- ⚠️ Le **rattachement d'un second poste** à une organisation existante n'a pas d'écran (`enrollExistingTenant`) : le multi-postes n'est pas accessible.

### 4. Connexion, session et inactivité

**Fichiers**
- **Écrans** : `app/login/page.tsx`, `login-client.tsx`, `components/auth/session-idle-guard.tsx`, `components/auth/force-password-change-dialog.tsx`.
- **Serveur** : `app/actions/auth.actions.ts`, `lib/api/auth.ts` (signature et lecture de session), `lib/api/session-activity.ts`, `lib/auth/supabaseSession.ts` (Cloud, seulement si activé), `lib/crypto/secretStore.ts`.

**User stories**
- En tant qu'**utilisateur**, je me connecte avec mon identifiant ou mon e-mail et mon mot de passe. Après plusieurs échecs, mon compte est bloqué temporairement.
- En tant qu'**utilisateur à qui l'administrateur a donné un mot de passe provisoire**, je dois le changer à la première connexion.
- En tant qu'**utilisateur**, si je n'utilise plus le clavier ni la souris pendant le délai réglé (60 min par défaut), ma session se ferme. À la reconnexion, je vois « Votre session a été fermée après une période d'inactivité ».
- En tant qu'**administrateur**, je règle ce délai (15 min, 30 min, 60 min, 4 h ou jamais) dans Paramètres > Sécurité.

**Règles**
- Seule une activité réelle prolonge la session : les tâches de fond ne la prolongent pas.
- La session dure au plus 7 jours.
- Le rôle n'est jamais déduit de l'adresse e-mail (ADR-0093).

**État**
- ✅ Connexion et inactivité.
- ⚠️ Le « mot de passe oublié » par e-mail passe par le Cloud : il est indisponible si la synchronisation est désactivée, et l'écran le dit.

### 5. Coquille, navigation et recherche

**Fichiers**
- **Coquille** : `app/page.tsx`, `app/layout.tsx`, `components/pages/protected-app-shell.tsx`, `components/providers.tsx`, `components/error-boundary.tsx`.
- **Navigation** : `components/layout/navigation.tsx` (menu et badges), `components/layout/topbar.tsx` (barre du haut, cloche, profil, déconnexion), `components/layout/command-menu.tsx` et `lib/command-navigation.ts` (palette Ctrl+K).
- **Divers** : `components/theme-toggle.tsx`, `components/layout/announcement-banner.tsx`.
- **Chargement des données** : `components/data-sync.tsx`, `app/actions/dashboard.actions.ts` (`getInitialAppBootstrap`), magasin de données `lib/store.ts` et `lib/store/slices/*`.

**User stories**
- En tant qu'**utilisateur**, je navigue par le menu de gauche : Tableau de bord, Livre des comptes, Factures, Devis, Avoirs, Clients, Services, Gestion de stock, Paramètres.
  - L'administrateur voit en plus **Utilisateurs** et **Journal d'audit**.
  - Les badges indiquent les factures à encaisser, les devis en cours, les avoirs à rembourser et les alertes de stock.
- En tant qu'**utilisateur**, je crée une facture ou un devis depuis les boutons « Nouvelle facture » et « Nouveau devis », en haut à gauche.
- En tant qu'**utilisateur**, j'ouvre la recherche (« Rechercher… », Ctrl+K) pour aller directement à un module ou à un document.
- En tant qu'**utilisateur**, je bascule entre thème clair et sombre, et je me déconnecte.

**État** : ✅

---

## B. Pilotage

### 6. Tableau de bord

**Fichiers**
- **Écrans** : `components/pages/dashboard.tsx`, `components/dashboard/admin.tsx` (administrateur), `user.tsx` (opérateur), `DashboardRevenueChart.tsx`, `DashboardActivityTimeline.tsx`, `skeleton.tsx`.
- **Serveur** : `app/actions/dashboard.actions.ts`, `lib/repositories/MetricsRepository.ts`.

**User stories**
- En tant qu'**administrateur**, je vois en un coup d'œil :
  - le « CA Encaissé » (paiements, TTC) ;
  - le reste à encaisser, le retard, les devis en cours, le stock critique ;
  - la courbe des entrées et des sorties, les meilleurs clients, la performance de chaque opérateur ;
  - et je filtre par période.
- En tant qu'**opérateur**, je vois **mes propres** chiffres.

**Règles**
- Le retard se calcule à partir de l'échéance, à la date locale (ADR-0096).
- Les factures annulées sont exclues du classement des clients (ADR-0096).

**État**
- ✅
- ⚠️ Le « CA Encaissé » est en **TTC** : il comprend les taxes. Il faudrait afficher aussi le hors taxes, ou le renommer « Encaissements TTC ».

### 7. Notifications

**Fichiers** : `components/pages/notifications.tsx` (centre de notifications), `components/layout/topbar.tsx` (cloche), `lib/utils/counters.ts`, `lib/store/slices/settingsSlice.ts` (état « lu »).

**User stories**
- En tant qu'**utilisateur**, la cloche m'alerte, et je retrouve les mêmes alertes dans le centre de notifications, filtrées par catégorie :
  - les factures **en retard** ;
  - les **ruptures** et **seuils** de stock ;
  - les **avoirs à rembourser**, c'est-à-dire seulement ceux qui portent un trop-perçu réel.
- En tant qu'**utilisateur**, je marque des notifications comme lues. Ce que je lis ne disparaît pas pour mes collègues du même poste.

**État** : ✅ (ADR-0093 et ADR-0097)

### 8. Livre des comptes (trésorerie)

**Fichiers**
- **Écrans** : `components/pages/ledger.tsx`, `components/pages/ledger/LedgerEntryDialog.tsx` (saisie), `LedgerEntryDetailsDialog.tsx`, `LedgerKPIs.tsx`.
- **Serveur** : `app/actions/ledger.actions.ts`, `lib/repositories/LedgerRepository.ts`.

**User stories**
- En tant qu'**utilisateur**, je consulte toutes les entrées et sorties d'argent par période et par catégorie, avec leurs indicateurs, leur auteur (« Saisi par ») et leur détail.
- En tant qu'**utilisateur**, je saisis une **dépense** ou une **recette** manuelle : date, catégorie (liste personnalisable), montant, mode, contrepartie, justificatif (photo).
- En tant qu'**opérateur**, je supprime **ma** saisie manuelle erronée. L'administrateur peut supprimer toute saisie manuelle.
- Les écritures **automatiques** ne se suppriment pas à la main :
  - « Ventes & Facturation », à chaque encaissement ;
  - « Remboursement Avoir Client », à chaque remboursement.

  Elles disparaissent seulement par l'annulation du paiement concerné (module 12).

**État**
- ✅ Règles et traçabilité.
- ⚠️ Le livre **n'est pas synchronisé** avec le Cloud : il n'existe que sur le poste.

### 9. Journal d'audit

**Fichiers**
- **Écran** : `components/pages/audit-logs.tsx`.
- **Serveur** : `app/actions/audit.actions.ts`, `lib/api/audit.ts` (`logAudit`), `lib/utils/auditFormatter.ts`.

**User stories**
- En tant qu'**administrateur**, je retrouve qui a fait quoi et quand :
  - connexions et déconnexions, y compris pour inactivité ;
  - création, modification, annulation et suppression de documents ;
  - paiements et annulations de paiement, avec leur motif ;
  - avoirs et remboursements ;
  - mouvements de stock ;
  - saisies au livre ;
  - partages de documents ;
  - changements de statut des devis ;
  - réglages (Cloud, paramètres).

  Je filtre par action, par type d'élément et par texte.

**État**
- ✅
- ⚠️ Les synchronisations Cloud ne sont pas tracées.

---

## C. Cycle commercial

### 10. Devis

**Fichiers**
- **Écrans** : `components/pages/quotes.tsx` (liste, filtres, actions), `components/pages/quotes/QuoteViews.tsx` (tableau, cartes, liste, menu d'actions), `QuoteDetailsDialog.tsx`, `QuoteDeleteDialog.tsx`, `components/pages/quote-editor.tsx` et `components/editor/*` (en-tête, client, lignes, notes, récapitulatif fiscal).
- **Serveur** : `app/actions/quote.actions.ts`, `lib/services/QuoteService.ts` (conversion, duplication), `lib/repositories/QuoteRepository.ts`, `lib/api/quote-logic.ts` (transitions), `lib/utils/quote-validity.ts` (validité).

**User stories**
- En tant qu'**utilisateur**, je rédige un devis : client actif, lignes du catalogue ou lignes libres, remise, taxes (TVA, CSS et TPS cochables), objet, date de validité, notes.
  - **« Enregistrer Brouillon »** enregistre un brouillon, visible dans la liste ; il n'est ni envoyable ni convertible.
  - **« Enregistrer le Devis »** le passe « En attente ».
- En tant qu'**auteur du devis** ou **administrateur**, depuis le menu ⋮ d'un devis :
  - je le **modifie** ;
  - je le **marque comme envoyé**, puis éventuellement **refusé** ;
  - je le **convertis en facture**.
- En tant qu'**utilisateur**, je consulte, je prévisualise (A4), je télécharge en PDF et je partage n'importe quel devis de l'équipe.
- En tant qu'**administrateur**, je supprime un devis non converti.

**Règles**
- **Validité** : un devis est valable **jusqu'à la fin du jour** de sa date de validité, puis « Expiré ». Un devis refusé ou brouillon garde son statut.
- **Client inactif** : refusé.
- **Conversion** : mêmes contrôles que l'éditeur de facture (client actif, stock suffisant), aucune erreur de stock ignorée.

**État**
- ✅ (ADR-0096 et ADR-0097)
- ⏳ La **duplication** d'un devis existe côté serveur, mais aucun écran ne l'appelle (lot L7 : l'exposer ou la retirer).

### 11. Factures

**Fichiers**
- **Écrans** : `components/pages/invoices.tsx`, `components/pages/invoices/InvoiceViews.tsx` (menu d'actions), `InvoiceFilterBar.tsx`, `InvoiceDetailsDialog.tsx` (fiche, paiements, annulation de paiement), `InvoiceCancelDialog.tsx`, `InvoiceDeleteDialog.tsx`, `PaymentDialog.tsx`, `components/pages/invoice-editor.tsx` et `components/editor/*`.
- **Serveur** : `app/actions/invoice.actions.ts`, `lib/services/InvoiceService.ts` (création, émission, stock, garde chronologique), `lib/repositories/InvoiceRepository.ts`, `lib/api/invoice-logic.ts` (statut calculé), `lib/api/numbering.ts`.

**User stories**
- En tant qu'**utilisateur**, je prépare une facture.
  - **« Enregistrer Brouillon »** donne une référence provisoire `BRO-…`, sans numéro et sans toucher au stock.
  - **« Générer la Facture »** émet la facture : elle reçoit son **numéro définitif** (`FAC-069/GM/2026`) et le stock des articles suivis est déduit.
- En tant qu'**auteur d'un brouillon** ou **administrateur**, je le modifie, je le valide ou je le supprime.
- En tant qu'**utilisateur**, je consulte toutes les factures de l'équipe, je filtre par statut (dont « En retard »), par année et par texte, je prévisualise, j'imprime, je télécharge en PDF et je partage.
- En tant qu'**administrateur**, j'**annule** une facture émise sans paiement : un avoir neutralise le reste dû, le stock déduit est réintégré, et le devis d'origine redevient « En attente », ce que la fenêtre annonce.

**Règles**
- **Numérotation** : continue et chronologique. L'année du numéro est celle de la date de la facture. Une facture ne peut être datée ni dans le futur, ni avant la dernière facture émise (ADR-0095).
- **Facture émise** : elle ne se modifie plus.

**État**
- ✅
- ⚠️ Deux anciens brouillons de la base installée, **FAC-064 et FAC-065**, détiennent déjà un numéro : **décision à prendre** (les émettre ou les supprimer).

### 12. Paiements (encaissements)

**Fichiers**
- **Écrans** : `components/pages/invoices/PaymentDialog.tsx`, `InvoiceDetailsDialog.tsx`, `components/pages/clients/ClientDetailsDialog.tsx` (historique d'un client).
- **Serveur** : `app/actions/payment.actions.ts`, `lib/repositories/PaymentRepository.ts`.

**User stories**
- En tant qu'**utilisateur de l'équipe**, j'encaisse tout ou partie de **n'importe quelle** facture émise, par le menu ⋮ > « Enregistrer un règlement » : espèces, virement, chèque, Airtel Money ou Moov Money.
  - Le montant est plafonné au reste dû, avoirs déduits.
  - L'encaissement crée automatiquement l'écriture au livre et met à jour le statut de la facture.
- En tant qu'**administrateur**, j'**annule un paiement erroné** depuis la fiche de la facture : « Annuler », puis un **motif obligatoire**.
  - Le paiement et son écriture au livre sont annulés, et le statut de la facture est recalculé.
  - L'annulation est refusée si un remboursement en dépendait.
- En tant qu'**utilisateur**, je consulte l'historique des paiements d'un client depuis sa fiche.

**État**
- ✅ (ADR-0094)
- ⚠️ La référence générée (`REG-…`) repose sur un tirage aléatoire de 4 chiffres : son unicité n'est pas garantie.

### 13. Avoirs et remboursements

**Fichiers**
- **Écrans** : `components/pages/credit-notes.tsx`, `components/features/credit-notes/CreateCreditNoteModal.tsx`, `CreditNoteFormBody.tsx`, `CreditNoteViews.tsx`, `CreditNoteDetailsDialog.tsx`, `CreditNoteSuccessView.tsx`.
- **Serveur** : `app/actions/credit-note.actions.ts`, `lib/services/CreditNoteService.ts`.

**User stories**
- En tant qu'**auteur de la facture** ou **administrateur**, j'émets un avoir partiel ou total, pour un retour de marchandise (le stock est réintégré) ou un geste commercial.
  - Le cumul des avoirs ne peut pas dépasser la facture.
  - Aucun avoir n'est possible sur un brouillon ou sur une facture annulée.
- En tant qu'**administrateur**, je **rembourse** un avoir **seulement si le client a payé plus que le net dû**. Le montant est plafonné au trop-perçu, et une écriture de sortie est créée au livre. Sinon, l'avoir est « Imputé sur facture » et rien ne sort de la caisse.
- En tant qu'**administrateur**, la suppression d'un avoir retire le stock qu'il avait réintégré, ou est refusée si ce stock a déjà été revendu (action sans écran).

**État** : ✅ (ADR-0093 et M08-016)

### 14. Documents : aperçu A4, impression, PDF

**Fichiers**
- **Composants** : `components/document-a4.tsx`, `components/features/document-a4/A4Header.tsx`, `A4FiscalSummary.tsx`, `A4Footer.tsx`, `components/fullscreen-document-viewer.tsx`, `components/pdf-document.tsx`, `components/pdf/pdf-styles.ts`.
- **Impression** : `lib/electron-print.ts`, `main/ipc.js` (`print-to-pdf`, `print-document`, `export-pdf`).
- **Fiscalité** : `lib/utils/amount-in-words.ts` (montant en lettres), `lib/fiscal/index.ts` et `packages/database/src/fiscal` (moteur fiscal).

**User stories**
- En tant qu'**utilisateur**, j'ouvre l'aperçu A4 d'un devis, d'une facture ou d'un avoir, à l'identité de l'entreprise : logo, mentions, banque, décomposition des taxes, montant en lettres. Je l'imprime ou je l'enregistre en PDF.

**État** : ✅

### 15. Partage (e-mail, WhatsApp)

**Fichiers**
- **Écran** : `components/features/share/ShareDocumentModal.tsx`.
- **Serveur** : `app/actions/share.actions.ts`, `lib/services/ShareService.ts`, `lib/services/SmtpMailer.ts`.

**User stories**
- En tant qu'**utilisateur**, j'envoie un document par e-mail, avec le PDF joint, par la messagerie de l'entreprise (SMTP), ou je l'ouvre dans WhatsApp. Chaque partage est inscrit au journal d'audit.
- En tant qu'**administrateur**, je règle et je teste la messagerie SMTP dans Paramètres > Entreprise.

**État**
- ✅
- *Rectification de l'analyse du 24/11 : les partages sont bien tracés au journal d'audit.*

### 16. Exports Excel

**Fichiers**
- **Écran** : `components/features/export/DataExportModal.tsx`.
- **Mise en forme** : `lib/utils/excel-export.ts`, `lib/services/excel-styles.ts`.
- **Code mort** : `lib/services/ExportService.ts` (voir §G).

**User stories**
- En tant qu'**utilisateur**, j'exporte la liste des factures, des devis, des avoirs ou des clients vers Excel (bouton « Export Excel »), avec des filtres par statut et par période, à l'en-tête de mon entreprise.

**État**
- ✅
- ⏳ Le code mort marqué « GLOBAL MAINTENANCE » est à supprimer (lot L7).

---

## D. Référentiels

### 17. Clients

**Fichiers**
- **Écrans** : `components/pages/clients.tsx`, `components/pages/clients/ClientViews.tsx`, `ClientFormDialog.tsx`, `ClientDetailsDialog.tsx` (chiffre d'affaires, historique des paiements), `ClientDeleteDialog.tsx`.
- **Serveur** : `app/actions/client.actions.ts`.

**User stories**
- En tant qu'**utilisateur**, je crée une fiche client : nom unique, téléphone, e-mail, adresse, NIF, RCCM, statut. Elle apparaît **tout de suite** à sa place dans la liste.
- En tant qu'**utilisateur**, je modifie une fiche. Seuls les champs que je change sont modifiés, et le nom doit rester unique.
- En tant qu'**utilisateur**, je passe un client en **inactif**. Il ne peut plus recevoir de devis ni de facture.
- En tant qu'**administrateur**, je supprime un client sans facture impayée. Son historique reste sur ses documents.

**État** : ✅ (M08-007, M08-008 et M08-024)

### 18. Catalogue (services et articles)

**Fichiers**
- **Écrans** : `components/pages/services.tsx`, `components/pages/services/ServiceViews.tsx`, `ServiceFormDialog.tsx`, `ServiceDetailsDialog.tsx`, `ServiceDeleteDialog.tsx`, `components/editor/EditorItemsTable.tsx` (choix dans un document).
- **Serveur** : `app/actions/service.actions.ts`.

**User stories**
- En tant qu'**administrateur**, je tiens le catalogue : prestations (sans stock) et articles (stock suivi, nom de stock, stock initial, seuil d'alerte, unité), avec catégorie et prix. Un nouvel élément apparaît tout de suite dans la liste.
- En tant qu'**opérateur**, je choisis dans le catalogue en rédigeant un document. Je ne crée ni ne modifie d'élément du catalogue : le bouton « Nouveau service » n'apparaît pas pour moi.

**État** : ✅ (lot 4 et M08-024)

### 19. Stock

**Fichiers**
- **Écrans** : `components/pages/stock.tsx`, `components/pages/stock/StockMovementDialog.tsx` (entrée et sortie), `StockHistoryDialog.tsx`.
- **Serveur** : `app/actions/stock.actions.ts`, `lib/repositories/StockRepository.ts`.

**User stories**
- En tant qu'**utilisateur**, je vois le stock de chaque article suivi, ses alertes (rupture, seuil) et **son propre** historique, avec l'auteur de chaque mouvement.
- En tant qu'**utilisateur**, je saisis une **entrée** (livraison) ou une **sortie** (casse, perte), avec un motif. Le mouvement est tracé à mon nom.
- Les mouvements **documentaires** sont automatiques :
  - déduction à l'émission d'une facture ;
  - réintégration par un avoir ;
  - ressortie à la suppression d'un avoir.

**Règles**
- Le stock ne peut pas devenir négatif.
- Aucun mouvement manuel n'est possible sur un article supprimé.

**État**
- ✅ (missions 08 et 09)
- ⚠️ Le stock **n'est pas synchronisé** avec le Cloud.

### 20. Listes personnalisables

**Fichiers**
- **Composant** : `components/features/common/EditableSelect.tsx`, utilisé dans le livre (catégories), les paiements, les avoirs et le catalogue.
- **Serveur** : `app/actions/custom-options.actions.ts`.

**User stories**
- En tant qu'**utilisateur**, j'ajoute ou je retire une valeur dans une liste déroulante (catégorie de dépense, motif d'avoir, mode de paiement…), sans passer par un développeur.

**État**
- ✅
- ⚠️ Ces listes ne sont pas synchronisées avec le Cloud, et leurs modifications ne sont pas tracées au journal d'audit.

---

## E. Administration

### 21. Utilisateurs et rôles

**Fichiers**
- **Écrans** : `components/pages/users.tsx`, `components/pages/users/UserTableRow.tsx`, `UserModals.tsx`, `components/pages/user-editor.tsx`, `components/editor/UserRoleSelector.tsx`, `UserSummaryCard.tsx`, `PasswordStrengthIndicator.tsx`.
- **Serveur** : `app/actions/user.actions.ts`, `lib/repositories/UserRepository.ts`, `lib/sync/cloudMembers.ts` (seulement avec le Cloud).

**User stories**
- En tant qu'**administrateur**, je crée un compte : nom, identifiant, e-mail, téléphone, rôle, mot de passe généré, changement obligatoire à la première connexion.
- En tant qu'**administrateur**, je modifie le rôle, je **suspends** puis je réactive un compte, je réinitialise un mot de passe, ou je **retire** un compte (désactivation : l'historique est conservé).
- Je ne peux ni me supprimer, ni me rétrograder, ni retirer le dernier administrateur actif.

**État** : ✅

### 22. Paramètres

**Fichiers**
- **Écran** : `components/pages/settings.tsx`.
- **Onglets** : `components/features/settings/CompanySettingsTab.tsx` (entreprise et messagerie SMTP), `BillingSettingsTab.tsx`, `BankSettingsTab.tsx`, `SecuritySettingsTab.tsx`, `CloudSyncSettingsCard.tsx` et `UpdateManager.tsx` (onglet Système).
- **Serveur** : `app/actions/settings.actions.ts`, `lib/repositories/SettingsRepository.ts`, `lib/api/logo-storage.ts`, `lib/constants/company*.ts`.

**User stories**
- En tant qu'**administrateur**, je règle :
  - l'**entreprise** (identité, logo, NIF, RCCM, messagerie) ;
  - la **facturation** (taux de TVA, de TPS et de CSS, préfixes, code, mentions légales) ;
  - la **banque** ;
  - la **sécurité** (délai d'inactivité) ;
  - le **système** (synchronisation Cloud, mises à jour).
- En tant qu'**opérateur**, je consulte les paramètres en lecture seule.

**État**
- ✅
- ⚠️ Les taxes cochées par défaut dans les éditeurs (TVA et CSS oui, TPS non) sont **fixes**. Un réglage serait utile aux entreprises soumises à la TPS (lot L7).

### 23. Synchronisation Cloud

**Fichiers**
- **Réglage** : `lib/cloud/cloudSyncPreference.ts`, `app/actions/cloud-preference.actions.ts`.
- **Synchronisation** : `app/actions/sync.actions.ts`, `lib/sync/CloudSyncService.ts`, `localSchema.ts`, `sync-types.ts`, `TelemetryReporter.ts`, `components/cloud-sync-runner.tsx`.

**User stories**
- En tant qu'**administrateur**, j'active ou je désactive la synchronisation **pour ce poste**, dans Paramètres > Système. Désactivée, valeur par défaut, l'application ne contacte jamais le Cloud. Activée, mes documents sont synchronisés toutes les 5 minutes, après ma reconnexion.

**État**
- ✅ Option (ADR-0092).
- ⚠️ Le livre, le stock, la numérotation et les listes personnalisables **ne sont pas synchronisés**. Le mode multi-postes n'est donc pas prêt.

### 24. Licence et annonces du Hub

**Fichiers**
- **Serveur** : `lib/api/license.ts`, `lib/api/hub-cache.ts`, `app/actions/hub.actions.ts`.
- **Écran** : `components/layout/announcement-banner.tsx`.

**User stories**
- En tant qu'**utilisateur**, je vois une bannière quand l'éditeur publie une annonce (reçue lors d'une synchronisation).
- En tant qu'**organisation dont la licence a expiré ou est suspendue**, je passe en lecture seule pour la création de factures, de devis et d'avoirs.

**État**
- ⚠️ Ces fonctions dépendent du Cloud. Sans synchronisation, la licence reste « active » par défaut.
- ⚠️ La lecture seule ne couvre pas les clients, le catalogue, les paiements ni le livre (constat R03 de la mission 08).

### 25. Copilot IA

**Fichiers**
- **Écran** : `components/ai/FacturierCopilotDrawer.tsx` (Ctrl+J).
- **Serveur** : `app/actions/ai-copilot.actions.ts`.

**User stories prévues**
- En tant qu'**utilisateur**, je pose une question sur mon activité, ou je fais préremplir un document.

**État**
- ⏳ **Aucune clé d'IA dans l'installeur** : le module est affiché mais sans service réel.
- ⚠️ S'il est activé, des données partent vers un service externe (Gemini ou OpenAI), ce que l'option Cloud ne couvre pas.
- **Décision à prendre au lot L7** : l'activer explicitement par l'administrateur, avec un avertissement, ou le masquer.

---

## F. Couches transverses

| Couche | Fichiers | Rôle |
|---|---|---|
| Droits | `lib/permissions.ts` | Table unique des droits, pour l'écran et le serveur |
| Organisation | `lib/api/tenant.ts` | Isolation des données par organisation |
| Numérotation | `lib/api/numbering.ts` | Numéros `FAC-001/CODE/AAAA`, références provisoires `BRO-…` |
| Statuts | `lib/constants.ts`, `lib/api/invoice-logic.ts`, `lib/api/quote-logic.ts`, `lib/utils/quote-validity.ts`, `lib/utils/counters.ts` | Statuts canoniques, calcul du statut des factures, transitions et validité des devis, prédicats d'écran |
| Calculs | `lib/math-logic.ts`, `lib/fiscal/index.ts`, `packages/database/src/fiscal` | Totaux et taxes (moteur fiscal unique) |
| Validation | `lib/validations.ts` | Schémas des données reçues par le serveur |
| Messages | `lib/utils/action-error.ts` | Affichage des refus du serveur (`toUserMessage`) |
| Ergonomie | `hooks/use-reveal-created.ts`, `use-keyboard-shortcuts.ts`, `use-unsaved-changes-guard.ts`, `lib/hooks/use-debounced-value.ts` | Révéler l'élément créé, raccourcis, garde de sortie sans enregistrer, recherche temporisée |
| Composants partagés | `packages/ui` | Boutons, dialogues, badges de statut… |
| Types partagés | `packages/database/src/types` | Types communs (statuts…) |

---

## G. Éléments à nettoyer (lot L7)

| Élément | Raison |
|---|---|
| `lib/services/ExportService.ts` | Code mort (importé, jamais appelé), en-têtes « GLOBAL MAINTENANCE » en dur |
| `lib/api/permissions.ts` | Code mort (aucun import), reste de l'ancienne architecture par routes d'API |
| `components/features/invoices/InvoiceFilters.tsx`, `components/features/quotes/QuoteFilters.tsx`, `components/printable-document.tsx` | Composants orphelins |
| `hooks/useAnimatedNumber.ts` et `lib/hooks/useAnimatedNumber.ts` | Doublon |
| `components/features/invoices/InvoiceDeleteDialog.tsx` et `components/pages/invoices/InvoiceDeleteDialog.tsx`, ainsi que `features/quotes/QuoteDeleteDialog.tsx` et `pages/quotes/QuoteDeleteDialog.tsx` | Doubles versions à vérifier, pour n'en garder qu'une |
| `ROLES.OPERATOR`, `PAYMENT_METHODS`, `computeQuoteStatus` (règle des 30 jours) | Constantes et fonction mortes |
| Lectures tolérantes des anciens statuts (`OVERDUE`, `PENDING`, `SENT`…) dans les filtres et le Copilot | Sans effet depuis la migration 0014 |
| « Global Maintenance » en repli (Copilot, exports) | Nom d'un client dans un produit générique |
| Alias `executeCopilotQueryAction` | Fait échouer un test d'audit continu |
| Taxes par défaut fixes dans les éditeurs | À rendre réglables |
| Duplication de devis sans écran | À exposer ou à retirer |

---

## H. Chemin vers la production

### H.1 Développement restant

1. 🔴 **L6, restauration d'une sauvegarde** : écran administrateur, avec sauvegarde de l'état actuel, contrôle d'intégrité et redémarrage.
2. ⏳ **L7, nettoyage** : voir §G, avec la décision sur le Copilot.
3. 🔴 **Mise à jour de sécurité de Next.js 16.4.3** : une vulnérabilité connue est signalée à chaque construction. À faire, puis tester et reconstruire.
4. 🔴 **Failles de sécurité multi-tenant ouvertes** : 25 tests volontairement rouges, constats F1 à F6 :
   - rôle transmis par le navigateur lors de la connexion Cloud ;
   - accès du Copilot sans session ;
   - filtres d'organisation permissifs.

   Leur gravité dépend de l'usage du Cloud et du multi-postes. Sur un poste seul, Cloud désactivé, l'exposition est réduite.
5. ⚠️ **Décisions sur les données** :
   - les anciens brouillons FAC-064 et FAC-065 ;
   - les remboursements faits avant ADR-0093, à examiner dans le livre.

### H.2 Mise en production

1. **Code** : rien n'est commité. Il faut :
   - relire les changements des missions 08 et 09 ;
   - régler le cas de la copie de travail, qui contient aussi vos propres modifications non commitées (par exemple `sessionTimeout ≥ 0` dans `lib/validations.ts`) ;
   - commiter sur une branche, ouvrir une demande de fusion, faire passer l'intégration continue.
2. **Tests** :
   - aujourd'hui, environ 40 fichiers de tests (intégration, Playwright, performance) ne sont pas exécutés par la configuration par défaut ;
   - certains sont périmés (`tests/integration/setup-onboarding.test.ts`).

   Il faut les remettre en état, ou les retirer, et les faire passer en intégration continue.
3. **Installeur** : signature de code, pour éviter l'avertissement SmartScreen ; numéro de version (encore 1.0.0) ; publication des mises à jour (`main/updater.js`).
4. **Exploitation** : procédure de sauvegarde et de restauration (après L6), emplacement des données (`%APPDATA%\Facturier`), journal `main.log`.
5. **Documentation** : mettre le rapport V8 et le discours de soutenance à jour avec les règles décidées en novembre. Ils décrivent encore d'anciennes règles, par exemple l'opérateur limité à ses propres documents.
