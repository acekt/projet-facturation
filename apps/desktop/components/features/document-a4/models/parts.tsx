"use client"

import * as React from "react"
import { DEFAULT_COMPANY_LOGO_DATA_URI } from "@/lib/constants/company-logo"
import { cn } from "@/lib/utils"
import type { SheetContent, SheetLine } from "@/lib/utils/sheet-content"

/**
 * Briques communes aux modèles de feuille (ADR-0110). Chaque modèle reçoit les textes déjà prêts et ne décide que de leur
 * place. Couleurs : `--a4-fill`, `--a4-on-fill`, `--a4-ink`, `--a4-soft` et `--a4-line`, posées par `DocumentA4`.
 */
export interface SheetModelProps {
  sheet: SheetContent
}

/** Une image illisible laisse la place au logo par défaut. */
export function SheetLogo({ src, className }: { src: string; className?: string }) {
  return (
    <img
      src={src}
      alt="Logo"
      className={cn("w-auto object-contain", className)}
      onError={(event) => {
        if (event.currentTarget.src !== DEFAULT_COMPANY_LOGO_DATA_URI) event.currentTarget.src = DEFAULT_COMPANY_LOGO_DATA_URI
      }}
    />
  )
}

/** « BROUILLON » ou « ANNULÉE » : rouge sur blanc, même posé sur une bande de couleur. */
export function SheetMark({ mark, className }: { mark: string | null; className?: string }) {
  if (!mark) return null
  return (
    <p className={cn("w-fit rounded-[3px] border-2 border-red-700 bg-white px-2 py-0.5 text-[12px] leading-tight font-bold text-red-700", className)}>
      {mark}
    </p>
  )
}

interface SheetPairProps {
  line: SheetLine | null
  className?: string
  labelClassName?: string
  valueClassName?: string
}

/** Libellé à gauche, valeur à droite. Faute de place, la valeur passe entière à la ligne : un montant ne se coupe pas. */
export function SheetPair({ line, className, labelClassName, valueClassName }: SheetPairProps) {
  if (!line) return null
  return (
    <div className={cn("flex flex-wrap items-baseline justify-between gap-x-4", className)}>
      <span className={labelClassName}>{line.label}</span>
      <span className={cn("ml-auto text-right", valueClassName)}>{line.value}</span>
    </div>
  )
}

export function SheetLines({ lines, className, rowClassName, valueClassName }: { lines: SheetLine[]; className?: string; rowClassName?: string; valueClassName?: string }) {
  if (lines.length === 0) return null
  return (
    <div className={className}>
      {lines.map((line, index) => (
        <SheetPair key={index} line={line} className={rowClassName} labelClassName="text-(--a4-muted)" valueClassName={valueClassName} />
      ))}
    </div>
  )
}

/** Textes à la suite. La ligne se coupe entre deux, jamais au milieu d'un RCCM, d'un téléphone ou d'un e-mail. */
export function SheetSequence({ parts, separator = "," }: { parts: Array<string | undefined>; separator?: string }) {
  return parts.filter(Boolean).map((part, index, shown) => (
    <React.Fragment key={index}>
      <span className="inline-block max-w-full break-words">
        {part}
        {index < shown.length - 1 && separator}
      </span>{" "}
    </React.Fragment>
  ))
}

/** Client, sans titre : nom en évidence, puis coordonnées et identifiants. */
export function SheetClient({ client, nameClassName }: { client: SheetContent["client"]; nameClassName?: string }) {
  return (
    <>
      <p className={cn("leading-snug font-bold break-words", nameClassName)}>{client.name}</p>
      {[client.address, client.phone, client.email].filter(Boolean).map((text, index) => (
        <p key={index} className="leading-snug break-words text-(--a4-muted)">
          {text}
        </p>
      ))}
      {client.ids.length > 0 && (
        <p className="leading-snug text-(--a4-muted)">
          <SheetSequence parts={client.ids} />
        </p>
      )}
    </>
  )
}

/** Compte à créditer : libellés et valeurs sur deux colonnes. */
export function SheetBank({ bank, className, titleClassName, valueClassName }: { bank: SheetLine[]; className?: string; titleClassName?: string; valueClassName?: string }) {
  if (bank.length === 0) return null
  return (
    <div className={className}>
      <p className={cn("pb-0.5 font-bold text-(--a4-ink)", titleClassName)}>Règlement par virement</p>
      <div className="grid grid-cols-[auto_1fr] gap-x-3 leading-[1.45]">
        {bank.map(({ label, value }) => (
          <React.Fragment key={label}>
            <span className="text-(--a4-muted)">{label}</span>
            <span className={cn("min-w-0 font-semibold break-words", valueClassName)}>{value}</span>
          </React.Fragment>
        ))}
      </div>
    </div>
  )
}

