"use client";

import React from "react";
import ReactPDF from "@react-pdf/renderer";
const { Document, Page, Text, View, Image } = ReactPDF;
import { type Quote, type Invoice, type Settings, type CreditNote } from "@/lib/store";
import { formatDate } from "@/lib/utils";
import { amountInWordsFCFA } from "@/lib/utils/amount-in-words";
import { pdfStyles as styles } from "@/components/pdf/pdf-styles";
import { deriveCompanyCity } from "@/lib/constants/company";
import { DEFAULT_COMPANY_LOGO_DATA_URI } from "@/lib/constants/company-logo";
import { documentNetHT } from "@/lib/utils/tax-rate";
import { buildPrintableView, type PrintableView } from "@/lib/utils/printable-document";

type DocumentData = Quote | Invoice | CreditNote;

/**
 * Montant FCFA pour le PDF. Intl fr-FR sépare les milliers par U+202F (espace fine insécable) :
 * absente des polices du PDF, elle s'imprimait « / ». On la remplace, comme U+00A0, par une espace.
 */
export function formatCurrencyPDF(amount: number): string {
  return (
    new Intl.NumberFormat("fr-FR", {
      style: "decimal",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })
      .format(Math.round(amount))
      .replace(/[\u00a0\u202f]/g, " ") + " FCFA"
  );
}

/**
 * Net HT imprimé (audit 27/12, ADR-0106) : HT brut moins remise, comme l'aperçu A4, les fiches et les exports. La
 * remise d'un avoir est retrouvée à partir de son total (`documentDiscount`).
 */
export function computePdfNetHT(doc: DocumentData): number {
  return documentNetHT(doc);
}

/**
 * Empreinte interne du document (contrôle de cohérence local). Ce n'est PAS un code de certification
 * fiscale : l'ancien préfixe « DGI-VAL » laissait croire à une validation par l'administration.
 */
export function generateHash(doc: DocumentData, type: string): string {
  const inputStr = `${type}-${doc.number || ""}-${doc.date || ""}-${doc.total || 0}`;
  let hash = 0;
  for (let i = 0; i < inputStr.length; i++) {
    hash = (hash << 5) - hash + inputStr.charCodeAt(i);
    hash = hash & hash;
  }
  const hexHash = Math.abs(hash).toString(16).toUpperCase().padStart(8, "0");
  return `Empreinte interne (non fiscale) : ${hexHash.substring(0, 4)}-${hexHash.substring(4, 8)}-${(
    Math.round(doc.total) % 997
  )
    .toString()
    .padStart(3, "0")}`;
}

export interface PDFDocumentProps {
  document: DocumentData;
  type: "devis" | "facture" | "avoir";
  settings: Settings;
  /** Montants, client et mentions, calculés comme pour l'aperçu A4 (`buildPrintableView`). */
  view?: PrintableView;
}

