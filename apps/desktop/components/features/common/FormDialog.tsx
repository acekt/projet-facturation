"use client"

import * as React from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { Dialog, DialogContent } from "@workspace/ui/components/dialog"
import { cn } from "@/lib/utils"
import { DialogHead, dialogFootClassName } from "./DetailsDialog"

/** Formulaire en fenêtre : même tête et même pied que les fiches ; les champs défilent, les boutons restent visibles (ADR-0109). */
export function FormDialog({
  open,
  onOpenChange,
  media,
  title,
  description,
  onSubmit,
  isPending = false,
  submitLabel,
  pendingLabel = "Enregistrement…",
  submitDisabled = false,
  submitVariant,
  cancelLabel = "Annuler",
  note,
  children,
  className,
  bodyClassName,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  media?: React.ReactNode
  title: React.ReactNode
  description?: React.ReactNode
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void
  /** Enregistrement en cours : la fenêtre ne se ferme plus et les boutons sont bloqués. */
  isPending?: boolean
  submitLabel: React.ReactNode
  pendingLabel?: string
  submitDisabled?: boolean
  submitVariant?: React.ComponentProps<typeof Button>["variant"]
  cancelLabel?: string
  /** À gauche du pied : un total, un rappel. */
  note?: React.ReactNode
  children: React.ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => (next || !isPending) && onOpenChange(next)}>
      <DialogContent className={cn("flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl", className)}>
        <DialogHead media={media} title={title} description={description} />
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className={cn("min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto overscroll-contain px-6 pt-1 pb-6", bodyClassName)}>{children}</div>
          <div className={dialogFootClassName}>
            {note && <div className="mr-auto min-w-0 text-sm text-muted-foreground">{note}</div>}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
              {cancelLabel}
            </Button>
            <Button type="submit" variant={submitVariant} disabled={isPending || submitDisabled}>
              {isPending && <Loader2 className="animate-spin motion-reduce:animate-none" />}
              {isPending ? pendingLabel : submitLabel}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
