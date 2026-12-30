"use client"

import * as React from "react"
import { CloudUpload, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@workspace/ui/components/button"
import { cn } from "@/lib/utils"
import { LOGO_ACCEPT, LOGO_HINT, readLogoFile } from "@/lib/utils/logo-file"

/** Logo imprimé sur les documents, à l'installation et dans les paramètres : on peut aussi déposer le fichier sur l'image. */
export function LogoPicker({
  logo,
  error,
  disabled = false,
  onChange,
  className,
}: {
  logo?: string | null
  error?: string
  disabled?: boolean
  /** Texte vide : retour au logo par défaut. */
  onChange: (logo: string) => void
  className?: string
}) {
  const [isDragging, setIsDragging] = React.useState(false)
  const inputRef = React.useRef<HTMLInputElement>(null)

  const load = async (file: File | undefined) => {
    if (!file || disabled) return
    const result = await readLogoFile(file)
    if (result.ok) onChange(result.dataUrl)
    else toast.error(result.error)
  }

  return (
    <div
      className={cn("flex items-center gap-4", className)}
      onDragOver={(event) => {
        event.preventDefault()
        if (!disabled) setIsDragging(true)
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(event) => {
        event.preventDefault()
        setIsDragging(false)
        void load(event.dataTransfer.files?.[0])
      }}
    >
      <div
        className={cn(
          "flex size-[92px] shrink-0 items-center justify-center rounded-2xl border border-border bg-white p-2.5 transition-shadow",
          isDragging && "border-primary shadow-[0_0_0_3px_var(--primary-light)]"
        )}
      >
        <img src={logo || "/logo.png"} alt="Logo de l'entreprise" className="max-h-full max-w-full object-contain" />
      </div>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-foreground">{logo ? "Votre logo" : "Logo par défaut"}</p>
        <p className="text-sm text-muted-foreground">{LOGO_HINT}</p>
        {!disabled && (
          <div className="flex flex-wrap gap-2 pt-2.5">
            <input
              ref={inputRef}
              type="file"
              accept={LOGO_ACCEPT}
              tabIndex={-1}
              aria-hidden="true"
              className="hidden"
              onChange={(event) => {
                void load(event.target.files?.[0])
                // Sans cette remise à zéro, choisir deux fois le même fichier ne faisait rien.
                event.target.value = ""
              }}
            />
            <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
              <CloudUpload />
              {logo ? "Remplacer le logo" : "Modifier le logo"}
            </Button>
            {logo && (
              <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")}>
                <Trash2 />
                Supprimer le logo
              </Button>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="pt-2 text-sm font-medium text-destructive">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
