import * as z from "zod";
import { isValidPhone } from '@/lib/utils/contact';
import { getLocalTodayIso } from '@/lib/utils';

/**
 * Argent reçu ou versé : la date ne peut pas être dans le futur (ADR-0106), comme pour une facture. Un règlement daté
 * du surlendemain soldait déjà la facture, et son remboursement pouvait être inscrit avant l'encaissement.
 */
const isNotFutureDay = (iso: string) => iso <= getLocalTodayIso();
const FUTURE_DAY_MESSAGE = "Cette date est dans le futur : inscrivez l'opération le jour où l'argent est reçu ou versé.";

// ============================================================================
// CLIENT SCHEMAS
// ============================================================================

export const clientSchema = z.object({
  name: z.string().trim()
    .min(1, "Le nom est requis")
    .max(255, "Le nom ne peut pas dépasser 255 caractères"),
  email: z.union([
    z.string().email("Adresse e-mail invalide").max(255),
    z.literal(""),
  ]).optional().nullable(),
  phone: z.string({
    required_error: "Le numéro de téléphone est requis",
  })
    .min(1, "Le numéro de téléphone est requis")
    .max(255, "Le numéro de téléphone ne peut pas dépasser 255 caractères")
    .refine(val => isValidPhone(val), "Numéro de téléphone invalide (ex: +241 01 02 03 04 ou 074000000)"),
  address: z.string()
    .max(1000, "L'adresse ne peut pas dépasser 1000 caractères")
    .optional()
    .nullable(),
  nif: z.string()
    .max(255, "Le NIF ne peut pas dépasser 255 caractères")
    .nullable()
    .optional(),
  rccm: z.string()
    .max(255, "Le RCCM ne peut pas dépasser 255 caractères")
    .nullable()
    .optional(),
  status: z.enum(['active', 'inactive']).optional().default('active'),
});

