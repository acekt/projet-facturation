"use client";

import * as React from "react";
import type { Settings } from "@/lib/store";
import type { DocumentType } from "./A4Header";
import { amountInWordsFCFA } from "@/lib/utils/amount-in-words";
import { formatDate } from "@/lib/utils";

interface A4FiscalSummaryProps {
  settings: Settings;
  type: DocumentType;
  subtotal: number;
  discount: number;
  netHT: number;
  cssAmount: number;
  tpsAmount: number;
  tvaAmount: number;
  total: number;
  totalPaid: number;
  remaining: number;
  payments?: { date: string; amount: number; paymentMethod?: string; reference?: string | null }[];
  formatCurrency: (n: number) => string;
  notes?: string | null;
}

export function A4FiscalSummary({
  settings: s,
  type,
  subtotal,
  discount,
  netHT,
  cssAmount,
  tpsAmount,
  tvaAmount,
  total,
  totalPaid,
  remaining,
  payments = [],
  formatCurrency: fmt,
  notes,
}: A4FiscalSummaryProps) {
  const safeSubtotal = Number.isFinite(Number(subtotal)) ? Number(subtotal) : 0;
  const safeDiscount = Number.isFinite(Number(discount)) ? Number(discount) : 0;
  const safeNetHT = Number.isFinite(Number(netHT)) ? Number(netHT) : Math.max(0, safeSubtotal - safeDiscount);
  const safeCss = Number.isFinite(Number(cssAmount)) ? Number(cssAmount) : 0;
  const safeTps = Number.isFinite(Number(tpsAmount)) ? Number(tpsAmount) : 0;
  const safeTva = Number.isFinite(Number(tvaAmount)) ? Number(tvaAmount) : 0;
  const safeTotal = Number.isFinite(Number(total)) ? Number(total) : 0;
  const safeTotalPaid = Number.isFinite(Number(totalPaid)) ? Number(totalPaid) : 0;
  const safeRemaining = Number.isFinite(Number(remaining)) ? Number(remaining) : Math.max(0, safeTotal - safeTotalPaid);

  let sanitizedNotes = notes
    ? notes.replace(/date démission/gi, "date d'émission")
    : notes;

  if (
    (type === "facture" || type as string === "invoice") &&
    sanitizedNotes &&
    /proposition commerciale valable/i.test(sanitizedNotes)
  ) {
    sanitizedNotes = "Paiement à 30 jours à compter de la date d'émission. Tout retard de paiement donnera lieu au versement de pénalités de retard selon la réglementation en vigueur.";
  }

  return (
    <div
      className="grid grid-cols-2 mt-4 pt-3.5 border-t border-slate-200/80 gap-6 print:break-inside-avoid closing-block"
      style={{ breakInside: "avoid", pageBreakInside: "avoid" }}
    >
      {/* ─ COLONNE GAUCHE : BANQUE & SIGNATURE ─ */}
      <div className="flex flex-col gap-2.5">
        {/* Encadré Bancaire (uniquement si configuré dans les paramètres) */}
        {(s.bankName || s.bankAgency || s.accountNumber || s.swiftCode || s.iban) && (
          <div className="border border-slate-200 rounded-md px-3 py-2 bg-slate-50">
            <p className="text-[10px] font-bold uppercase tracking-wider text-brand-primary mb-1">
              Coordonnées pour Virement Bancaire
            </p>
            <div className="text-[10px] text-slate-700 space-y-0.5 leading-snug">
              {s.bankName && (
                <p>
                  <span className="font-bold text-slate-800">Banque :</span> {s.bankName}
                </p>
              )}
              {s.bankAgency && (
                <p>
                  <span className="font-bold text-slate-800">Agence :</span> {s.bankAgency}
                </p>
              )}
              {s.accountNumber && (
                <p>
                  <span className="font-bold text-slate-800">N° Compte :</span>{" "}
                  <span className="font-mono font-semibold">{s.accountNumber}</span>
                </p>
              )}
              {s.swiftCode && (
                <p>
                  <span className="font-bold text-slate-800">SWIFT/BIC :</span>{" "}
                  <span className="font-mono font-semibold">{s.swiftCode}</span>
                </p>
              )}
              {s.iban && (
                <p>
                  <span className="font-bold text-slate-800">IBAN/RIB :</span>{" "}
                  <span className="font-mono text-[10px] font-semibold">{s.iban}</span>
                </p>
              )}
            </div>
          </div>
        )}

        {/* Conditions & Modalités de règlement (uniquement si renseignées dans le document ou les paramètres) */}
        {sanitizedNotes && sanitizedNotes.trim() !== "" && (
          <div className="text-[10px] text-slate-600 flex flex-col gap-1">
            <div className="p-2 rounded-md bg-slate-50 border border-slate-200">
              <p className="font-bold text-slate-800 uppercase text-[9px] tracking-wider mb-0.5">
                {type === "avoir" ? "Modalités de remboursement" : "Conditions & Notes"}
              </p>
              <p className="text-[10px] text-slate-700 whitespace-pre-line leading-relaxed">
                {sanitizedNotes.trim()}
              </p>
            </div>
          </div>
        )}

        {/* Arrêté légal du montant en toutes lettres */}
        <div className="p-2.5 rounded-md bg-slate-50 border-l-3 border-brand-primary text-[10px] text-slate-800 leading-snug">
          <span className="font-bold">
            Arrêté{" "}
            {type === "devis"
              ? "le présent devis à la somme estimative de"
              : type === "avoir"
                ? "la présente note d'avoir à la somme de"
                : "la présente facture à la somme de"}{" "}
            :
          </span>{" "}
          <span className="font-bold text-brand-primary">{amountInWordsFCFA(safeTotal)}</span> ({fmt(safeTotal)}).
        </div>

        {/* Signature */}
        <div className="mt-1">
          <p className="text-[10px] font-semibold text-brand-primary uppercase tracking-wider">
            La Direction
          </p>
          <div className="border-b border-slate-300 w-36 mt-5 mb-1" />
          <p className="text-[9px] text-slate-500 font-medium">Cachet &amp; Signature autorisée</p>
        </div>
      </div>

      {/* ─ COLONNE DROITE : TOTAUX DYNAMIQUES ─ */}
      <div className="flex flex-col items-end">
        <div className="w-[265px]">
          {/* Lignes standards */}
          <div className="text-[10px] mb-2 space-y-0.5">
            <div className="flex justify-between py-1 border-b border-slate-200/70">
              <span className="text-slate-600 font-medium">Brut HT</span>
              <span className="font-bold text-slate-900 tabular-nums font-mono">
                {fmt(safeSubtotal)}
              </span>
            </div>
            {safeDiscount > 0 && (
              <div className="flex justify-between py-1 border-b border-slate-200/70">
                <span className="text-slate-600 font-medium">Remise</span>
                <span className="font-bold text-slate-700 tabular-nums font-mono">
                  − {fmt(safeDiscount)}
                </span>
              </div>
            )}
            <div className="flex justify-between py-1 border-b border-slate-200/70">
              <span className="text-slate-600 font-medium">Net HT</span>
              <span className="font-bold text-slate-900 tabular-nums font-mono">
                {fmt(safeNetHT)}
              </span>
            </div>
            {safeCss > 0 && (
              <div className="flex justify-between py-1 border-b border-slate-200/70">
                <span className="text-slate-600 font-medium">
                  CSS ({s.cssRate || 1}%)
                </span>
                <span className="font-bold text-slate-900 tabular-nums font-mono">
                  {fmt(safeCss)}
                </span>
              </div>
            )}
            {safeTps > 0 && (
              <div className="flex justify-between py-1 border-b border-slate-200/70">
                <span className="text-slate-600 font-medium">
                  TPS ({s.tpsRate || 9.5}%)
                </span>
                <span className="font-bold text-slate-900 tabular-nums font-mono">
                  {fmt(safeTps)}
                </span>
              </div>
            )}
            {safeTva > 0 && (
              <div className="flex justify-between py-1 border-b border-slate-200/70">
                <span className="text-slate-600 font-medium">
                  TVA ({s.tvaRate || 18}%)
                </span>
                <span className="font-bold text-slate-900 tabular-nums font-mono">
                  {fmt(safeTva)}
                </span>
              </div>
            )}
          </div>

          {/* LOGIQUE CONDITIONNELLE (DEVIS vs AVOIR vs FACTURE) */}
          {type === "devis" ? (
            <div className="mt-1.5 bg-slate-50 border border-slate-200 p-2.5 rounded-lg flex justify-between items-center print:break-inside-avoid">
              <span className="text-[11px] font-bold text-slate-800 uppercase tracking-wider">
                Total Estimé TTC
              </span>
              <span className="text-sm font-bold text-slate-900 tabular-nums font-mono leading-none">
                {fmt(safeTotal)}
              </span>
            </div>
          ) : type === "avoir" ? (
            <div className="mt-1.5 bg-orange-50 border border-orange-200/60 p-2.5 rounded-lg flex justify-between items-center print:break-inside-avoid">
              <span className="text-[11px] font-bold text-orange-800 uppercase tracking-wider">
                Montant Avoir TTC (Crédit)
              </span>
              <span className="text-sm font-bold text-orange-900 tabular-nums font-mono leading-none">
                {fmt(safeTotal)}
              </span>
            </div>
          ) : (
            <div className="mt-1.5">
              <div className="bg-brand-primary rounded-md px-3 py-2 flex justify-between items-center net-box">
                <span className="text-[11px] font-bold text-white uppercase tracking-wider">
                  Total TTC
                </span>
                <span className="text-sm font-bold text-white tabular-nums font-mono leading-none">
                  {fmt(safeTotal)}
                </span>
              </div>

              {/* Lignes de paiements (Réglé & Reste) */}
              <div className="mt-2 text-[10px] flex flex-col gap-1 px-1 pt-0.5">
                {payments.length > 0 ? (
                  <>
                    <div className="text-slate-600 font-bold mb-0.5 border-b border-slate-200 pb-0.5">
                      Détail des règlements :
                    </div>
                    {payments.map((p, i) => (
                      <div key={i} className="flex justify-between items-center text-[10px] pl-1">
                        <span className="text-slate-600">
                          {formatDate(p.date)} · {p.paymentMethod}
                        </span>
                        <span className="text-slate-800 font-bold tabular-nums font-mono">+{fmt(Number.isFinite(Number(p.amount)) ? Number(p.amount) : 0)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between items-center mt-1 pt-1 border-t border-slate-200">
                      <span className="text-slate-700 font-bold">Total Réglé</span>
                      <span className="text-slate-800 font-bold tabular-nums font-mono">
                        {fmt(safeTotalPaid)}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between items-center">
                    <span className="text-slate-600 font-semibold">Réglé</span>
                    <span className="text-slate-800 font-bold tabular-nums font-mono">
                      {fmt(safeTotalPaid)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center mt-1 pt-1 border-t border-slate-200">
                  <span className="font-bold text-brand-primary text-[11px]">Reste à Payer</span>
                  <span className="font-bold text-[var(--color-brand-accent)] tabular-nums font-mono text-xs">
                    {fmt(safeRemaining)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

