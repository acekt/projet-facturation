"use client";

import * as React from "react";
import type { DocumentA4Props } from "@/components/document-a4";
import { DocumentSheet, SheetExpand } from "@/components/features/common/DocumentPreview";
import { useRendered } from "@/lib/hooks/useRendered";

/** À droite de l'éditeur : la feuille se remplit pendant la saisie, exactement comme elle sera imprimée (ADR-0109). */
export function DocumentStage({ type, data, onExpand, expandHint }: Pick<DocumentA4Props, "type" | "data"> & { onExpand: () => void; /** Pourquoi la feuille ne s'ouvre pas encore en grand. */ expandHint?: string }) {
  const [ref, isRendered] = useRendered();
  // La frappe passe avant la feuille : elle se met à jour juste après.
  const live = React.useDeferredValue(data);
  return (
    <aside
      ref={ref}
      aria-label="Aperçu en direct"
      className="no-print relative hidden w-[324px] shrink-0 flex-col items-center overflow-hidden rounded-[20px] bg-[radial-gradient(90%_60%_at_50%_0%,#2f66ff_0%,#1546d6_46%,#0b2a8c_100%)] px-[18px] pt-[17px] pb-[76px] text-white [--feuille:.355] @min-[900px]/editeur:flex @min-[1090px]/editeur:w-[424px] @min-[1090px]/editeur:[--feuille:.482]"
    >
      <div className="flex w-full shrink-0 items-baseline justify-between gap-3 pb-4">
        <h2 className="text-base font-bold">Aperçu en direct</h2>
        <p className="hidden text-sm text-[#cddaff] @min-[1090px]/editeur:block">A4, tel que le client le reçoit</p>
      </div>
      {isRendered && <DocumentSheet data={live} type={type} className="my-auto" />}
      <SheetExpand onExpand={onExpand} disabled={Boolean(expandHint)} title={expandHint} />
    </aside>
  );
}