export const clientUpdateSchema = z.object({
  name: z.string().trim()
    .min(1, "Le nom est requis")
    .max(255, "Le nom ne peut pas dépasser 255 caractères"),
  email: z.union([
    z.string().email("Adresse e-mail invalide").max(255),
    z.literal(""),
  ]).optional().nullable(),
  phone: z.string()
    .min(1, "Le numéro de téléphone ne peut pas être vide")
    .max(255, "Le numéro de téléphone ne peut pas dépasser 255 caractères")
    .refine(val => isValidPhone(val), "Numéro de téléphone invalide")
    .optional(),
  address: z.string()
    .max(1000, "L'adresse ne peut pas dépasser 1000 caractères")
    .optional()
    .nullable(),
  nif: z.string()
    .max(255, "Le NIF ne peut pas dépasser 255 caractères")
    .nullable()
    .optional(),
  rccm: z.string()
    .max(255, "Le RCCM ne peut pas dépasser 255 caractères")
    .nullable()
    .optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

// ============================================================================
// ITEM SCHEMAS
// ============================================================================

export const invoiceItemSchema = z.object({
  id: z.string().max(255).optional(), // Optional: generated server-side for new invoices
  serviceId: z.string().max(255).optional().nullable(),
  description: z.string()
    .min(1, "La description est requise")
    .max(1000, "La description ne peut pas dépasser 1000 caractères"),
  // XAF RULE: quantities can be fractional (0.5 hours), but unit prices and totals must be integers.
  quantity: z.number().min(0.01, "La quantité doit être supérieure à 0"),
  unitPrice: z.number().int("Le prix unitaire doit être un entier (XAF, pas de décimales)").min(0, "Le prix unitaire ne peut pas être négatif"),
});

export const quoteItemSchema = z.object({
  id: z.string().max(255).optional(), // Optionnel : présent lors de la modification de devis existant
  serviceId: z.string().max(255).optional().nullable(),
  description: z.string()
    .min(1, "La description est requise")
    .max(1000, "La description ne peut pas dépasser 1000 caractères"),
  // XAF RULE: quantities can be fractional, but unit prices must be integers.
  quantity: z.number().min(0.01, "La quantité doit être supérieure à 0"),
  unitPrice: z.number().int("Le prix unitaire doit être un entier (XAF, pas de décimales)").min(0, "Le prix unitaire ne peut pas être négatif"),
});

// ============================================================================
// DOCUMENT SCHEMAS (INVOICE & QUOTE)
// ============================================================================

export const invoiceSchema = z.object({
  clientId: z.string({ required_error: "Client requis" })
    .min(1, "Client requis")
    .max(255),
  clientName: z.string({ required_error: "Le nom du client est requis" })
    .min(1, "Le nom du client est requis")
    .max(255, "Le nom du client ne peut pas dépasser 255 caractères"),
  clientEmail: z.union([
    z.string().email("Adresse e-mail invalide").max(255, "L'e-mail ne peut pas dépasser 255 caractères"),
    z.literal(""),
  ]).optional().nullable(),
  // XAF RULE: discount must be a non-negative integer (absolute amount, no decimals).
  discount: z.number().int("La remise doit être un entier en XAF").min(0, "La remise ne peut pas être négative").default(0),
  date: z.string({ required_error: "La date d'émission est requise" }).regex(/^\d{4}-\d{2}-\d{2}$/, "Format de date invalide (YYYY-MM-DD)"),
  dueDate: z.union([
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format de date d'échéance invalide (YYYY-MM-DD)"),
    z.literal(""),
    z.null(),
  ]).optional().nullable(),
  items: z.array(invoiceItemSchema).min(1, "Au moins un article est requis"),
  notes: z.string()
    .max(5000, "Les notes ne peuvent pas dépasser 5000 caractères")
    .optional()
    .nullable(),
  subject: z.string()
    .max(255, "L'objet ne peut pas dépasser 255 caractères")
    .optional()
    .nullable(),
  quoteId: z.string()
    .max(255)
    .optional()
    .nullable(),
  applyCss: z.boolean().optional(),
  applyTps: z.boolean().optional(),
  applyTva: z.boolean().optional(),
  status: z.enum(["draft", "DRAFT", "BROUILLON", "UNPAID", "unpaid"]).optional(),
});

export const invoiceUpdateDraftSchema = invoiceSchema;

export const quoteSchema = z.object({
  clientId: z.string({ required_error: "Client requis" })
    .min(1, "Client requis")
    .max(255),
  clientName: z.string({ required_error: "Le nom du client est requis" })
    .min(1, "Le nom du client est requis")
    .max(255, "Le nom du client ne peut pas dépasser 255 caractères"),
  clientEmail: z.union([
    z.string().email("Adresse e-mail invalide").max(255, "L'e-mail ne peut pas dépasser 255 caractères"),
    z.literal(""),
  ]).optional().nullable(),
  // XAF RULE: discount must be a non-negative integer (absolute amount, no decimals).
  discount: z.number().int("La remise doit être un entier en XAF").min(0, "La remise ne peut pas être négative").default(0),
  date: z.string({ required_error: "La date d'émission est requise" }).regex(/^\d{4}-\d{2}-\d{2}$/, "Format de date invalide (YYYY-MM-DD)"),
  items: z.array(quoteItemSchema).min(1, "Au moins un article est requis"),
  /** Mission 09, lot 5 : « draft » = brouillon enregistré (non envoyé, non convertible) ; défaut : « EN_ATTENTE ». */
  status: z.enum(['draft', 'EN_ATTENTE']).optional(),
  notes: z.string()
    .max(5000, "Les notes ne peuvent pas dépasser 5000 caractères")
    .optional()
    .nullable(),
  subject: z.string()
    .max(255, "L'objet ne peut pas dépasser 255 caractères")
    .optional()
    .nullable(),
  validUntil: z.union([
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format de date de validité invalide (YYYY-MM-DD)"),
    z.literal(""),
    z.null(),
  ]).optional().nullable(),
  applyCss: z.boolean().optional(),
  applyTps: z.boolean().optional(),
  applyTva: z.boolean().optional(),
});

// ============================================================================
// SETTINGS SCHEMA
// ============================================================================

/**
 * Modèle et couleur de la feuille A4 (ADR-0110). Seule la forme est vérifiée : un poste plus récent a pu synchroniser un modèle
 * que celui-ci ne connaît pas encore, et cela ne doit pas empêcher d'enregistrer un numéro de téléphone.
 */
const documentLookField = z.string({ invalid_type_error: "Format invalide" })
  .regex(/^[#a-z0-9-]{1,40}$/i, "Choix non reconnu pour la feuille A4")
  .nullable()
  .optional();

export const settingsSchema = z.object({
  companyName: z.string({ required_error: "Ce champ est requis", invalid_type_error: "Ce champ est requis" })
    .min(1, "Le nom de l'entreprise est requis")
    .max(255, "Le nom de l'entreprise ne peut pas dépasser 255 caractères"),
  legalForm: z.string({ required_error: "Ce champ est requis", invalid_type_error: "Ce champ est requis" })
    .min(1, "La forme juridique est requise")
    .max(255, "La forme juridique ne peut pas dépasser 255 caractères"),
  nif: z.string({ invalid_type_error: "Format invalide" }).max(255, "Le NIF ne peut pas dépasser 255 caractères").nullable().optional(),
  rccm: z.string({ invalid_type_error: "Format invalide" }).max(255, "Le RCCM ne peut pas dépasser 255 caractères").nullable().optional(),
  address: z.string({ invalid_type_error: "Format invalide" }).max(1000, "L'adresse ne peut pas dépasser 1000 caractères").nullable().optional(),
  email: z.union([
    z.literal(""),
    z.string().email("Adresse e-mail invalide").max(255, "L'e-mail ne peut pas dépasser 255 caractères")
  ]).optional().nullable(),
  phone: z.string({ invalid_type_error: "Format invalide" }).max(255, "Le téléphone ne peut pas dépasser 255 caractères").nullable().optional(),
  bankName: z.string({ invalid_type_error: "Format invalide" }).max(255, "Le nom de la banque ne peut pas dépasser 255 caractères").nullable().optional(),
  bankAgency: z.string({ invalid_type_error: "Format invalide" }).max(255, "L'agence bancaire ne peut pas dépasser 255 caractères").nullable().optional(),
  accountNumber: z.string({ invalid_type_error: "Format invalide" }).max(255, "Le numéro de compte ne peut pas dépasser 255 caractères").nullable().optional(),
  swiftCode: z.string({ invalid_type_error: "Format invalide" }).max(255, "Le code SWIFT ne peut pas dépasser 255 caractères").nullable().optional(),
  iban: z.string({ invalid_type_error: "Format invalide" }).max(255, "L'IBAN ne peut pas dépasser 255 caractères").nullable().optional(),
  // Un taux est un pourcentage : borné à 100 % (une TVA à 250 % était acceptée et enregistrée).
  tvaRate: z.coerce.number({ required_error: "La TVA est requise", invalid_type_error: "La TVA est requise" }).min(0).max(100, "Le taux de TVA ne peut pas dépasser 100 %"),
  tpsRate: z.coerce.number({ invalid_type_error: "Format invalide" }).min(0).max(100, "Le taux de TPS ne peut pas dépasser 100 %").nullable().optional(),
  cssRate: z.coerce.number({ required_error: "La CSS est requise", invalid_type_error: "La CSS est requise" }).min(0).max(100, "Le taux de CSS ne peut pas dépasser 100 %"),
  sessionTimeout: z.coerce.number({ required_error: "Ce champ est requis", invalid_type_error: "Ce champ est requis" }).min(0),
  invoicePrefix: z.string({ required_error: "Ce champ est requis", invalid_type_error: "Ce champ est requis" })
    .min(1, "Le préfixe de facture est requis")
    .max(255, "Le préfixe de facture ne peut pas dépasser 255 caractères"),
  quotePrefix: z.string({ required_error: "Ce champ est requis", invalid_type_error: "Ce champ est requis" })
    .min(1, "Le préfixe de devis est requis")
    .max(255, "Le préfixe de devis ne peut pas dépasser 255 caractères"),
  companyCode: z.string({ required_error: "Ce champ est requis", invalid_type_error: "Ce champ est requis" })
    .min(1, "Le code de l'entreprise est requis")
    .max(255, "Le code de l'entreprise ne peut pas dépasser 255 caractères"),
  mentionsLegales: z.string({ invalid_type_error: "Format invalide" })
    .max(5000, "Les mentions légales ne peuvent pas dépasser 5000 caractères")
    .nullable()
    .optional(),
  logo: z.string({ invalid_type_error: "Format invalide" })
    .max(2 * 1024 * 1024, "Le logo est trop volumineux (max 2 Mo encodé)")
    .nullable()
    .optional(),
  documentModel: documentLookField,
  documentColor: documentLookField,
  smtpHost: z.string({ invalid_type_error: "Format invalide" })
    .max(255, "L'hôte SMTP ne peut pas dépasser 255 caractères")
    .nullable()
    .optional(),
  smtpPort: z.number({ invalid_type_error: "Le port SMTP doit être un nombre" })
    .int("Le port SMTP doit être un entier")
    .min(1, "Port SMTP invalide")
    .max(65535, "Port SMTP invalide")
    .nullable()
    .optional(),
  smtpUser: z.string({ invalid_type_error: "Format invalide" })
    .max(255, "L'identifiant SMTP ne peut pas dépasser 255 caractères")
    .nullable()
    .optional(),
  smtpPass: z.string({ invalid_type_error: "Format invalide" })
    .max(500, "Le mot de passe SMTP ne peut pas dépasser 500 caractères")
    .nullable()
    .optional(),
  smtpSecure: z.union([z.boolean(), z.number().int()])
    .nullable()
    .optional(),
  smtpFromEmail: z.string({ invalid_type_error: "Format invalide" })
    .max(255, "L'adresse d'expédition ne peut pas dépasser 255 caractères")
    .nullable()
    .optional(),
});

export const sendDocumentEmailSchema = z.object({
  to: z.string().email("Veuillez saisir une adresse e-mail destinataire valide"),
  cc: z.union([z.literal(""), z.string().email("Adresse e-mail en copie (CC) invalide")]).optional().nullable(),
  subject: z.string().min(1, "L'objet de l'e-mail est requis").max(255),
  textBody: z.string().min(1, "Le message est requis"),
  htmlBody: z.string().optional().nullable(),
  pdfBase64: z.string().optional().nullable(),
  pdfFilename: z.string().optional().nullable(),
  documentNumber: z.string().min(1),
  documentType: z.string().optional().default("facture"),
});

export const smtpTestSchema = z.object({
  smtpHost: z.string().min(1, "Veuillez renseigner l'hôte SMTP (ex: smtp.gmail.com)"),
  smtpPort: z.number().int().min(1).max(65535).default(587),
  smtpUser: z.string().min(1, "Veuillez renseigner l'identifiant SMTP"),
  smtpPass: z.string().min(1, "Veuillez renseigner le mot de passe SMTP"),
  smtpSecure: z.union([z.boolean(), z.number().int()]).optional().default(false),
  smtpFromEmail: z.string().optional().nullable(),
});

// ============================================================================
// SERVICE SCHEMAS
// ============================================================================

export const serviceSchema = z.object({
  name: z.string().trim()
    .min(1, "Le nom est requis")
    .max(255, "Le nom ne peut pas dépasser 255 caractères"),
  description: z.string()
    .max(5000, "La description ne peut pas dépasser 5000 caractères")
    .optional()
    .nullable(),
  category: z.string({
    required_error: "La catégorie est requise",
  })
    .min(1, "La catégorie est requise")
    .max(255, "La catégorie ne peut pas dépasser 255 caractères")
    .default("Prestation de services"),
  // XAF RULE: unit price in the service catalogue must be a non-negative integer.
  unitPrice: z.number().int("Le prix doit être un entier en XAF (pas de décimales)").min(0, "Le prix ne peut pas être négatif"),
  trackStock: z.number().int().optional().default(0),
  stockItemName: z.string().max(255).optional().nullable(),
  // M08-005 : stock et seuil d'alerte jamais négatifs.
  stockQuantity: z.number().int().min(0, "Le stock ne peut pas être négatif").optional().default(0),
  minStockAlert: z.number().int().min(0, "Le seuil d'alerte ne peut pas être négatif").optional().default(5),
  unit: z.string().optional().nullable().default("Unité"),
});

export const serviceUpdateSchema = z.object({
  name: z.string().trim()
    .min(1, "Le nom est requis")
    .max(255, "Le nom ne peut pas dépasser 255 caractères"),
  description: z.string()
    .max(5000, "La description ne peut pas dépasser 5000 caractères")
    .optional()
    .nullable(),
  category: z.string()
    .min(1, "La catégorie ne peut pas être vide")
    .max(255, "La catégorie ne peut pas dépasser 255 caractères")
    .optional(),
  // XAF RULE: unit price in the service catalogue must be a non-negative integer.
  unitPrice: z.number().int("Le prix doit être un entier en XAF (pas de décimales)").min(0, "Le prix ne peut pas être négatif"),
  trackStock: z.number().int().optional(),
  stockItemName: z.string().max(255).optional().nullable(),
  stockQuantity: z.number().int().min(0, "Le stock ne peut pas être négatif").optional(),
  minStockAlert: z.number().int().min(0, "Le seuil d'alerte ne peut pas être négatif").optional(),
  unit: z.string().optional().nullable(),
});

// ============================================================================
// AUTHENTICATION SCHEMAS
// ============================================================================

export const loginSchema = z.object({
  username: z.string()
    .min(1, "L'identifiant est requis")
    .max(255, "L'identifiant ne peut pas dépasser 255 caractères"),
  password: z.string()
    .min(1, "Le mot de passe est requis")
    .max(255, "Le mot de passe ne peut pas dépasser 255 caractères"),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().max(255).optional(),
  newPassword: z.string({
    required_error: "Le nouveau mot de passe est requis",
    invalid_type_error: "Le mot de passe doit être une chaîne de caractères",
  })
    .min(8, "Le mot de passe doit contenir au moins 8 caractères")
    .max(255, "Le mot de passe ne peut pas dépasser 255 caractères")
    .regex(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
      "Le mot de passe doit contenir au moins une majuscule, une minuscule et un chiffre"
    ),
});

// ============================================================================
// USER SCHEMAS
// ============================================================================

export const userCreateSchema = z.object({
  name: z.string({
    required_error: "Le nom complet est requis",
    invalid_type_error: "Le nom doit être une chaîne de caractères",
  })
    .trim()
    .min(1, "Indiquez le nom complet.")
    .min(2, "Le nom doit contenir au moins 2 caractères")
    .max(255, "Le nom ne peut pas dépasser 255 caractères"),
  email: z.string({
    required_error: "L'adresse e-mail est requise",
    invalid_type_error: "L'e-mail doit être une chaîne de caractères",
  })
    .trim()
    .min(1, "Indiquez l'adresse e-mail.")
    .email("Adresse e-mail invalide")
    .max(255, "L'e-mail ne peut pas dépasser 255 caractères"),
  username: z.string({
    required_error: "L'identifiant est requis",
    invalid_type_error: "L'identifiant doit être une chaîne de caractères",
  })
    .min(1, "L'identifiant est requis")
    .max(255, "L'identifiant ne peut pas dépasser 255 caractères")
    .optional()
    .nullable(),
  role: z.enum(['admin', 'user'], {
    required_error: "Le rôle est requis",
    invalid_type_error: "Rôle invalide ('admin' ou 'user')",
  }),
  password: z.string({
    required_error: "Le mot de passe est requis",
    invalid_type_error: "Le mot de passe doit être une chaîne de caractères",
  })
    .min(8, "Le mot de passe doit contenir au moins 8 caractères")
    .max(255, "Le mot de passe ne peut pas dépasser 255 caractères")
    .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, "Le mot de passe doit contenir au moins une majuscule, une minuscule et un chiffre"),
  phone: z.string({
    invalid_type_error: "Le téléphone doit être une chaîne de caractères",
  })
    .max(255, "Le téléphone ne peut pas dépasser 255 caractères")
    .optional()
    .nullable()
    .or(z.literal('')),
  force_password_change: z.boolean().default(true),
  is_active: z.boolean().default(true),
});

export const userUpdateSchema = z.object({
  name: z.string({
    required_error: "Le nom complet est requis",
    invalid_type_error: "Le nom doit être une chaîne de caractères",
  })
    .trim()
    .min(1, "Indiquez le nom complet.")
    .min(2, "Le nom doit contenir au moins 2 caractères")
    .max(255, "Le nom ne peut pas dépasser 255 caractères")
    // Absent = inchangé : désactiver un compte ou réinitialiser un mot de passe n'envoie que ce champ (ADR-0106).
    .optional(),
  email: z.string({
    invalid_type_error: "L'e-mail doit être une chaîne de caractères",
  })
    .email("Adresse e-mail invalide")
    .max(255, "L'e-mail ne peut pas dépasser 255 caractères")
    .optional()
    .nullable()
    .or(z.literal('')),
  role: z.enum(['admin', 'user'], {
    required_error: "Le rôle est requis",
    invalid_type_error: "Rôle invalide ('admin' ou 'user')",
  }).optional(),
  password: z.string({
    invalid_type_error: "Le mot de passe doit être une chaîne de caractères",
  })
    .min(8, "Le mot de passe doit contenir au moins 8 caractères")
    .max(255, "Le mot de passe ne peut pas dépasser 255 caractères")
    .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, "Le mot de passe doit contenir au moins une majuscule, une minuscule et un chiffre")
    .optional()
    .nullable()
    .or(z.literal('')),
  phone: z.string({
    invalid_type_error: "Le téléphone doit être une chaîne de caractères",
  })
    .max(255, "Le téléphone ne peut pas dépasser 255 caractères")
    .optional()
    .nullable()
    .or(z.literal('')),
  force_password_change: z.boolean().optional().nullable(),
  is_active: z.boolean().optional().nullable(),
});

// ============================================================================
// PAYMENT SCHEMAS
// ============================================================================

export const paymentCreateSchema = z.object({
  invoiceId: z.string()
    .min(1, "L'ID de la facture est requis")
    .max(255),
  // XAF RULE: payment amounts must be positive non-zero integers (no cents).
  amount: z.number().int("Le montant doit être un entier en XAF (pas de décimales)").min(1, "Le montant doit être supérieur à 0"),
  paymentMethod: z.string()
    .min(1, "La méthode de paiement est requise")
    .max(255, "La méthode de paiement ne peut pas dépasser 255 caractères"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Indiquez une date valide.").refine(isNotFutureDay, FUTURE_DAY_MESSAGE),
  reference: z.string()
    .max(255, "La référence ne peut pas dépasser 255 caractères")
    .nullable()
    .optional(),
});

// ============================================================================
// CREDIT NOTE SCHEMAS
// ============================================================================

export const creditNoteItemSchema = z.object({
  description: z.string()
    .min(1, "La description est requise")
    .max(1000, "La description ne peut pas dépasser 1000 caractères"),
  quantity: z.number().min(0.01, "La quantité doit être supérieure à 0"),
  // XAF RULE: unit prices in credit notes must be non-negative integers.
  unitPrice: z.number().int("Le prix unitaire doit être un entier (XAF, pas de décimales)").min(0, "Le prix unitaire ne peut pas être négatif"),
  serviceId: z.string().optional().nullable(),
});

export const creditNoteCreateSchema = z.object({
  invoiceId: z.string()
    .min(1, "L'ID de la facture est requis")
    .max(255),
  reason: z.string()
    .min(1, "La raison est requise")
    .max(1000, "La raison ne peut pas dépasser 1000 caractères"),
  items: z.array(creditNoteItemSchema).min(1, "Au moins un article est requis"),
  applyCss: z.boolean().optional(),
  applyTps: z.boolean().optional(),
  applyTva: z.boolean().optional(),
  // ADR-0106 : `false` pour une remise ou une erreur de prix (aucune marchandise ne revient en stock).
  restock: z.boolean().optional(),
});

// ============================================================================
// DASHBOARD SCHEMAS
// ============================================================================

export const dashboardMetricsQuerySchema = z.object({
  range: z.enum(['month', 'quarter', 'year', 'all']).optional(),
});

// ============================================================================
// QUOTE MUTATION SCHEMAS
// ============================================================================

export const quoteConvertSchema = z.object({
  quoteId: z.string()
    .min(1, "L'ID du devis est requis")
    .max(255),
});

export const quoteDuplicateSchema = z.object({
  quoteId: z.string()
    .min(1, "L'ID du devis est requis")
    .max(255),
});

// ============================================================================
// SETUP / ONBOARDING SCHEMA
// ============================================================================

export const companySetupSchema = z.object({
  // Identité de l'entreprise
  companyName: z.string({ required_error: "Le nom de l'entreprise est requis" })
    .min(1, "Le nom de l'entreprise est requis")
    .max(255, "Le nom ne peut pas dépasser 255 caractères"),
  legalForm: z.string({ required_error: "La forme juridique est requise" })
    .min(1, "La forme juridique est requise (ex: SARL, SA, SAS...)")
    .max(255)
    .default("SARL"),
  nif: z.string().max(255).nullable().optional(),
  rccm: z.string().max(255).nullable().optional(),
  address: z.string().max(1000).nullable().optional(),
  companyPhone: z.string().max(255).nullable().optional(),
  companyEmail: z.union([
    z.literal(""),
    z.string().email("Adresse e-mail de l'entreprise invalide").max(255)
  ]).optional().nullable(),
  logo: z.string().max(2 * 1024 * 1024, "Le logo est trop volumineux (max 2 Mo)").nullable().optional(),
  documentModel: documentLookField,
  documentColor: documentLookField,

  // Facturation & Fiscalité (Gabon CEMAC)
  companyCode: z.string().min(1, "Le code entreprise est requis").max(255).default("FAC"),
  invoicePrefix: z.string().min(1, "Le préfixe facture est requis").max(255).default("FAC-"),
  quotePrefix: z.string().min(1, "Le préfixe devis est requis").max(255).default("DEV-"),
  tvaRate: z.number().min(0).max(100).default(18.0),
  cssRate: z.number().min(0).max(100).default(1.0),
  tpsRate: z.number().min(0).max(100).default(9.5),
  mentionsLegales: z.string().max(5000).nullable().optional(),

  // Coordonnées bancaires
  bankName: z.string().max(255).nullable().optional(),
  bankAgency: z.string().max(255).nullable().optional(),
  accountNumber: z.string().max(255).nullable().optional(),
  swiftCode: z.string().max(255).nullable().optional(),
  iban: z.string().max(255).nullable().optional(),

  // Sécurité & session
  sessionTimeout: z.number().min(0).default(60),
});

export const adminSetupSchema = z.object({
  name: z.string({ required_error: "Le nom complet est requis" })
    .min(2, "Le nom doit contenir au moins 2 caractères")
    .max(255),
  username: z.string().min(2, "L'identifiant doit contenir au moins 2 caractères").max(255).optional().nullable(),
  email: z.string({ required_error: "L'adresse e-mail est requise" })
    .email("Adresse e-mail administrateur invalide")
    .max(255),
  password: z.string({ required_error: "Le mot de passe est requis" })
    .min(8, "Le mot de passe doit comporter au moins 8 caractères")
    .max(255)
    .regex(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
      "Le mot de passe doit contenir au moins une majuscule, une minuscule et un chiffre"
    ),
  phone: z.string().max(255).nullable().optional(),
});

export const setupSchema = z.object({
  ...companySetupSchema.shape,
  ...adminSetupSchema.shape,
});


// --- Grand livre ---
export const ledgerEntryCreateSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Indiquez une date valide.").refine((iso) => {
    // « 2026-02-31 » a la bonne forme mais n'existe pas : SQLite la rangerait hors de tous les mois.
    const parsed = new Date(`${iso}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso;
  }, "Cette date n'existe pas.").refine(isNotFutureDay, FUTURE_DAY_MESSAGE),
  type: z.enum(["IN", "OUT"], { required_error: "Indiquez s'il s'agit d'une recette ou d'une dépense." }),
  category: z.string().trim().min(1, "Choisissez une catégorie.").max(255),
  description: z.string().trim().min(1, "Décrivez l'opération.").max(1000, "Ce texte est trop long (1 000 caractères au maximum)."),
  amount: z.number().int("Le montant est un nombre entier de FCFA.").positive("Le montant doit être supérieur à 0."),
  paymentMethod: z.string().trim().min(1, "Choisissez un mode de règlement.").max(255),
  reference: z.string().max(255).optional().nullable(),
  counterparty: z.string().max(255).optional().nullable(),
  proofImage: z.string().max(5 * 1024 * 1024, "L'image justificative est trop volumineuse (max 5 Mo)").optional().nullable(),
});

export type LedgerEntryCreateRequest = z.infer<typeof ledgerEntryCreateSchema>;

// --- Options déroulantes éditables ---
export const customSelectOptionSchema = z.object({
  groupKey: z.string().min(1).max(100),
  value: z.string().min(1, "La valeur est requise").max(255),
  label: z.string().min(1, "Le libellé est requis").max(255).optional(),
});



