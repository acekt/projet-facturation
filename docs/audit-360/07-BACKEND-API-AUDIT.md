# 07 — Backend, services et API

> **Audit statique du monorepo, 30/11/2026.** Ce n'est ni une recette, ni un audit de production. Les légendes sont celles de [01](01-PROJECT-OVERVIEW.md).

## 1. Nature du « backend » desktop

Le desktop **n'expose pas d'API REST**. Son backend est constitué de :

- **20 fichiers de Server Actions** (`apps/desktop/app/actions/*.actions.ts`), soit 74 fonctions exportées, appelées par l'interface en POST HTTP sur le serveur local ;
- **une seule route HTTP**, `GET /api/health`, qui sert au contrôle de démarrage ;
- **14 canaux IPC Electron** pour les fonctions système (voir [03](03-TECHNICAL-ARCHITECTURE.md) §1).

Le Hub web suit le même modèle : Server Actions et Server Components, sans route API métier.

## 2. Inventaire des Server Actions desktop

Les colonnes de contrôle donnent le nombre d'occurrences dans le fichier :
- **Session** : appels à `getSession()` ;
- **Droits** : contrôle explicite du rôle ou de `Permissions.*` ;
- **Audit** : appels à `logAudit` ou insertion dans `audit_logs` ;
- **Validation** : validation zod.

Ces comptages indiquent la **présence** d'un contrôle, pas sa justesse fonction par fonction.

| Fichier | Origine | Fonctions exportées | Session | Droits | Audit | Validation |
|---|---|---|---:|---:|---:|---:|
| `auth.actions.ts` | LOCAL-MODIFIÉ | loginUser, touchSessionActivity, logoutUser, getMe, changeOwnPassword, **syncSupabaseSession** | 4 | 0 | 14 | 2 |
| `setup.actions.ts` | LOCAL-MODIFIÉ | setupApp (refusée si l'application est déjà initialisée, l.22), **enrollExistingTenant** (sans appelant dans l'interface) | 0 | 0 | 3 | 1 |
| `client.actions.ts` | LOCAL-MODIFIÉ | getClients, getClientById, createClient, updateClient, deleteClient | 5 | 3 | 4 | 2 |
| `service.actions.ts` | LOCAL-MODIFIÉ | getServices, getServiceById, createService, updateService, deleteService | 5 | 3 | 4 | 2 |
| `stock.actions.ts` | LOCAL-MODIFIÉ | getStockCatalog, getStockMovements, getLowStockAlerts, recordStockMovement | 4 | 1 | 2 | 0 |
| `quote.actions.ts` | LOCAL-MODIFIÉ | getQuotes, getQuoteById, createQuote, updateQuote, deleteQuote, updateQuoteStatus, convertQuoteToInvoice | 7 | 1 | 5 | 4 |
| `invoice.actions.ts` | LOCAL-MODIFIÉ | getInvoices, getInvoiceById, createInvoice, updateInvoice, deleteInvoice | 5 | 2 | 4 | 4 |
| `payment.actions.ts` | LOCAL-MODIFIÉ | getPayments, createPayment, deletePayment, getClientPaymentHistory, getInvoicePaymentHistory | 5 | 2 | 3 | 1 |
| `credit-note.actions.ts` | LOCAL-MODIFIÉ | getCreditNotes, getCreditNoteById, createCreditNote, deleteCreditNote, refundCreditNoteAction | 5 | 6 | 4 | 2 |
| `ledger.actions.ts` | LOCAL-MODIFIÉ | getLedgerEntriesAction, getLedgerProofImageAction, getLedgerSummaryAction, getLedgerViewDataAction, createLedgerEntryAction, deleteLedgerEntryAction | 6 | 3 | 2 | 1 |
| `dashboard.actions.ts` | LOCAL-MODIFIÉ | getDashboardMetrics, getInitialAppBootstrap | 2 | 3 | 0 | 2 |
| `audit.actions.ts` | LOCAL-MODIFIÉ | getAuditLogs, getPaginatedAuditLogs | 2 | 2 | 0 | 0 |
| `user.actions.ts` | LOCAL-MODIFIÉ | getUsers, createUser, updateUser, deleteUser | 4 | 4 | 4 | 2 |
| `settings.actions.ts` | HEAD | getSettings, updateSettings | 2 | 2 | 2 | 1 |
| `share.actions.ts` | LOCAL-MODIFIÉ | logDocumentShareAction, testSmtpConnectionAction, sendDocumentEmailInAppAction | 3 | 1 | 2 insertions directes dans `audit_logs` (l.50, 209) | 2 |
| `custom-options.actions.ts` | HEAD | getCustomSelectOptionsAction, addCustomSelectOptionAction, removeCustomSelectOptionAction | 3 | **0** | **0** | 1 |
| `cloud-preference.actions.ts` | NON-SUIVI | getCloudSyncPreference, setCloudSyncPreference | 1 | 1 | 2 | 0 |
| `sync.actions.ts` | LOCAL-MODIFIÉ | runCloudSync | 1 | 0 | 0 | 0 |
| `hub.actions.ts` | HEAD | getDesktopAnnouncementsAction, checkFeatureFlagAction | **0** | 0 | 0 | 0 |
| `ai-copilot.actions.ts` | NON-SUIVI | getCopilotStatusAction, getCopilotContextSuggestionsAction, askFacturierCopilotAction | 1, avec **repli sans session** | 0 | 0 | 1 |

