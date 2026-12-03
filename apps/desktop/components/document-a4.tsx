"use client";

import * as React from "react";
import { useStore } from "@/lib/store";
import type {
  InvoiceResponse,
  QuoteResponse,
  CreditNoteResponse,
} from "@/lib/types/api";
import { A4Header, type DocumentType } from "@/components/features/document-a4/A4Header";
import { A4FiscalSummary } from "@/components/features/document-a4/A4FiscalSummary";
import { A4Footer } from "@/components/features/document-a4/A4Footer";

// ─── Types ────────────────────────────────────────────────────────────────────

type SupportedDocument = InvoiceResponse | QuoteResponse | CreditNoteResponse;

export interface DocumentA4Props {
  data: SupportedDocument;
  type: DocumentType;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n: number): string {
  const safe = Number.isFinite(Number(n)) ? Number(n) : 0;
  const formatted = new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe);
  return formatted.replace(/\s/g, "\u00A0") + "\u00A0FCFA";
}

// ─── Component ────────────────────────────────────────────────────────────────

export function DocumentA4({ data, type }: DocumentA4Props) {
  const s = useStore((x) => x.settings);
  const invoices = useStore((x) => x.invoices);
  const clients = useStore((x) => x.clients);
  const creditNotes = useStore((x) => x.creditNotes);

  const relatedInvoiceNumber = React.useMemo(() => {
    if (type !== "avoir" || !("invoiceId" in data)) return undefined;
    const inv = invoices.find((i) => i.id === (data as CreditNoteResponse).invoiceId);
    return inv?.number || (data as CreditNoteResponse).invoiceId;
  }, [type, data, invoices]);

  const matchedClient = React.useMemo(() => {
    if (!clients || clients.length === 0) return null;
    const docClientId = data.clientId;
    const docClientName = (data.clientName || "").trim().toLowerCase();
    return (
      clients.find(
        (c) =>
          (docClientId && c.id === docClientId) ||
          (docClientName && (c.name || "").trim().toLowerCase() === docClientName)
      ) || null
    );
  }, [clients, data.clientId, data.clientName]);

  const safeItems = Array.isArray(data?.items) ? data.items : [];
  const safePayments = Array.isArray((data as InvoiceResponse)?.payments)
    ? (data as InvoiceResponse).payments
    : [];
  const totalPaid = safePayments.reduce((a, p) => a + (Number(p?.amount) || 0), 0);
  const totalCredited =
    type === "facture" && data?.id
      ? (creditNotes || [])
          .filter(
            (cn) =>
              cn.invoiceId === data.id &&
              !cn.deletedAt &&
              (cn.status || "").toLowerCase() !== "cancelled"
          )
          .reduce((sum, cn) => sum + (Number(cn.total) || 0), 0)
      : 0;
  const remaining = Math.max(0, (Number(data?.total) || 0) - totalPaid - totalCredited);
  const dueDate =
    "dueDate" in data ? (data as InvoiceResponse).dueDate : undefined;
  const discount =
    "discount" in data ? (Number((data as InvoiceResponse | QuoteResponse).discount) || 0) : 0;
  const notes =
    "notes" in data
      ? (data as InvoiceResponse | QuoteResponse).notes
      : undefined;
  const subject =
    "subject" in data
      ? (data as InvoiceResponse | QuoteResponse).subject
      : undefined;
  const validUntil =
    "validUntil" in data ? (data as QuoteResponse).validUntil : undefined;
  const reason =
    "reason" in data ? (data as CreditNoteResponse).reason : undefined;
  const rawClient = (data as any)?.client;
  const rawClientEmail =
    "clientEmail" in data
      ? (data as InvoiceResponse | QuoteResponse).clientEmail
      : undefined;
  const clientEmail = rawClientEmail || rawClient?.email || matchedClient?.email || undefined;
  const clientPhone = rawClient?.phone || matchedClient?.phone || undefined;
  const clientAddress = rawClient?.address || matchedClient?.address || undefined;
  const clientNif = rawClient?.nif || matchedClient?.nif || undefined;
  const clientRccm = rawClient?.rccm || matchedClient?.rccm || undefined;
  const clientName = data.clientName || rawClient?.name || matchedClient?.name || "Client";

  const tpsAmt = Number.isFinite(Number(data.tpsAmount)) ? Number(data.tpsAmount) : 0;
  const subtotalAmt = Number.isFinite(Number(data?.subtotal)) ? Number(data.subtotal) : 0;
  const netHT = Math.max(0, subtotalAmt - discount);

  // Aucune ligne blanche artificielle quand il y a déjà des articles (Correction 4.3)
  const padRows = safeItems.length > 0 ? 0 : 0;

  return (
    <>
      <style>{`
        .doc-a4 {
          font-family: 'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif !important;
          background: #ffffff !important;
          color: var(--color-brand-secondary) !important;
          -webkit-font-smoothing: antialiased;
          -moz-osx-font-smoothing: grayscale;
          text-rendering: optimizeLegibility;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .doc-a4 table { border-collapse: collapse; }

        .doc-a4 .tbl-head tr {
          background-color: var(--color-brand-primary) !important;
        }
        .doc-a4 .tbl-head th {
          color: #ffffff !important;
        }
        .doc-a4 .net-box {
          background-color: var(--color-brand-primary) !important;
        }
        .doc-a4 .net-box * {
          color: #ffffff !important;
        }

        @page { size: A4 portrait; margin: 0; }

        @media print {
          html, body {
            background: white !important;
            margin: 0 !important;
            padding: 0 !important;
            height: auto !important;
            overflow: visible !important;
          }
          body * { visibility: hidden; }
          .doc-a4, .doc-a4 * { visibility: visible; }
          .doc-a4 {
            position: relative !important;
            left: 0 !important;
            top: 0 !important;
            width: 210mm !important;
            min-height: 296mm !important;
            max-height: 296.5mm !important;
            height: 296.5mm !important;
            padding: 12mm 14mm !important;
            margin: 0 auto !important;
            box-shadow: none !important;
            overflow: hidden !important;
          }
          .doc-a4 thead {
            display: table-header-group !important;
          }
          .doc-a4 tr, .doc-a4 .closing-block {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .no-print, nav, aside, button, header,
          .sidebar, .topbar, [data-sidebar] { display: none !important; }
        }
      `}</style>

      {/* ── A4 SHEET (SINGLE PAGE MASTERED 210mm × 297mm) ─────────────────────── */}
      <div
        id="printable-a4-document"
        className={[
          "doc-a4 a4-page",
          "w-[210mm] min-h-[296mm]",
          "flex flex-col justify-between",
          "bg-white text-black",
          "p-[14mm]",
          "box-border mx-auto",
          "shadow-xl print:shadow-none print:m-0",
        ].join(" ")}
        style={{
          width: "210mm",
          minWidth: "210mm",
          minHeight: "296mm",
          maxHeight: "296.5mm",
          color: "var(--color-brand-secondary)",
          background: "#ffffff",
        }}
      >
        <div className="flex-1 flex flex-col">
          {/* 1 · HEADER */}
          <A4Header
            settings={s}
            type={type}
            docNumber={data.number}
            docDate={data.date}
            validUntil={validUntil}
            dueDate={dueDate}
            relatedInvoiceNumber={relatedInvoiceNumber}
          />

          {/* 2 · DESTINATAIRE COMPLET & OBJET */}
          <div className="flex justify-end mb-4">
            <div className="bg-slate-50 border border-slate-200/80 rounded-md px-3.5 py-2.5 min-w-[245px] max-w-[330px]">
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1">
                Destinataire
              </p>
              <p className="text-sm font-bold text-brand-primary leading-tight">
                {clientName}
              </p>
              {clientAddress && (
                <p className="text-[10px] text-slate-600 mt-1 leading-snug">
                  {clientAddress}
                </p>
              )}
              {(clientPhone || clientEmail) && (
                <p className="text-[10px] text-slate-600 mt-0.5 leading-snug">
                  {[clientPhone ? `Tél : ${clientPhone}` : null, clientEmail]
                    .filter(Boolean)
                    .join(" • ")}
                </p>
              )}
              {(clientNif || clientRccm) && (
                <p className="text-[10px] font-semibold text-slate-700 mt-1.5 pt-1.5 border-t border-slate-200 leading-snug">
                  {[
                    clientNif ? `NIF : ${clientNif}` : null,
                    clientRccm ? `RCCM : ${clientRccm}` : null,
                  ]
                    .filter(Boolean)
                    .join(" • ")}
                </p>
              )}
            </div>
          </div>

          {((type === "avoir" && (reason || subject)) ||
            (type !== "avoir" && Boolean(subject && subject.trim() !== ""))) && (
            <div className="mb-4 px-3 py-2 rounded-r bg-slate-50/90 border-l-3 border-brand-primary">
              <p className="text-[11px] text-slate-800">
                <span className="font-bold">
                  {type === "avoir" ? "Motif de l'avoir :" : "Objet :"}
                </span>{" "}
                <span className="font-semibold">
                  {type === "avoir" ? reason || subject : subject}
                </span>
              </p>
            </div>
          )}

          {/* 3 · ITEMS TABLE */}
          <div className="min-h-0">
            <table
              className="w-full table-fixed border-collapse border border-slate-200/70"
              style={{ tableLayout: "fixed", borderCollapse: "collapse" }}
            >
              <colgroup>
                <col style={{ width: "50%" }} />
                <col style={{ width: "12%" }} />
                <col style={{ width: "18%" }} />
                <col style={{ width: "20%" }} />
              </colgroup>
              <thead className="table-header-group tbl-head">
                <tr style={{ backgroundColor: "var(--color-brand-secondary)" }}>
                  <th className="text-left py-2.5 px-3.5 font-semibold uppercase tracking-wider text-white text-[11px]">
                    Désignation
                  </th>
                  <th className="text-center py-2.5 px-3 font-semibold uppercase tracking-wider text-white text-[11px]">
                    Qté
                  </th>
                  <th className="text-right py-2.5 px-3.5 font-semibold uppercase tracking-wider text-white text-[11px]">
                    P.U (HT)
                  </th>
                  <th className="text-right py-2.5 px-3.5 font-semibold uppercase tracking-wider text-white text-[11px]">
                    Total (HT)
                  </th>
                </tr>
              </thead>
              <tbody className="table-row-group">
                {safeItems.map((item) => {
                  const lineTotal = Number.isFinite(Number(item.total))
                    ? Number(item.total)
                    : Math.round((Number(item.quantity) || 0) * (Number(item.unitPrice) || 0));

                  return (
                    <tr
                      key={item.id}
                      className="border-b border-slate-200/80 print:break-inside-avoid"
                      style={{
                        backgroundColor: "#fff",
                        breakInside: "avoid",
                        pageBreakInside: "avoid",
                      }}
                    >
                      <td className="py-2 px-3.5 align-top font-semibold text-slate-800 break-words whitespace-normal text-[11px] leading-snug">
                        {item.description}
                      </td>
                      <td className="py-2 px-3 text-center tabular-nums text-slate-700 font-medium align-top text-[11px] leading-snug">
                        {item.quantity}
                      </td>
                      <td className="py-2 px-3.5 text-right tabular-nums text-slate-700 font-medium align-top text-[11px] leading-snug">
                        {fmt(item.unitPrice)}
                      </td>
                      <td className="py-2 px-3.5 text-right tabular-nums font-bold text-slate-900 align-top text-[11px] leading-snug">
                        {fmt(lineTotal)}
                      </td>
                    </tr>
                  );
                })}
                {Array.from({ length: padRows }).map((_, i) => (
                  <tr
                    key={`pad-${i}`}
                    className="border-b border-slate-100 print:break-inside-avoid"
                    style={{ backgroundColor: "#fff" }}
                  >
                    <td
                      className="py-2 px-3.5 text-transparent select-none break-words text-[11px]"
                      aria-hidden="true"
                    >
                      .
                    </td>
                    <td className="py-2 px-3" />
                    <td className="py-2 px-3.5" />
                    <td className="py-2 px-3.5" />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 4 · TOTAUX & FISCALITÉ */}
          <A4FiscalSummary
            settings={s}
            type={type}
            subtotal={data.subtotal}
            discount={discount}
            netHT={netHT}
            cssAmount={data.cssAmount}
            tpsAmount={tpsAmt}
            tvaAmount={data.tvaAmount}
            total={data.total}
            totalPaid={totalPaid}
            remaining={remaining}
            payments={safePayments}
            formatCurrency={fmt}
            notes={notes || s.mentionsLegales}
          />
        </div>

        {/* 5 · FOOTER LÉGAL */}
        <A4Footer settings={s} />
      </div>
    </>
  );
}
