import { Loader2 } from "lucide-react"

/** Attente des données d'une page : même indicateur partout. */
export function PageLoading({ label }: { label: string }) {
  return (
    <div role="status" className="flex h-full flex-1 flex-col items-center justify-center gap-3.5">
      <Loader2 aria-hidden="true" className="size-8 animate-spin text-primary" />
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
    </div>
  )
}
