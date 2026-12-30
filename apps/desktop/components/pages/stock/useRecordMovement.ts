"use client";

import * as React from "react";
import { recordStockMovement } from "@/app/actions/stock.actions";
import { describeActionError } from "@/lib/utils/action-error";

const FAILURE = "Le mouvement de stock n'a pas pu être enregistré.";

/**
 * Enregistre une entrée (`delta` positif) ou une sortie, une seule à la fois : un double clic ne retire pas deux fois.
 * Le serveur vérifie le stock disponible ; le résultat donne la quantité réelle après le mouvement.
 */
export function useRecordMovement() {
  const lockRef = React.useRef(false);
  const [isSaving, setIsSaving] = React.useState(false);

  const record = React.useCallback(async (serviceId: string, delta: number, notes: string): Promise<{ newStock: number } | { error: string } | null> => {
    if (lockRef.current || delta === 0) return null;
    lockRef.current = true;
    setIsSaving(true);
    try {
      const response = await recordStockMovement({
        serviceId,
        type: delta > 0 ? "INVENTORY_IN" : "INVENTORY_OUT",
        quantity: Math.abs(delta),
        notes: notes.trim() || undefined,
      });
      if (!response.success || !response.data) return { error: describeActionError(response, FAILURE) };
      return { newStock: response.data.newStock };
    } catch {
      return { error: FAILURE };
    } finally {
      lockRef.current = false;
      setIsSaving(false);
    }
  }, []);

  return { record, isSaving };
}
