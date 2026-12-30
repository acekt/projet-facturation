import { Button } from "@workspace/ui/components/button"
import { formatNumberOnly } from "@workspace/ui/lib/utils"

/** « Afficher la suite », sous une liste coupée (voir `useShowMore`). */
export function ShowMore({
  remaining,
  noun,
  onClick,
}: {
  remaining: number
  /** « factures », au pluriel. */
  noun: string
  onClick: () => void
}) {
  if (remaining === 0) return null
  return (
    <div className="px-1.5 pt-1.5 pb-1">
      <Button type="button" variant="soft" className="w-full" onClick={onClick}>
        Afficher la suite ({formatNumberOnly(remaining)} {remaining > 1 ? noun : noun.replace(/s$/, "")})
      </Button>
    </div>
  )
}
