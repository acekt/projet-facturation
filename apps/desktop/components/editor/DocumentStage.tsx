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
      className="no-print relative hidden w-81 shrink-0 flex-col items-center overflow-hidden rounded-3xl bg-fond-feuille px-4.5 pt-4.25 pb-19 [--feuille:.32] @min-[810px]/editeur:flex @min-[980px]/editeur:w-106 @min-[980px]/editeur:[--feuille:.434]"
    >
      <div className="flex w-full shrink-0 items-baseline justify-between gap-3 pb-4">
        <h2 className="text-base font-bold">Aperçu en direct</h2>
        <p className="hidden text-sm text-muted-foreground @min-[980px]/editeur:block">A4, tel que le client le reçoit</p>
      </div>
      {isRendered && <DocumentSheet data={live} type={type} className="my-auto" />}
      <SheetExpand onExpand={onExpand} disabled={Boolean(expandHint)} title={expandHint} />
    </aside>
  );
}
