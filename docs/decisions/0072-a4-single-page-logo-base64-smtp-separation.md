# ADR-0072: Rendu PDF A4 Haute Définition Monopage, Logo Base64 et Dissociation SMTP

## Status

Accepted

## Scope

- Area: Rendu PDF A4 (`document-a4.tsx`, `A4Header.tsx`, `A4FiscalSummary.tsx`, `A4Footer.tsx`), Moteur d'export Electron (`electron-print.ts`, `ipc.js`), Service d'envoi et partage (`ShareService.ts`, `share.actions.ts`, `SmtpMailer.ts`), Paramètres Entreprise (`CompanySettingsTab.tsx`, `settingsSchema`), Base de données SQLite (`0011_smtp_from_email.ts`)
- Library or platform: Electron, Chromium PrintToPDF, React 19, Next.js 16, Tailwind CSS v4, Nodemailer / Net SMTP
- Related files:
  - `apps/desktop/lib/constants/company-logo.ts`
  - `apps/desktop/components/features/document-a4/A4Header.tsx`
  - `apps/desktop/components/document-a4.tsx`
  - `apps/desktop/components/features/document-a4/A4FiscalSummary.tsx`
  - `apps/desktop/components/features/document-a4/A4Footer.tsx`
  - `apps/desktop/lib/electron-print.ts`
  - `apps/desktop/main/ipc.js`
  - `apps/desktop/lib/services/ShareService.ts`
  - `apps/desktop/app/actions/share.actions.ts`
  - `apps/desktop/lib/services/SmtpMailer.ts`
  - `apps/desktop/components/features/settings/CompanySettingsTab.tsx`
  - `apps/desktop/lib/db/migrations/0011_smtp_from_email.ts`

## Documentation Source

- Context7 source: `/electron/electron`, `/nodemailer/nodemailer`
- Official fallback source: Electron printToPDF documentation, Chromium Web Printing Specification, RFC 5322 (Internet Message Format: From, Reply-To)
- Date checked: 2026-11-13

## Context

Quatre anomalies critiques d'expérience utilisateur et de communication officielle ont été relevées lors de l'envoi de documents par email et de la génération du PDF A4 :
1. **Logo cassé dans le PDF joint** : Lors de l'export PDF via Chromium headless (`printToPDF`), le fichier HTML temporaire est chargé avec le protocole `file://`. Les balises `<img src="/logo.png">` échouent à se résoudre hors du serveur Web HTTP, provoquant l'apparition d'une icône d'image brisée avec le texte alternatif `alt="Logo"`.
2. **Saut de page intempestif sur les factures courtes** : Pour une facture comportant 1 à 6 articles (ex: 2 articles), le document générait artificiellement 2 pages au lieu d'une seule (`Page 1 / 2` et `Page 2 / 2`). La cause résidait dans l'insertion systématique de 4 lignes vides de remplissage (`MIN_ROWS = 6`), combinée à des paddings verticaux excessifs (`p-[12mm]`, `min-h-[297mm]`) qui dépassaient la hauteur utile imprimable (`277mm`) et refoulaient l'intégralité du bloc financier, bancaire et légal sur la seconde page.
3. **Confusion entre l'email commercial officiel et l'expéditeur technique SMTP** : Avec un relais SMTP tel que Brevo (`smtp-relay.brevo.com`), l'identifiant technique de connexion (`c2b9dd001@smtp-brevo.com`) est distinct de l'adresse expéditrice validée (`compteuizard@gmail.com`). L'absence de champ dédié contraignait l'utilisateur à écraser l'adresse `contact@global-maintenance.ga` par son adresse Gmail personnelle, polluant ainsi l'en-tête et le pied de page des factures officielles.
4. **Doublon des montants financiers dans l'email HTML reçu** : Dans le corps du message d'accompagnement, les montants (Net HT, taxes, TTC, Reste à payer) apparaissaient une première fois sous forme de paragraphes textuels `<p>`, puis une seconde fois immédiatement en dessous dans le tableau HTML récapitulatif.

