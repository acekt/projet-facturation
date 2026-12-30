"use client"

import * as React from "react"
import {
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@workspace/ui/components/command"
import { FilePenLine, Package, ReceiptText, Undo2, Users, Wrench, type LucideIcon } from "lucide-react"
import { IconBubble, type Tone } from "@workspace/ui/components/icon-tile"
import { CREATE_ACTIONS } from "@/components/layout/create-actions"
import { navItems } from "@/components/layout/navigation"
import { useStore } from "@/lib/store"
import { dispatchCommandNavigation, type PendingCommandNavigation } from "@/lib/command-navigation"
import { formatDate } from "@/lib/utils"
import { displayDocumentNumber, stripTechnicalSuffix } from "@/lib/utils/document-number"
import { matchesPhone, matchesSearch } from "@/lib/utils/text"

interface CommandMenuProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onNavigate: (page: string) => void
}

interface Entry {
  id: string
  icon: LucideIcon
  tone: Tone
  title: string
  detail?: string
  onSelect: () => void
}

const MAX_PER_GROUP = 6
const byDateDesc = (a: { date?: string | null }, b: { date?: string | null }) => (b.date || "").localeCompare(a.date || "")

/** Palette Ctrl+K : créer, changer de page ou retrouver un document, un client ou un article. */
export function CommandMenu({ open, onOpenChange, onNavigate }: CommandMenuProps) {
  const [search, setSearch] = React.useState("")

  const handleOpenChange = (next: boolean) => {
    // Rouverte après Échap, la palette gardait l'ancienne recherche.
    if (!next) setSearch("")
    onOpenChange(next)
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Recherche et actions rapides"
      description="Créer un document, changer de page ou retrouver un document, un client ou un article."
      shouldFilter={false}
    >
      <CommandInput
        placeholder="Rechercher un document, un client, un article"
        value={search}
        onValueChange={setSearch}
      />
      {/* Monté seulement à l'ouverture : la recherche ne parcourt pas toutes les données à chaque changement. */}
      {open && <CommandResults search={search} onNavigate={onNavigate} onClose={() => handleOpenChange(false)} />}
    </CommandDialog>
  )
}

function CommandResults({ search, onNavigate, onClose }: { search: string; onNavigate: (page: string) => void; onClose: () => void }) {
  const invoices = useStore((state) => state.invoices)
  const quotes = useStore((state) => state.quotes)
  const creditNotes = useStore((state) => state.creditNotes)
  const clients = useStore((state) => state.clients)
  const services = useStore((state) => state.services)
  const role = useStore((state) => state.user?.role) ?? ""
  const hasSearch = search.trim() !== ""

  const go = (page: string, query?: string, action?: PendingCommandNavigation["action"]) => {
    onClose()
    dispatchCommandNavigation(onNavigate, page, query, undefined, action)
  }

  type SearchableDocument = { id: string; number: string; clientName: string; date: string; deletedAt?: string | null; subject?: string | null }
  const documents = (list: readonly SearchableDocument[], page: string, icon: LucideIcon, tone: Tone): Entry[] =>
    list
      .filter((doc) => !doc.deletedAt && matchesSearch(search, doc.number, doc.clientName, doc.subject, doc.date, formatDate(doc.date)))
      .sort(byDateDesc)
      .slice(0, MAX_PER_GROUP)
      .map((doc) => ({
        id: `${page}-${doc.id}`,
        icon,
        tone,
        title: displayDocumentNumber(doc.number),
        detail: [doc.clientName, formatDate(doc.date)].filter(Boolean).join(", "),
        // Un document sans numéro se retrouve par son client.
        onSelect: () => go(page, stripTechnicalSuffix(doc.number) || doc.clientName),
      }))

  const groups: Array<{ heading: string; entries: Entry[] }> = [
    {
      heading: "Créer",
      entries: CREATE_ACTIONS.filter((a) => a.allowed(role) && matchesSearch(search, a.label)).map((a) => ({
        id: `create-${a.id}`,
        icon: a.icon,
        tone: a.tone,
        title: a.label,
        onSelect: () => go(a.page, undefined, a.action),
      })),
    },
    {
      heading: "Aller à",
      entries: navItems
        .filter((item) => item.roles.includes(role) && matchesSearch(search, item.label))
        .map((item) => ({ id: `page-${item.id}`, icon: item.icon, tone: "neutre" as const, title: item.label, onSelect: () => go(item.id) })),
    },
    // Sans recherche, la palette reste courte : les actions et les pages.
    ...(hasSearch
      ? [
          { heading: "Factures", entries: documents(invoices, "invoices", ReceiptText, "royal") },
          { heading: "Devis", entries: documents(quotes, "quotes", FilePenLine, "violet") },
          { heading: "Avoirs", entries: documents(creditNotes, "credit-notes", Undo2, "turquoise") },
          {
            heading: "Clients",
            entries: clients
              .filter((c) => !c.deletedAt && (matchesSearch(search, c.name, c.email, c.nif, c.rccm) || matchesPhone(search, c.phone)))
              .slice(0, MAX_PER_GROUP)
              .map((c) => ({
                id: `client-${c.id}`,
                icon: Users,
                tone: "ambre" as const,
                title: c.name,
                detail: c.phone || c.email || undefined,
                onSelect: () => go("clients", c.name),
              })),
          },
          {
            heading: "Services et articles",
            entries: services
              .filter((s) => !(s as { deletedAt?: string | null }).deletedAt && matchesSearch(search, s.name, s.description, s.stockItemName))
              .slice(0, MAX_PER_GROUP)
              .map((s) => ({
                id: `service-${s.id}`,
                icon: s.stockItemName ? Package : Wrench,
                tone: "ambre" as const,
                title: s.name,
                detail: s.category || undefined,
                onSelect: () => go("services", s.name),
              })),
          },
        ]
      : []),
  ].filter((group) => group.entries.length > 0)

  return (
    <CommandList className="max-h-[420px]">
      {groups.length === 0 && (
        <p role="status" className="py-10 text-center text-sm text-muted-foreground">
          Aucun résultat pour «&nbsp;{search.trim()}&nbsp;».
        </p>
      )}
      {groups.map((group) => (
        <CommandGroup key={group.heading} heading={group.heading}>
          {group.entries.map(({ id, icon, tone, title, detail, onSelect }) => (
            <CommandItem key={id} value={id} onSelect={onSelect}>
              <IconBubble icon={icon} tone={tone} className="size-8 [&_svg]:size-4" />
              <span className="truncate font-semibold text-foreground">{title}</span>
              {detail && <span className="ml-auto max-w-[55%] shrink-0 truncate pl-3 text-xs text-muted-foreground">{detail}</span>}
            </CommandItem>
          ))}
        </CommandGroup>
      ))}
    </CommandList>
  )
}
