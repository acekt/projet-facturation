import { cn } from "@workspace/ui/lib/utils"
import { TONE_FILL, type Tone } from "@workspace/ui/components/icon-tile"

/** Barre de proportion, de 0 à 100. Décorative : le chiffre est toujours écrit à côté. */
export function Meter({ share, tone, className }: { share: number; tone: Tone; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("block h-1.5 overflow-hidden rounded-full bg-neutre-soft", className)}>
      <span
        className={cn("block h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none", TONE_FILL[tone])}
        // Une part très faible reste visible : une barre vide se lirait « zéro ».
        style={{ width: `${Math.min(100, Math.max(share > 0 ? 2 : 0, share))}%` }}
      />
    </span>
  )
}
