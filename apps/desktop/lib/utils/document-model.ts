/**
 * Modèles et couleur de la feuille A4 (ADR-0110). Une entreprise choisit un modèle et une couleur pour ses factures, devis
 * et avoirs. Sans choix, la feuille reste celle d'origine, au pixel près.
 *
 * Pas de « use client » : la validation côté serveur lit aussi cette liste.
 */
export const DOCUMENT_MODELS = [
  { id: "classique", label: "Classique", hint: "Encadrés clairs, tableau à en-tête plein", color: "#003399" },
  { id: "bandeau", label: "Bandeau", hint: "Votre couleur sur toute la largeur", color: "#0f5c4d" },
  { id: "colonne", label: "Colonne", hint: "Vos coordonnées dans une colonne teintée", color: "#1f4e9e" },
  { id: "epure", label: "Épuré", hint: "Aucun aplat, très économe en encre", color: "#1c2433" },
  { id: "registre", label: "Registre", hint: "Tableau ligné, dans un cadre", color: "#2b3a55" },
  { id: "elegant", label: "Élégant", hint: "Centré, en lettres classiques", color: "#7c1f3f" },
] as const

export type DocumentModelId = (typeof DOCUMENT_MODELS)[number]["id"]
export type DocumentModel = (typeof DOCUMENT_MODELS)[number]

export const DOCUMENT_MODEL_IDS = DOCUMENT_MODELS.map((model) => model.id) as [DocumentModelId, ...DocumentModelId[]]

/** Couleurs proposées ; toute autre couleur `#rrggbb` est acceptée. */
export const DOCUMENT_COLORS = [
  { value: "#003399", label: "Bleu roi" },
  { value: "#0b6e8a", label: "Bleu lagon" },
  { value: "#0f5c4d", label: "Vert forêt" },
  { value: "#4d6b1f", label: "Vert olive" },
  { value: "#96570b", label: "Ocre" },
  { value: "#a63a1e", label: "Terre cuite" },
  { value: "#7c1f3f", label: "Bordeaux" },
  { value: "#55308d", label: "Violet" },
  { value: "#1c2433", label: "Noir encre" },
] as const

export const DOCUMENT_COLOR_PATTERN = /^#[0-9a-f]{6}$/i

/**
 * « Couleur du modèle », choisie exprès. À distinguer d'une valeur vide, qui veut dire « jamais choisi » : la
 * synchronisation n'envoie pas une valeur vide et n'efface rien quand elle en reçoit une.
 */
export const DOCUMENT_COLOR_AUTO = "auto"

/** Modèle à dessiner. Un modèle inconnu (poste pas encore à jour) redonne la feuille d'origine. */
export function documentModel(id: string | null | undefined): DocumentModel {
  return DOCUMENT_MODELS.find((model) => model.id === id) ?? DOCUMENT_MODELS[0]
}

/** Couleur choisie, ou `null` : chaque modèle garde alors la sienne. */
export function chosenColor(color: string | null | undefined): string | null {
  return color && DOCUMENT_COLOR_PATTERN.test(color) ? color.toLowerCase() : null
}

/** « Bandeau, vert forêt » : le choix de l'entreprise, en quelques mots. */
export function documentLookLabel(settings: { documentModel?: string | null; documentColor?: string | null }): string {
  const { label } = documentModel(settings.documentModel)
  const color = chosenColor(settings.documentColor)
  if (!color) return label
  return `${label}, ${DOCUMENT_COLORS.find(({ value }) => value === color)?.label.toLowerCase() ?? "votre couleur"}`
}

type Rgb = [number, number, number]

const WHITE: Rgb = [255, 255, 255]
// Noir pur : c'est ce qui garantit un contraste d'au moins 4,5 sur un aplat quelconque, même un gris moyen.
const BLACK: Rgb = [0, 0, 0]

const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
const toHex = (rgb: Rgb) => `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`
const mix = (from: Rgb, to: Rgb, share: number) => from.map((channel, i) => channel + (to[i] - channel) * share) as Rgb

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

export interface SheetPalette {
  /** La couleur choisie, en aplat. */
  fill: string
  /** Texte posé sur l'aplat : blanc ou noir, le plus lisible des deux. */
  onFill: string
  /** La même couleur, assombrie s'il le faut pour se lire sur du blanc et sur la teinte. */
  ink: string
  /** Teinte de fond, très claire. */
  soft: string
  /** Filet. */
  line: string
}

/** Tout ce qu'un modèle colore vient d'une seule couleur ; un jaune vif donne aussi une feuille lisible. */
export function sheetPalette(color: string): SheetPalette {
  const fill = toRgb(color)
  let ink = fill
  while (contrast(ink, WHITE) < 5.5) ink = mix(ink, BLACK, 0.08)
  return {
    fill: toHex(fill),
    onFill: toHex(contrast(WHITE, fill) >= 4.5 ? WHITE : BLACK),
    ink: toHex(ink),
    soft: toHex(mix(ink, WHITE, 0.93)),
    line: toHex(mix(ink, WHITE, 0.72)),
  }
}
