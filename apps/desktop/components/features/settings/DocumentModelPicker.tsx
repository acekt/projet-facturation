"use client"

import * as React from "react"
import { Check, Pipette } from "lucide-react"
import { DocumentSheet } from "@/components/features/common/DocumentPreview"
import { previewDocumentNumbers } from "@/components/features/settings/NumberingPreview"
import type { Settings } from "@/lib/store"
import { cn, getLocalTodayIso } from "@/lib/utils"
import { chosenColor, DOCUMENT_COLOR_AUTO, DOCUMENT_COLORS, DOCUMENT_MODELS, documentModel, sheetPalette } from "@/lib/utils/document-model"
import { buildSampleInvoice } from "@/lib/utils/sample-document"

interface ChoiceProps {
  /** Réglages affichés à l'écran, même pas encore enregistrés. */
  settings: Settings
  onChange: (value: string) => void
  disabled?: boolean
}

/** Le bouton radio couvre toute la vignette : on clique n'importe où, et le clavier la fait défiler en entier. */
const radioClassName = "absolute inset-0 z-10 size-full cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed"

/**
 * Modèle de la feuille A4 (ADR-0110), à l'installation et dans les paramètres. Chaque vignette est la vraie feuille, avec le
 * logo, les coordonnées et la couleur de l'entreprise : on choisit ce qui sera imprimé.
 */
export function DocumentModelChoice({ settings, onChange, disabled = false }: ChoiceProps) {
  const id = React.useId()
  const chosen = documentModel(settings.documentModel)
  // Six feuilles à redessiner : elles suivent la couleur sans ralentir son choix.
  const shown = React.useDeferredValue(settings)
  const sample = React.useMemo(() => buildSampleInvoice(shown, previewDocumentNumbers(shown).facture, getLocalTodayIso()), [shown])
  const looks = React.useMemo(() => DOCUMENT_MODELS.map((model) => ({ model, settings: { ...shown, documentModel: model.id } })), [shown])

  return (
    <div className="@container/modeles">
      <div role="radiogroup" aria-label="Modèle de document" className="grid grid-cols-3 gap-x-3 gap-y-4 @min-[650px]/modeles:grid-cols-6">
        {looks.map(({ model, settings: look }) => {
          const isChosen = model.id === chosen.id
          return (
            <label
              key={model.id}
              className={cn(
                "group relative rounded-2xl has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
                disabled && !isChosen && "opacity-60"
              )}
            >
              <input
                type="radio"
                name={`${id}-modele`}
                value={model.id}
                checked={isChosen}
                disabled={disabled}
                aria-describedby={isChosen ? `${id}-precision` : undefined}
                onChange={() => onChange(model.id)}
                className={radioClassName}
              />
              <span
                className={cn(
                  "block rounded-2xl p-2 transition-[background-color,box-shadow]",
                  isChosen ? "bg-primary-light shadow-[inset_0_0_0_2px_var(--primary)]" : cn("bg-surface-sunken", !disabled && "group-hover:bg-surface-hover group-hover:shadow-[inset_0_0_0_1px_var(--input)]")
                )}
              >
                <span className="@container block overflow-hidden rounded-sm shadow-[0_0_0_1px_rgba(9,24,66,.08),0_8px_14px_-9px_rgba(9,24,66,.45)] [--feuille:tan(atan2(100cqw,794px))]">
                  <DocumentSheet flat data={sample} type="facture" settings={look} />
                </span>
              </span>
              {isChosen && (
                <span aria-hidden="true" className="absolute -top-1.5 -right-1.5 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-card">
                  <Check className="size-3.5" strokeWidth={3.4} />
                </span>
              )}
              <span className={cn("block pt-1.5 text-center text-sm font-semibold", isChosen ? "text-primary" : "text-foreground")}>{model.label}</span>
            </label>
          )
        })}
      </div>
      <p id={`${id}-precision`} className="pt-3 text-sm text-pretty text-muted-foreground">
        {chosen.hint}.
      </p>
    </div>
  )
}

