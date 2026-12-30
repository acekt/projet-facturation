import { Ban, Check, CircleSlash, FileMinus2, HandCoins, Wallet, type LucideIcon } from "lucide-react"
import { StatusPill } from "@workspace/ui/components/status-badge"
import type { Tone } from "@workspace/ui/components/icon-tile"
import type { CreditNoteNature, CreditNoteNatureInfo } from "@/lib/utils/credit-note-status"

export const NATURE_LOOK: Record<CreditNoteNature, { tone: Tone; icon: LucideIcon }> = {
  to_refund: { tone: "ambre", icon: HandCoins },
  kept: { tone: "violet", icon: Wallet },
  refunded: { tone: "turquoise", icon: Check },
  deducted: { tone: "royal", icon: FileMinus2 },
  unlinked: { tone: "neutre", icon: CircleSlash },
  cancelled: { tone: "neutre", icon: Ban },
}

/** Badge de nature d'un avoir, identique dans la liste, les cartes et la fiche. */
export function CreditNoteNatureBadge({ nature }: { nature: CreditNoteNatureInfo }) {
  return <StatusPill tone={NATURE_LOOK[nature.key].tone} icon={NATURE_LOOK[nature.key].icon}>{nature.label}</StatusPill>
}