## Decision

1. **Intégration du Logo Haute Définition en Data URI Base64** :
   - Génération de la constante `DEFAULT_COMPANY_LOGO_DATA_URI` (`lib/constants/company-logo.ts`) encodant `public/logo.png`.
   - Dans `A4Header.tsx`, utilisation native de `DEFAULT_COMPANY_LOGO_DATA_URI` par défaut.
   - Dans `electron-print.ts` et `main/ipc.js`, assainissement automatique de toute balise `src="/logo.png"` et attente obligatoire du décodage mémoire (`img.decode()`) avant capture et rendu Chromium.
2. **Calibrage Monopage pour Factures Courtes (1 à 6 articles)** :
   - Dans `document-a4.tsx`, élimination des lignes vides superflues : `padRows` restreint à maximum 1 ou 2 lignes si `< 3` articles, et strictement 0 ligne dès 3 articles (ex: 0 ligne vide pour 2 articles).
   - Remplacement de `min-h-[297mm]` par `min-h-auto max-h-[296mm]`, ajustement du padding externe à `p-[8mm] pb-[8mm]` et des cellules du tableau à `py-2`.
   - Compaction des marges dans `A4FiscalSummary.tsx` (`mt-4 pt-3.5`, `gap-6`, signature `mt-4`) et `A4Footer.tsx` (`pt-3`). La hauteur totale d'une facture de 1 à 6 articles est maintenue sous 250 mm, assurant un rendu garanti sur **1 seule page (`Page 1 / 1`)**.
3. **Dissociation Stricte de l'Email Commercial et de l'Expéditeur SMTP** :
   - Migration SQLite v11 (`0011_smtp_from_email.ts`) ajoutant la colonne `smtpFromEmail` dans `settings`.
   - Réalignement en base de données : `email = 'contact@global-maintenance.ga'` et `smtpFromEmail = 'compteuizard@gmail.com'`.
   - Dans `share.actions.ts` et `SmtpMailer.ts`, configuration de l'en-tête `From` avec l'adresse vérifiée et de l'en-tête `Reply-To` pointant vers l'adresse commerciale `contact@global-maintenance.ga`.
   - Dans `CompanySettingsTab.tsx`, séparation visuelle explicite entre `Email commercial (affiché sur factures/devis)` à gauche, et `Identifiant SMTP (Login)` + `Adresse Email d'expédition (From vérifié)` à droite.
4. **Élimination de la Redondance des Montants dans l'Email** :
   - Dans `ShareService.generateDocumentEmailHtml`, filtrage dynamique de toutes les lignes brutes de montants (`Montant Net HT`, `CSS`, `TPS`, `TVA`, `Total TTC`, `Reste à payer`) hors des balises `<p>`, tout en enrichissant le tableau HTML inférieur avec les lignes de taxes actives, du Total TTC et du solde restant dû.

## Risks

- **Risque de rejet SMTP pour expéditeur non vérifié** : Écarté grâce à la priorité donnée à `smtpFromEmail` pour l'enveloppe SMTP `MAIL FROM` et l'en-tête `From`.
- **Risque de débordement lors de l'impression physique** : Écarté grâce au respect de la zone de sécurité A4 (hauteur < 275 mm et marges maîtrisées).

## Verification

- `npx tsc --noEmit --project apps/desktop/tsconfig.json` validé avec 0 erreur.
- `npm run quality:decisions` validé avec 72 fiches conformes.
- Suite complète de tests unitaires Vitest exécutée avec succès (100% passants) :
  - `tests/unit/share-document.test.ts` (14 tests)
  - `tests/unit/settings-layout-and-company-tab.test.tsx` (5 tests)
  - `tests/unit/document-a4-single-page-and-logo.test.tsx` (3 tests)

