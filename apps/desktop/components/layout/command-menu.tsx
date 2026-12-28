"use client"

import * as React from "react"
import {
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@workspace/ui/components/command"
import { Briefcase, FileText, Package, Plus, RefreshCcw, Users, type LucideIcon } from "lucide-react"
import { navItems } from "@/components/layout/navigation"
import { useStore } from "@/lib/store"
import { dispatchCommandNavigation, type PendingCommandNavigation } from "@/lib/command-navigation"
import { Permissions } from "@/lib/permissions"
import { formatDate } from "@/lib/utils"
import { displayDocumentNumber, stripTechnicalSuffix } from "@/lib/utils/document-number"
import { matchesPhone, matchesSearch } from "@/lib/utils/text"

interface CommandMenuProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onNavigate: (page: string) => void
}

interface QuickAction {
  label: string
  page: string
  action?: PendingCommandNavigation["action"]
  allowed: (role: string) => boolean
}

// Mêmes droits que les boutons des pages : l'opérateur peut créer un client, mais pas un article du catalogue.
const QUICK_ACTIONS: readonly QuickAction[] = [
  { label: "Nouvelle facture", page: "new-invoice", allowed: Permissions.createInvoice },
  { label: "Nouveau devis", page: "new-quote", allowed: Permissions.createQuote },
  { label: "Nouvel avoir", page: "credit-notes", action: "create", allowed: Permissions.createInvoice },
  { label: "Nouveau client", page: "clients", action: "create", allowed: Permissions.manageClients },
  { label: "Nouvel article ou prestation", page: "services", action: "create", allowed: Permissions.manageCatalog },
  { label: "Nouvel utilisateur", page: "new-user", allowed: Permissions.manageUsers },
]

interface Entry {
  id: string
  icon: LucideIcon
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
        placeholder="Rechercher un document, un client, un article…"
        className="border-b border-border"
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
  const documents = (list: readonly SearchableDocument[], page: string, icon: LucideIcon): Entry[] =>
    list
      .filter((doc) => !doc.deletedAt && matchesSearch(search, doc.number, doc.clientName, doc.subject, doc.date, formatDate(doc.date)))
      .sort(byDateDesc)
      .slice(0, MAX_PER_GROUP)
      .map((doc) => ({
        id: `${page}-${doc.id}`,
        icon,
        title: displayDocumentNumber(doc.number),
        detail: [doc.clientName, formatDate(doc.date)].filter(Boolean).join(" · "),
        // Un document sans numéro se retrouve par son client.
        onSelect: () => go(page, stripTechnicalSuffix(doc.number) || doc.clientName),
      }))

  const groups: Array<{ heading: string; entries: Entry[] }> = [
    {
      heading: "Créer",
      entries: QUICK_ACTIONS.filter((a) => a.allowed(role) && matchesSearch(search, a.label)).map((a) => ({
        id: `create-${a.label}`,
        icon: Plus,
        title: a.label,
        onSelect: () => go(a.page, undefined, a.action),
      })),
    },
    {
      heading: "Aller à",
      entries: navItems
        .filter((item) => item.roles.includes(role) && matchesSearch(search, item.label))
        .map((item) => ({ id: `page-${item.id}`, icon: item.icon as LucideIcon, title: item.label, onSelect: () => go(item.id) })),
    },
    // Sans recherche, la palette reste courte : les actions et les pages.
    ...(hasSearch
      ? [
          { heading: "Factures", entries: documents(invoices, "invoices", FileText) },
          { heading: "Devis", entries: documents(quotes, "quotes", FileText) },
          { heading: "Avoirs", entries: documents(creditNotes, "credit-notes", RefreshCcw) },
          {
            heading: "Clients",
            entries: clients
              .filter((c) => !c.deletedAt && (matchesSearch(search, c.name, c.email, c.nif, c.rccm) || matchesPhone(search, c.phone)))
              .slice(0, MAX_PER_GROUP)
              .map((c) => ({
                id: `client-${c.id}`,
                icon: Users,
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
                icon: s.stockItemName ? Package : Briefcase,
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
          Aucun résultat pour « {search.trim()} ».
        </p>
      )}
      {groups.map((group) => (
        <CommandGroup key={group.heading} heading={group.heading}>
          {group.entries.map(({ id, icon: Icon, title, detail, onSelect }) => (
            <CommandItem key={id} value={id} onSelect={onSelect} className="gap-3 py-2.5 cursor-pointer">
              <Icon className="w-4 h-4 text-muted-foreground shrink-0" />
              <span className="text-foreground truncate">{title}</span>
              {detail && <span className="ml-auto pl-3 text-xs text-muted-foreground truncate max-w-[55%] shrink-0">{detail}</span>}
            </CommandItem>
          ))}
        </CommandGroup>
      ))}
    </CommandList>
  )
}
