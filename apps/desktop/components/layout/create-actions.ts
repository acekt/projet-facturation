import { FilePenLine, PackagePlus, ReceiptText, Undo2, UserPlus, type LucideIcon } from "lucide-react"
import type { Tone } from "@workspace/ui/components/icon-tile"
import type { PendingCommandNavigation } from "@/lib/command-navigation"
import { Permissions, type AppRole } from "@/lib/permissions"

export interface CreateAction {
  id: string
  /** Intitulé complet, pour la palette Ctrl+K : « Nouvelle facture ». */
  label: string
  /** Intitulé court, pour la bulle « Créer » du menu : « Facture ». */
  title: string
  hint?: string
  icon: LucideIcon
  tone: Tone
  page: string
  action?: PendingCommandNavigation["action"]
  allowed: (role: AppRole) => boolean
  /** Proposé par la palette seulement. */
  paletteOnly?: boolean
}

/** Tout ce qui se crée dans l'application. Mêmes droits que les boutons des pages. */
export const CREATE_ACTIONS: readonly CreateAction[] = [
  { id: "invoice", label: "Nouvelle facture", title: "Facture", hint: "À envoyer et à encaisser", icon: ReceiptText, tone: "royal", page: "new-invoice", allowed: Permissions.createInvoice },
  { id: "quote", label: "Nouveau devis", title: "Devis", hint: "Transformable en facture", icon: FilePenLine, tone: "violet", page: "new-quote", allowed: Permissions.createQuote },
  { id: "credit-note", label: "Nouvel avoir", title: "Avoir", hint: "Corrige une facture émise", icon: Undo2, tone: "turquoise", page: "credit-notes", action: "create", allowed: Permissions.createInvoice },
  { id: "client", label: "Nouveau client", title: "Client", icon: UserPlus, tone: "ambre", page: "clients", action: "create", allowed: Permissions.manageClients },
  { id: "service", label: "Nouvel article ou prestation", title: "Article ou prestation", icon: PackagePlus, tone: "ambre", page: "services", action: "create", allowed: Permissions.manageCatalog },
  { id: "user", label: "Nouvel utilisateur", title: "Utilisateur", icon: UserPlus, tone: "neutre", page: "new-user", allowed: Permissions.manageUsers, paletteOnly: true },
]
