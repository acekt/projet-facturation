"use client";

import type {
  UserResponse,
  ClientResponse,
  InvoiceResponse,
  QuoteResponse,
  PaymentResponse,
  ServiceResponse,
  CreditNoteResponse,
  SettingsResponse,
  DashboardMetricsResponse,
  InvoiceItem,
} from "@/lib/types/api";

export type { InvoiceItem } from "@/lib/types/api";

export type Client = ClientResponse;
export type Invoice = InvoiceResponse;
export type Quote = QuoteResponse;
export type Payment = PaymentResponse;
export type Service = ServiceResponse;
export type CreditNote = CreditNoteResponse;
export type Settings = SettingsResponse;

export interface DraftItem {
  id?: string;
  serviceId?: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface InvoiceDraft {
  selectedClient: Client | null;
  items: DraftItem[];
  invoiceDate: string;
  discount: number;
  notes: string;
  subject?: string;
}

export interface QuoteDraft {
  selectedClient: Client | null;
  items: DraftItem[];
  quoteDate: string;
  discount: number;
  notes: string;
  subject?: string;
  validUntil?: string;
  status: Quote["status"];
}

export interface User {
  id: string;
  name: string;
  role: "admin" | "user";
  email?: string;
  username?: string;
  force_password_change?: number | boolean;
  tenant_id?: string | null;
}

// Lot L4 (ADR-0100) : l'ancienne matrice RolePermissions (17 drapeaux, jamais lue, et contraire au serveur)
// est supprimée. Les droits se lisent dans `@/lib/permissions` (table unique).

export interface ViewFormat {
  quotes: "table" | "horizontal" | "block";
  invoices: "table" | "horizontal" | "block";
  clients: "table" | "horizontal" | "block";
  services: "table" | "horizontal" | "block";
  creditNotes: "table" | "horizontal" | "block";
}

/**
 * Valeurs de configuration par défaut assainies (J7 / P7).
 * Plus aucune valeur fictive ni dummy placeholder.
 */
export const DEFAULT_SETTINGS: Settings = {
  id: 1,
  companyName: "",
  legalForm: "SARL",
  nif: "",
  rccm: "",
  address: "",
  email: "",
  phone: "",
  bankName: "",
  bankAgency: "",
  accountNumber: "",
  swiftCode: "",
  iban: "",
  tvaRate: 18,
  tpsRate: 9.5,
  cssRate: 1,
  sessionTimeout: 60,
  invoicePrefix: "FAC",
  quotePrefix: "DEV",
  companyCode: "",
  mentionsLegales: null,
  logo: null,
  documentModel: null,
  documentColor: null,
  smtpFromEmail: null,
};
