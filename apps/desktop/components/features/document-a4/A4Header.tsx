"use client";

import * as React from "react";
import type { Settings } from "@/lib/store";
import { DefaultCompanyLogo } from "../common/DefaultCompanyLogo";
import { DEFAULT_COMPANY_LOGO_DATA_URI } from "@/lib/constants/company-logo";
import { formatDate } from "@/lib/utils";

export type DocumentType = "facture" | "devis" | "avoir";

interface A4HeaderProps {
  settings: Settings;
  type: DocumentType;
  docNumber: string;
  docDate: string;
  validUntil?: string | null;
  dueDate?: string | null;
  relatedInvoiceNumber?: string | null;
  /** « BROUILLON », « ANNULÉE »… */
  mark?: string | null;
}

// Date formatting centralized via @/lib/utils -> formatDate

function labelOf(type: DocumentType) {
  return type === "facture" ? "FACTURE" : type === "devis" ? "DEVIS" : "NOTE D'AVOIR";
}

export function A4Header({
  settings: s,
  type,
  docNumber,
  docDate,
  validUntil,
  dueDate,
  relatedInvoiceNumber,
  mark,
}: A4HeaderProps) {
  const effectiveLogo =
    s.logo && s.logo !== "/logo.png"
      ? s.logo
      : DEFAULT_COMPANY_LOGO_DATA_URI;
  const [logoError, setLogoError] = React.useState(false);

  React.useEffect(() => {
    setLogoError(false);
  }, [effectiveLogo]);

  return (
    <>
      <div className="flex justify-between items-start mb-4">
        {/* LEFT — Logo + Bloc entreprise */}
        <div className="flex items-start gap-3.5">
          {!logoError ? (
            <img
              src={effectiveLogo}
              alt="Logo"
              className="h-15 w-auto object-contain flex-shrink-0"
              onError={() => setLogoError(true)}
            />
          ) : (
            <div className="h-15 w-15 rounded-md flex items-center justify-center flex-shrink-0 text-brand-primary border border-brand-primary/15 bg-brand-primary/5">
              <DefaultCompanyLogo className="w-12 h-12" />
            </div>
          )}
          <div className="flex flex-col justify-center">
            {s.companyName && (
              <p className="text-sm font-bold text-brand-primary uppercase leading-tight tracking-wide">
                {s.companyName}
              </p>
            )}
            {s.legalForm && (
              <p className="text-[10px] text-slate-500 font-semibold tracking-wider mt-0.5">
                {s.legalForm}
              </p>
            )}
            {s.address && (
              <p className="text-[10px] text-slate-600 mt-0.5">{s.address}</p>
            )}
            {(s.phone || s.email) && (
              <p className="text-[10px] text-slate-600 mt-0.5">
                {[s.phone && `Tél : ${s.phone}`, s.email]
                  .filter(Boolean)
                  .join("  ·  ")}
              </p>
            )}
          </div>
        </div>

        {/* RIGHT — Type de document + N° complet + Dates */}
        <div className="text-right flex flex-col items-end gap-0.5">
          <p className="text-2xl font-bold text-slate-800 tracking-wider leading-none uppercase">
            {labelOf(type)}
          </p>
          <p className="text-[11px] font-semibold text-slate-800 mt-1 tracking-wide font-mono">
            {docNumber === "Sans numéro" ? docNumber : `N° ${docNumber}`}
          </p>
          {mark && (
            <p className="mt-1 px-2 py-0.5 border-2 border-red-700 text-red-700 text-[11px] font-bold tracking-widest rounded-sm">
              {mark}
            </p>
          )}
          <div className="w-full h-px bg-slate-200 my-1.5" />
          <p className="text-[10px] text-slate-600">
            Date d&apos;émission :{" "}
            <span className="font-bold text-slate-800">
              {formatDate(docDate)}
            </span>
          </p>
          {type === "devis" && validUntil && (
            <p className="text-[10px] text-slate-600 mt-0.5">
              Date de validité :{" "}
              <span className="font-bold text-slate-800">
                {formatDate(validUntil)}
              </span>
            </p>
          )}
          {dueDate && (
            <p className="text-[10px] text-slate-600 mt-0.5">
              Échéance :{" "}
              <span className="font-bold text-[var(--color-brand-accent)]">{formatDate(dueDate)}</span>
            </p>
          )}
          {type === "avoir" && relatedInvoiceNumber && (
            <p className="text-[10px] text-slate-600 mt-0.5">
              Réf. Facture liée :{" "}
              <span className="font-bold text-slate-800 font-mono">
                {relatedInvoiceNumber}
              </span>
            </p>
          )}
        </div>
      </div>

      {/* Séparateur pleine largeur */}
      <div
        className="w-full h-[2px] mb-4"
        style={{
          background:
            "linear-gradient(90deg, var(--color-brand-primary) 0%, var(--a4-line, #93c5fd) 60%, transparent 100%)",
        }}
      />
    </>
  );
}

