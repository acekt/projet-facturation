"use client";

import * as React from "react";
import { useStore, type Settings } from "@/lib/store";
import type {
  InvoiceResponse,
  QuoteResponse,
  CreditNoteResponse,
} from "@/lib/types/api";
import { A4Header, type DocumentType } from "@/components/features/document-a4/A4Header";
import { A4FiscalSummary } from "@/components/features/document-a4/A4FiscalSummary";
import { A4Footer } from "@/components/features/document-a4/A4Footer";
import { SHEET_MODELS } from "@/components/features/document-a4/models";
import { chosenColor, documentModel, sheetPalette } from "@/lib/utils/document-model";
import { buildPrintableView, type PrintableDocument } from "@/lib/utils/printable-document";
import { buildSheetContent, formatSheetAmount as fmt } from "@/lib/utils/sheet-content";

// ─── Types ────────────────────────────────────────────────────────────────────

type SupportedDocument = InvoiceResponse | QuoteResponse | CreditNoteResponse;

export interface DocumentA4Props {
  data: SupportedDocument;
  type: DocumentType;
  /** Vignette d'une liste : la feuille n'a pas l'identifiant que l'impression et l'export PDF recherchent. */
  thumbnail?: boolean;
  /** Réglages pas encore enregistrés, pour l'aperçu des paramètres et de l'installation. Par défaut, ceux de l'entreprise. */
  settings?: Settings;
}

// ─── Styles ───────────────────────────────────────────────────────────────────

/** Communs à tous les modèles. L'impression et le PDF les relisent dans la page (`collectDocumentCss`). */
const SHEET_CSS = `
  .doc-a4 {
    font-family: var(--a4-font, 'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif) !important;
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
      max-height: none !important;
      height: auto !important;
      padding: 12mm 14mm !important;
      -webkit-box-decoration-break: clone;
      box-decoration-break: clone;
      margin: 0 auto !important;
      box-shadow: none !important;
      overflow: visible !important;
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
`;

// ─── Component ────────────────────────────────────────────────────────────────

export function DocumentA4({ data, type, thumbnail = false, settings }: DocumentA4Props) {
  const stored = useStore((x) => x.settings);
  const s = settings ?? stored;
  const invoices = useStore((x) => x.invoices);
  const clients = useStore((x) => x.clients);
  const creditNotes = useStore((x) => x.creditNotes);

  const view = React.useMemo(
    () => buildPrintableView(data as PrintableDocument, type, { settings: s, clients, invoices, creditNotes }),
    [data, type, s, clients, invoices, creditNotes]
  );

  // Modèle et couleur de l'entreprise (ADR-0110). Sans choix, la suite dessine la feuille d'origine, au pixel près.
  const model = documentModel(s?.documentModel);
  const color = chosenColor(s?.documentColor) ?? model.color;
  const palette = React.useMemo(() => sheetPalette(color), [color]);
  const drawn = SHEET_MODELS[model.id];
  if (drawn) {
    return (
      <>
        <style>{SHEET_CSS}</style>
        <div
          id={thumbnail ? undefined : "printable-a4-document"}
          className="doc-a4 a4-page relative mx-auto box-border flex min-h-[296mm] w-[210mm] min-w-[210mm] flex-col bg-white px-[14mm] py-[12mm] lining-nums tabular-nums shadow-xl print:m-0 print:shadow-none"
          style={{
            "--a4-font": drawn.font,
            "--a4-fill": palette.fill,
            "--a4-on-fill": palette.onFill,
            "--a4-ink": palette.ink,
            "--a4-soft": palette.soft,
            "--a4-line": palette.line,
            "--a4-muted": "#545e72",
            "--color-brand-secondary": "#1c2433",
          } as React.CSSProperties}
        >
          <drawn.Layout sheet={buildSheetContent(data as PrintableDocument, type, view, s)} />
        </div>
      </>
    );
  }

  const { client } = view;
  const safeItems = Array.isArray(data?.items) ? data.items : [];
  const tint = color === model.color ? undefined : {
    "--color-brand-primary": palette.ink,
    "--color-brand-secondary": palette.ink,
    "--color-brand-accent": palette.ink,
    "--a4-line": palette.line,
  } as React.CSSProperties;

  return (
    <>
      <style>{SHEET_CSS}</style>

      {/* ── Feuille A4 : une page, ou plusieurs si les lignes ne tiennent pas ── */}
      <div
        id={thumbnail ? undefined : "printable-a4-document"}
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
          color: "var(--color-brand-secondary)",
          background: "#ffffff",
          ...tint,
        }}
      >
        <div className="flex-1 flex flex-col">
          {/* 1 · HEADER */}
          <A4Header
            settings={s}
            type={type}
            docNumber={view.number}
            docDate={data.date}
            validUntil={view.validUntil}
            dueDate={view.dueDate}
            relatedInvoiceNumber={view.relatedInvoiceNumber}
            mark={view.mark}
          />

          {/* 2 · DESTINATAIRE COMPLET & OBJET */}
          <div className="flex justify-end mb-4">
            <div className="bg-slate-50 border border-slate-200/80 rounded-md px-3.5 py-2.5 min-w-[245px] max-w-[330px]">
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1">
                Destinataire
              </p>
              <p className="text-sm font-bold text-brand-primary leading-tight">
                {client.name}
              </p>
              {client.address && (
                <p className="text-[10px] text-slate-600 mt-1 leading-snug">
                  {client.address}
                </p>
              )}
              {(client.phone || client.email) && (
                <p className="text-[10px] text-slate-600 mt-0.5 leading-snug">
                  {[client.phone ? `Tél : ${client.phone}` : null, client.email]
                    .filter(Boolean)
                    .join(" • ")}
                </p>
              )}
              {(client.nif || client.rccm) && (
                <p className="text-[10px] font-semibold text-slate-700 mt-1.5 pt-1.5 border-t border-slate-200 leading-snug">
                  {[
                    client.nif ? `NIF : ${client.nif}` : null,
                    client.rccm ? `RCCM : ${client.rccm}` : null,
                  ]
                    .filter(Boolean)
                    .join(" • ")}
                </p>
              )}
            </div>
          </div>

          {view.subject && (
            <div className="mb-4 px-3 py-2 rounded-r bg-slate-50/90 border-l-3 border-brand-primary">
              <p className="text-[11px] text-slate-800">
                <span className="font-bold">{type === "avoir" ? "Motif de l'avoir :" : "Objet :"}</span>{" "}
                <span className="font-semibold">{view.subject}</span>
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
              </tbody>
            </table>
          </div>

          {/* 4 · TOTAUX & FISCALITÉ */}
          <A4FiscalSummary settings={s} type={type} view={view} formatCurrency={fmt} />
        </div>

        {/* 5 · FOOTER LÉGAL */}
        <A4Footer settings={s} />
      </div>
    </>
  );
}