**Constats**

- **[SEC-01] F1.** `syncSupabaseSession` crée ou met à jour un utilisateur local et **émet un cookie de session** à partir d'un objet `{id, email, role, tenantId}` fourni par l'appelant, **sans vérifier de jeton Supabase**. `auth.actions.ts:468-570` [LOCAL-MODIFIÉ]. Statut : CONFIRMÉ.
- **[SEC-05] F6.** Sans session, le Copilot se replace sur le **premier utilisateur actif**, en privilégiant un administrateur (`ai-copilot.actions.ts:129-150` [NON-SUIVI]). Statut : CONFIRMÉ.
- **[API-01] Listes personnalisables.** `custom-options.actions.ts` ne contrôle aucun rôle : tout opérateur ajoute ou retire des valeurs de liste. Aucune trace n'est laissée au journal d'audit. Statut : CONFIRMÉ [HEAD].
- **[API-02] Rattachement à un tenant existant.** `enrollExistingTenant` n'a ni garde d'initialisation ni contrôle de session. Elle s'appuie sur une authentification cloud (`EnrollmentService.enrollWithCloudTenant`) puis active la synchronisation. Elle **n'est appelée par aucun écran** (statut BACKEND SEUL). Statut : PARTIELLEMENT CONFIRMÉ ; le contenu de l'authentification cloud n'a pas été lu en détail.

## 3. Services, dépôts et modèles

| Couche | Fichiers | Rôle | Remarque |
|---|---|---|---|
| Services | `InvoiceService.ts` (466 l.), `QuoteService.ts` (348), `CreditNoteService.ts` (287), `SetupService.ts`, `EnrollmentService.ts`, `ShareService.ts`, `SmtpMailer.ts`, `excel-styles.ts`, `ExportService.ts` | Règles métier transactionnelles | `ExportService` est mort : ses fonctions sont importées par `invoices.tsx:10` et `quotes.tsx:19`, mais jamais appelées ([DET-01](21-EVIDENCE-REGISTER.md)) |
| Dépôts | `InvoiceRepository`, `QuoteRepository`, `PaymentRepository`, `LedgerRepository`, `MetricsRepository` (879 l.), `SettingsRepository`, `StockRepository`, `UserRepository` | SQL préparé | Aucun dépôt pour clients, services ou avoirs : leur SQL est dans les actions |
| Logique pure | `lib/api/invoice-logic.ts` (statut calculé), `quote-logic.ts`, `lib/utils/quote-validity.ts`, `lib/utils/counters.ts`, `lib/api/numbering.ts` | Fonctions sans effet de bord, ou presque | Bien testées (voir [11](11-TESTING-QUALITY-AUDIT.md)) |
| Modèles et types | `lib/types/api.ts` (593 l.), `packages/database/src/types` (462 l.) | Types Db* et réponses | Deux sources de types (desktop et partagée) |
| Validation | `lib/validations.ts` (585 l.), schémas zod | Données reçues | Contient la modification non commitée de l'utilisateur (`sessionTimeout min(0)`), signalée dans `CURRENT_STATE.md` |

## 4. Flux d'exécution reconstitués

Chaîne de référence : utilisateur → interface → action → contrôles → service ou SQL direct → base → réponse → store → toast.

### 4.1 Émission d'une facture

1. **Interface** : `components/pages/invoice-editor.tsx`. Le bouton d'émission appelle `handleSave("UNPAID")` (l.742) ; le brouillon appelle `handleSave("draft")` (l.744).
2. **Action** : `createInvoice` (`invoice.actions.ts`), avec `getSession`, `assertLicenseAllowsCreation` (l.115) et la validation zod.
3. **Service** : `InvoiceService.create`, qui enchaîne :
   - `assertActiveClientForInvoice` (client actif) ;
   - `validateDocumentItemsAndStock` (stock suffisant) ;
   - `assertInvoiceDateChronology` (date ni future, ni antérieure à la dernière facture émise) ;
   - `getNextNumber('invoice', date)` ;
   - le calcul fiscal (`computeTotals`) ;
   - `deductStockForItems`.
4. **Persistance** : une transaction SQLite écrit `invoices`, `invoice_items` et `stock_movements`, et met à jour `services.stockQuantity`. Les déclencheurs de synchronisation mettent à jour `updated_at`.
5. **Retour** : un `ActionResponse` ; le store fait une insertion triée et la nouvelle ligne est mise en évidence (`hooks/use-reveal-created.ts`).
6. **Tests** : `tests/unit/m09-lot3-numerotation.test.ts`, `updateInvoiceStatus.test.ts`, `fiscal-calculations.test.ts` (tous NON-SUIVI ou HEAD). Résultats historiques : voir [11](11-TESTING-QUALITY-AUDIT.md).

