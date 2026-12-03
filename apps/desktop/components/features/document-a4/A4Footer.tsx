"use client";

import * as React from "react";
import type { Settings } from "@/lib/store";

interface A4FooterProps {
  settings: Settings;
}

export function A4Footer({ settings: s }: A4FooterProps) {
  const footerParts = [
    s.companyName?.trim() || null,
    s.legalForm?.trim() || null,
    s.nif?.trim() ? `NIF : ${s.nif.trim()}` : null,
    s.rccm?.trim() ? `RCCM : ${s.rccm.trim()}` : null,
    s.address?.trim() || null,
    s.phone?.trim() ? `Tél : ${s.phone.trim()}` : null,
    s.email?.trim() || null,
  ].filter(Boolean);

  if (footerParts.length === 0) {
    return null;
  }

  return (
    <div className="mt-auto pt-4 pb-0.5 w-full text-center bg-white text-[9px] text-slate-500 print:break-inside-avoid">
      {/* Ligne unique : Identité juridique & fiscale paramétrée de l'entreprise */}
      <p className="text-[9px] text-slate-500 font-medium text-center leading-relaxed">
        {footerParts.join(" • ")}
      </p>
    </div>
  );
}