export function SheetWords({ inWords, className }: { inWords: SheetContent["inWords"]; className?: string }) {
  return (
    <p className={cn("leading-relaxed", className)}>
      {inWords.intro} <span className="font-bold">{inWords.words}</span> ({inWords.figures}).
    </p>
  )
}

/** Conditions du document ou de l'entreprise ; rien à la place quand il n'y en a pas. */
export function SheetNote({ notes, className, titleClassName }: { notes?: string; className?: string; titleClassName?: string }) {
  if (!notes) return null
  return (
    <div className={className}>
      <p className={cn("pb-0.5 font-bold text-(--a4-ink)", titleClassName)}>Conditions et notes</p>
      <p className="leading-[1.5] break-words whitespace-pre-line text-(--a4-muted)">{notes}</p>
    </div>
  )
}

/** Une vraie place pour le cachet : la signature se pose dessus. */
export function SheetSignature({ className, titleClassName, lineClassName }: { className?: string; titleClassName?: string; lineClassName?: string }) {
  return (
    <div className={cn("w-[60mm] shrink-0", className)}>
      <p className={cn("font-bold", titleClassName)}>La Direction</p>
      <div className={cn("h-[17mm] border-b border-(--a4-line)", lineClassName)} />
      <p className="pt-1 text-(--a4-muted)">Cachet et signature autorisée</p>
    </div>
  )
}

/** Identité légale, au bas de la feuille. Jamais seule sur une dernière page : elle y emmène les totaux avec elle. */
export function SheetLegal({ legal, className }: { legal: string[]; className?: string }) {
  if (legal.length === 0) return null
  return (
    <div className="closing-block mt-auto break-before-avoid pt-5">
      <p className={cn("pt-2 text-[9.5px] leading-[1.5] text-(--a4-muted)", className)}>
        <SheetSequence parts={legal} separator={"\u00a0•"} />
      </p>
    </div>
  )
}

interface SheetItemsProps {
  items: SheetContent["items"]
  /** Largeur des quatre colonnes. Un montant plus large que sa colonne l'agrandit, sauf avec `table-fixed`. */
  widths?: [string, string, string, string]
  className?: string
  /** Chaque cellule de l'en-tête, traits compris. */
  headClassName?: string
  /** Chaque cellule des lignes, traits compris. */
  cellClassName?: string
  /**
   * Trait qui ferme un tableau encadré. Le tableau s'étire alors jusqu'aux totaux : une dernière ligne vide prend la place libre,
   * avec les traits des colonnes. Le trait est dans le pied du tableau, que Chromium répète au bas de chaque page.
   */
  frameClassName?: string
}

const ALIGN = ["text-left", "text-center", "text-right", "text-right"]

/**
 * Lignes du document. L'en-tête se répète en haut de chaque page, une ligne ne se coupe jamais en deux.
 * Les traits sont ceux des cellules, sans fusion : fusionnés, le trait clair d'une ligne recouvrait celui de l'en-tête répété.
 */
export function SheetItems({ items, widths = ["48%", "10%", "20%", "22%"], className, headClassName, cellClassName, frameClassName }: SheetItemsProps) {
  // Une ligne d'une hauteur fixée garde la sienne : tout l'espace libre va à la ligne vide.
  const rowHeight = frameClassName && "h-px"
  return (
    <table className={cn("w-full", frameClassName && "flex-[1_0_auto]", className)} style={{ borderCollapse: "separate", borderSpacing: 0 }}>
      <colgroup>
        {widths.map((width, index) => (
          <col key={index} style={{ width }} />
        ))}
      </colgroup>
      <thead className="table-header-group">
        <tr className={rowHeight}>
          {["Désignation", "Qté", "P.U. HT", "Total HT"].map((label, index) => (
            <th key={label} className={cn("px-2.5 py-2 font-semibold first:pl-0 last:pr-0", ALIGN[index], headClassName)}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.id} className={cn("break-inside-avoid", rowHeight)}>
            {[item.description, item.quantity, item.unitPrice, item.total].map((value, index) => (
              <td
                key={index}
                className={cn("px-2.5 py-2 align-top leading-snug first:pl-0 last:pr-0", ALIGN[index], index === 0 ? "font-semibold wrap-anywhere" : "whitespace-nowrap", index === 3 && "font-bold", cellClassName)}
              >
                {value}
              </td>
            ))}
          </tr>
        ))}
        {frameClassName && (
          <tr aria-hidden="true">
            {widths.map((_, index) => (
              <td key={index} className={cn(cellClassName, "border-b-0 py-0")} />
            ))}
          </tr>
        )}
      </tbody>
      {frameClassName && (
        <tfoot aria-hidden="true">
          <tr className={rowHeight}>
            <td colSpan={widths.length} className={cn("p-0", frameClassName)} />
          </tr>
        </tfoot>
      )}
    </table>
  )
}