### 4.2 Encaissement d'un paiement

1. **Interface** : `PaymentDialog.tsx`, ouvert depuis le menu d'une facture.
2. **Action** : `createPayment` (`payment.actions.ts`), avec la session et `Permissions.recordPayment` (ouvert à tout opérateur).
3. **SQL direct, sans service** :
   - lecture de la facture avec le filtre de tenant (l.70) ;
   - somme des paiements (l.86) et des avoirs (l.88) ;
   - plafond au reste dû ;
   - `INSERT INTO payments` ;
   - écriture automatique dans `ledger_entries` par `LedgerRepository.create`, catégorie « Ventes & Facturation » (l.120-124) ;
   - recalcul du statut de la facture ;
   - journal d'audit.
4. **Tests** : `payment-history.test.ts` [HEAD], `invoice-cancel-payment.test.tsx` [NON-SUIVI], `m09-lot4-corrections-droits.test.ts` [NON-SUIVI].

### 4.3 Annulation d'un paiement

`deletePayment(id, reason)` : réservée à l'administrateur, motif d'au moins 5 caractères (`PAYMENT_CANCEL_REASON_MIN_LENGTH`). Elle est refusée si un remboursement en dépend. Elle supprime logiquement le paiement et son écriture au livre, puis recalcule le statut. Origine : ADR-0094 [NON-SUIVI].

### 4.4 Conversion d'un devis

`convertQuoteToInvoice` appelle `QuoteService.convertToInvoice`, qui réutilise les mêmes contrôles que la facture (client actif, stock, chronologie). La conversion d'un brouillon de devis est refusée. Origine : ADR-0096 et ADR-0097 [NON-SUIVI].

### 4.5 Synchronisation

Voir [13](13-INTEGRATIONS-SYNC-AUDIT.md).

## 5. Transactions, pagination, filtrage et tri

| Sujet | Observation | Statut |
|---|---|---|
| Transactions | `db.transaction(...)` dans les services et la plupart des actions qui écrivent. better-sqlite3 est synchrone, sans concurrence intra-processus | CONFIRMÉ (échantillon) |
| Pagination | **Seul le journal d'audit est paginé côté serveur** (`getPaginatedAuditLogs`). Factures, devis, clients et paiements sont chargés **en entier** (`InvoiceRepository.findAll`, sans `LIMIT`) et paginés dans l'interface | CONFIRMÉ |
| Filtrage et tri | Faits dans l'interface sur les données en mémoire ; tri SQL `ORDER BY` à direction en liste blanche (`audit.actions.ts:103`) | CONFIRMÉ |
| Uploads | Logo (`lib/api/logo-storage.ts`) et justificatif du livre (`proofImage`, base64 en base) | CONFIRMÉ (présence) ; tailles maximales NON VÉRIFIÉES |
| Exports | Excel par `lib/utils/excel-export.ts` (exceljs) ; PDF par IPC (`print-to-pdf`, `export-pdf`, `app:render-pdf-buffer`) et `@react-pdf/renderer` | CONFIRMÉ |

## 6. Gestion des erreurs

- **Format des réponses.** Les actions renvoient `{ success: false, error }` et ne lèvent pas d'exception. Elles convertissent `LicenseRestrictedError` en message clair.
- **Affichage.** `toUserMessage` (`lib/utils/action-error.ts`) affiche le message du serveur plutôt qu'un message générique (constat C9 de la mission 09, corrigé localement).
- **Erreurs absorbées.** Plusieurs `catch {}` silencieux existent : `license.ts:96`, `tenant.ts:48`, `reconcileLocalTenantId`, `getInitialAppBootstrap` (`.catch(() => ({ success:false }))`, l.515-529). Un module en échec au démarrage apparaît donc vide, sans message. Statut : CONFIRMÉ.

## 7. Backend du Hub web

| Élément | Fichiers | Garde | Remarque |
|---|---|---|---|
| Lecture des indicateurs | `lib/kpi/{queries,financeQueries,fleetQueries,adoptionQueries,securityQueries,tenant360}.ts` | `requireSuperadmin()` dans chaque fichier | Client `service_role` (la RLS est contournée) |
| Actions | `lib/kpi/licenceActions.ts` (3), `announcementActions.ts` (4), `app/admin/tenants/actions.ts` (5) | `requireSuperadmin()` | Écritures sur `tenants`, `plans`, `announcements`, `tenant_flags` |
| Connexion | `app/login/actions.ts` | Aucune (attendu) | Authentification Supabase |
| Journal du Hub | `lib/audit.ts`, avec RPC `log_hub_action` | — | Table `hub_audit_logs`, immuable selon ADR-0013 : NON VÉRIFIÉ dans le SQL |