const swatchClassName = "relative aspect-square rounded-full p-1.25 has-focus-visible:outline-3 has-focus-visible:outline-offset-1 has-focus-visible:outline-ring"
const dotClassName = "flex size-full items-center justify-center rounded-full shadow-[inset_0_0_0_1px_rgba(9,24,66,.16)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,.34)] [&_svg]:size-4"

/** Couleur des titres, du tableau et du total : celle du modèle, une couleur proposée, ou celle de l'entreprise. */
export function DocumentColorChoice({ settings, onChange, disabled = false }: ChoiceProps) {
  const id = React.useId()
  const model = documentModel(settings.documentModel)
  const color = chosenColor(settings.documentColor)
  const listed = DOCUMENT_COLORS.find(({ value }) => value === color)
  const isOwn = color !== null && !listed
  // Une couleur trop claire pour du texte n'est pas refusée : la feuille l'assombrit là où il faut la lire.
  const isDarkened = color !== null && sheetPalette(color).ink !== color

  return (
    <div>
      <div role="group" aria-label="Couleur des documents" className={cn("space-y-2.5", disabled && "opacity-60")}>
        <label
          className={cn(
            "relative flex h-(--commande) w-fit items-center gap-2.5 rounded-lg border pr-4 pl-3 text-sm font-semibold transition-colors has-focus-visible:outline-3 has-focus-visible:outline-offset-1 has-focus-visible:outline-ring",
            color === null ? "border-primary bg-primary-light text-primary" : cn("border-border", !disabled && "hover:border-input hover:bg-surface-hover")
          )}
        >
          <input
            type="radio"
            name={`${id}-couleur`}
            value={DOCUMENT_COLOR_AUTO}
            checked={color === null}
            disabled={disabled}
            onChange={() => onChange(DOCUMENT_COLOR_AUTO)}
            className={radioClassName}
          />
          <span aria-hidden="true" className={cn(dotClassName, "size-5")} style={{ backgroundColor: model.color }} />
          Couleur du modèle
        </label>
        {/* Dix pastilles sur une ligne : elles rétrécissent au lieu de laisser la dernière seule en dessous. */}
        <div className="-mx-1.25 grid grid-cols-[repeat(10,minmax(0,--spacing(10.5)))]">
          {DOCUMENT_COLORS.map(({ value, label }) => (
            <label key={value} title={label} className={cn(swatchClassName, value === color && "shadow-[inset_0_0_0_2px_var(--primary)]")}>
              <input
                type="radio"
                name={`${id}-couleur`}
                value={value}
                checked={value === color}
                disabled={disabled}
                onChange={() => onChange(value)}
                className={radioClassName}
              />
              <span className="sr-only">{label}</span>
              <span aria-hidden="true" className={dotClassName} style={{ backgroundColor: value, color: sheetPalette(value).onFill }}>
                {value === color && <Check strokeWidth={3.2} />}
              </span>
            </label>
          ))}
          <label title="Autre couleur" className={cn(swatchClassName, isOwn && "shadow-[inset_0_0_0_2px_var(--primary)]")}>
            <input
              type="color"
              value={color ?? model.color}
              disabled={disabled}
              onChange={(event) => onChange(event.target.value)}
              className={radioClassName}
            />
            <span className="sr-only">Autre couleur</span>
            <span
              aria-hidden="true"
              className={dotClassName}
              style={
                isOwn
                  ? { backgroundColor: color, color: sheetPalette(color).onFill }
                  : { backgroundImage: "conic-gradient(#e5484d,#f5a623,#7bb63b,#12a594,#2f6bff,#8a5cf6,#e5484d)", color: "#ffffff" }
              }
            >
              <Pipette />
            </span>
          </label>
        </div>
      </div>
      <p className="pt-2.5 text-sm text-pretty text-muted-foreground">
        {color === null ? "Chaque modèle garde la sienne." : listed ? `${listed.label}.` : `Votre couleur, ${color}.`}
        {isDarkened && " Elle est claire\u00a0: les titres sont assombris pour rester lisibles."}
      </p>
    </div>
  )
}
