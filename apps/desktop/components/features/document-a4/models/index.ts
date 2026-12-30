import type * as React from "react"
import type { DocumentModelId } from "@/lib/utils/document-model"
import { Bandeau } from "./Bandeau"
import { Colonne } from "./Colonne"
import { Elegant } from "./Elegant"
import { Epure } from "./Epure"
import type { SheetModelProps } from "./parts"
import { Registre } from "./Registre"

/**
 * Dessin de chaque modèle, sauf « Classique » qui reste dans `DocumentA4`. Polices de Windows seulement : la fenêtre qui
 * fabrique le PDF ne peut pas charger celle de l'application.
 */
export const SHEET_MODELS: Partial<Record<DocumentModelId, { Layout: React.ComponentType<SheetModelProps>; font: string }>> = {
  bandeau: { Layout: Bandeau, font: "Bahnschrift, 'Segoe UI', Arial, sans-serif" },
  colonne: { Layout: Colonne, font: "'Segoe UI', Arial, sans-serif" },
  epure: { Layout: Epure, font: "'Segoe UI', Arial, sans-serif" },
  registre: { Layout: Registre, font: "Cambria, Georgia, serif" },
  elegant: { Layout: Elegant, font: "'Palatino Linotype', 'Book Antiqua', Georgia, serif" },
}