export const PDFDocument = ({
  document,
  type,
  settings,
  view = buildPrintableView(document, type, { settings }),
}: PDFDocumentProps) => {
  const hash = generateHash(document, type);
  const docTypeLabel =
    type === "devis" ? "DEVIS" : type === "facture" ? "FACTURE" : "NOTE D'AVOIR";
  const companyCity = deriveCompanyCity(settings.address);
  const { client, payment } = view;
  const hasBank = Boolean(
    settings.bankName || settings.bankAgency || settings.accountNumber || settings.swiftCode || settings.iban
  );

  const netLabel =
    type === "devis"
      ? "TOTAL ESTIMÉ"
      : type === "avoir"
      ? "AVOIR TTC (CRÉDIT)"
      : "TOTAL TTC";

  return (
    <Document title={`${type.toUpperCase()}_${view.number}`}>
      <Page size="A4" style={styles.page}>
        {/* ── 1. EN-TÊTE ── */}
        <View style={styles.header}>
          <View style={styles.logoSection}>
            {/* Sans logo importé : logo par défaut, comme l'aperçu des Paramètres et l'impression A4
                (buildPrintHtml), et non plus un cadre « LOGO ». */}
            <Image src={settings.logo || DEFAULT_COMPANY_LOGO_DATA_URI} style={styles.logo} />
            <View>
              <Text style={styles.companyName}>{settings.companyName || "ENTREPRISE"}</Text>
              {settings.legalForm && (
                <Text style={styles.companyDetails}>{settings.legalForm}</Text>
              )}
              {settings.address && (
                <Text style={styles.companyDetails}>{settings.address}</Text>
              )}
              {(settings.phone || settings.email) && (
                <Text style={styles.companyDetails}>
                  {[settings.phone && `Tél: ${settings.phone}`, settings.email]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              )}
            </View>
          </View>

          <View style={styles.docTypeSection}>
            <View style={styles.docHeaderContainer}>
              <Text style={styles.docType}>{docTypeLabel}</Text>
              <Text style={styles.docNumber}>{view.number === "Sans numéro" ? view.number : `N° ${view.number}`}</Text>
            </View>
            {view.mark && <Text style={styles.markText}>{view.mark}</Text>}
            <Text style={styles.dateText}>
              {companyCity}, le {formatDate(document.date)}
            </Text>
            {view.validUntil && (
              <Text style={styles.dateText}>Date de validité : {formatDate(view.validUntil)}</Text>
            )}
            {view.dueDate && <Text style={styles.accentText}>Échéance : {formatDate(view.dueDate)}</Text>}
            {view.relatedInvoiceNumber && (
              <Text style={styles.dateText}>Réf. Facture liée : {view.relatedInvoiceNumber}</Text>
            )}
          </View>
        </View>

        {/* ── 2. DESTINATAIRE & OBJET ── */}
        <View style={styles.metaGrid}>
          <View style={styles.recipientBox}>
            <Text style={styles.recipientLabel}>Client destinataire</Text>
            <Text style={styles.recipientName}>{client.name}</Text>
            {client.address && <Text style={styles.recipientSub}>{client.address}</Text>}
            {(client.phone || client.email) && (
              <Text style={styles.recipientSub}>
                {[client.phone && `Tél : ${client.phone}`, client.email].filter(Boolean).join(" · ")}
              </Text>
            )}
            {(client.nif || client.rccm) && (
              <Text style={styles.recipientSub}>
                {[client.nif && `NIF : ${client.nif}`, client.rccm && `RCCM : ${client.rccm}`].filter(Boolean).join(" · ")}
              </Text>
            )}
          </View>
        </View>

        {view.subject && (
          <View style={styles.subjectBox}>
            <Text style={styles.subjectText}>
              <Text style={{ fontWeight: "bold" }}>{type === "avoir" ? "Motif de l'avoir : " : "Objet : "}</Text>
              {view.subject}
            </Text>
          </View>
        )}

        {/* ── 3. TABLEAU DES PRESTATIONS ── */}
        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <View style={styles.colDescription}>
              <Text style={styles.tableHeaderText}>Désignation</Text>
            </View>
            <View style={styles.colQty}>
              <Text style={styles.tableHeaderText}>Qté</Text>
            </View>
            <View style={styles.colPrice}>
              <Text style={styles.tableHeaderText}>P.U (HT)</Text>
            </View>
            <View style={styles.colTotal}>
              <Text style={styles.tableHeaderText}>Total (HT)</Text>
            </View>
          </View>

          {document.items.map((item, index) => (
            <View key={index} style={styles.tableRow} wrap={false}>
              <View style={styles.colDescription}>
                <Text style={styles.rowText}>{item.description}</Text>
              </View>
              <View style={styles.colQty}>
                <Text style={styles.rowText}>{item.quantity}</Text>
              </View>
              <View style={styles.colPrice}>
                <Text style={styles.rowText}>{formatCurrencyPDF(item.unitPrice)}</Text>
              </View>
              <View style={styles.colTotal}>
                <Text style={styles.rowTextBold}>{formatCurrencyPDF(item.total)}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* ── 4. CASCADE FISCALE DGI & TOTAUX ── */}
        <View style={styles.totalsSection} wrap={false}>
          <View style={styles.totalsContainer}>
            <View style={styles.totalCol}>
              <Text style={styles.totalLabel}>Brut HT</Text>
              <Text style={styles.totalVal}>{formatCurrencyPDF(view.subtotal)}</Text>
            </View>
            {view.discount > 0 && (
              <View style={styles.totalCol}>
                <Text style={styles.totalLabel}>Remise</Text>
                <Text style={styles.totalVal}>− {formatCurrencyPDF(view.discount)}</Text>
              </View>
            )}
            <View style={styles.totalCol}>
              <Text style={styles.totalLabel}>Net HT</Text>
              <Text style={styles.totalVal}>{formatCurrencyPDF(view.netHT)}</Text>
            </View>
            {view.taxes.map((tax) => (
              <View key={tax.key} style={styles.totalCol}>
                <Text style={styles.totalLabel}>{tax.label.replace(/[\u00a0\u202f]/g, " ")}</Text>
                <Text style={styles.totalVal}>{formatCurrencyPDF(tax.amount)}</Text>
              </View>
            ))}
            <View style={styles.totalColFinal}>
              <Text style={styles.totalLabelFinal}>{netLabel}</Text>
              <Text style={styles.totalValFinal}>{formatCurrencyPDF(document.total)}</Text>
            </View>
          </View>
        </View>

        {payment && (payment.paid > 0 || payment.credited > 0) && (
          <View style={styles.paymentLine} wrap={false}>
            <Text style={styles.rowTextBold}>
              {[
                `Total réglé : ${formatCurrencyPDF(payment.paid)}`,
                payment.credited > 0 ? `Avoirs déduits : ${formatCurrencyPDF(payment.credited)}` : null,
                `Reste à payer : ${formatCurrencyPDF(payment.remaining)}`,
              ]
                .filter(Boolean)
                .join("   ·   ")}
            </Text>
          </View>
        )}

        {/* ── 5. ARRÊTÉ DU DOCUMENT EN TOUTES LETTRES ── */}
        <View style={styles.arrestationBox} wrap={false}>
          <Text style={styles.arrestationText}>
            Arrêté{" "}
            {type === "devis"
              ? "le présent devis à la somme estimative de"
              : type === "avoir"
              ? "la présente note d'avoir à la somme de"
              : "la présente facture à la somme de"}{" "}
            : {amountInWordsFCFA(document.total)} ({formatCurrencyPDF(document.total)}).
          </Text>
        </View>

        {/* ── 6. COORDONNÉES BANCAIRES & MODALITÉS ── */}
        {(hasBank || view.notes) && (
          <View style={styles.bottomGrid} wrap={false}>
            {hasBank && (
              <View style={styles.bankBox}>
                <Text style={styles.bankTitle}>Coordonnées pour Virement Bancaire</Text>
                <View style={styles.bankText}>
                  {(
                    [
                      ["Banque", settings.bankName],
                      ["Agence", settings.bankAgency],
                      ["N° Compte", settings.accountNumber],
                      ["SWIFT/BIC", settings.swiftCode],
                      ["IBAN/RIB", settings.iban],
                    ] as const
                  ).map(([label, value]) =>
                    value ? (
                      <Text key={label}>
                        <Text style={{ fontWeight: "bold" }}>{label} : </Text>
                        {value}
                      </Text>
                    ) : null
                  )}
                </View>
              </View>
            )}
            {/* Aucune condition inventée : « au comptant » s'imprimait sur des factures à 30 jours. */}
            {view.notes && (
              <View style={styles.conditionsBox}>
                <Text style={styles.bankTitle}>Conditions & Notes</Text>
                <View style={styles.bankText}>
                  <Text>{view.notes}</Text>
                </View>
              </View>
            )}
          </View>
        )}

        {/* ── 7. SIGNATURE ── */}
        <View style={styles.signatureSection} wrap={false}>
          <View style={styles.signatureBox}>
            <Text style={styles.signatureTitle}>La Direction</Text>
            <View style={styles.signatureLine} />
            <Text style={styles.signatureSub}>Cachet & Signature autorisée</Text>
          </View>
        </View>

        {/* ── 8. PIED DE PAGE LÉGAL & HASH ── */}
        <View style={styles.footer} wrap={false}>
          <Text style={styles.footerCompany}>
            {(settings.companyName || "ENTREPRISE").toUpperCase()}
          </Text>
          <Text style={styles.footerText}>
            {[
              settings.legalForm,
              settings.nif ? `NIF : ${settings.nif}` : null,
              settings.rccm ? `RCCM : ${settings.rccm}` : null,
              settings.phone ? `Tél : ${settings.phone}` : null,
              settings.email,
            ]
              .filter(Boolean)
              .join(" | ")}
          </Text>
          <Text style={styles.footerHash}>{hash}</Text>
        </View>
      </Page>
    </Document>
  );
};
