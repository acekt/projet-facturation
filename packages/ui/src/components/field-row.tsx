"use client"

import * as React from "react"
import { Label } from "@workspace/ui/components/label"
import { cn } from "@workspace/ui/lib/utils"

export interface FieldAria {
  id: string
  "aria-invalid"?: true
  "aria-describedby"?: string
}

/**
 * Libellé, champ, aide et erreur d'un formulaire (ADR-0106). L'erreur s'affiche sous le champ concerné et est lue
 * avec lui ; avant, elle passait dans une notification qui disparaissait sans dire quel champ corriger.
 */
export function FieldRow({
  id,
  label,
  required = false,
  optional = false,
  hint,
  error,
  action,
  className,
  children,
}: {
  id: string
  label: React.ReactNode
  required?: boolean
  optional?: boolean
  hint?: React.ReactNode
  error?: string | null
  /** À droite du libellé : une liste de valeurs enregistrées, un raccourci. */
  action?: React.ReactNode
  className?: string
  children: (aria: FieldAria) => React.ReactNode
}) {
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ")
  const name = (
    <Label htmlFor={id}>
      <span>
        {label}
        {required && <span className="text-destructive"> *</span>}
        {optional && <span className="text-xs leading-none font-normal text-muted-foreground"> (optionnel)</span>}
      </span>
    </Label>
  )
  return (
    <div className={cn("space-y-2 min-w-0", className)}>
      {action ? (
        <div className="flex items-end justify-between gap-3">
          {name}
          {action}
        </div>
      ) : (
        name
      )}
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy || undefined })}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  )
}

/** Place le curseur dans le premier champ en erreur du formulaire. */
export function focusFirstInvalid(form: HTMLElement | null) {
  // Après une réponse du serveur, l'erreur peut s'afficher une ou deux images plus tard : on réessaie brièvement.
  let attempts = 0
  const focus = () => {
    const field = form?.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (field) field.focus()
    else if (++attempts < 6) requestAnimationFrame(focus)
  }
  requestAnimationFrame(focus)
}
