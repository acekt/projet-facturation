"use client"

import * as React from "react"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@workspace/ui/components/command"
import {
  FileText,
  Users,
  Plus,
  LayoutDashboard,
  Settings,
  Briefcase,
  RefreshCcw,
  ScrollText,
  BookOpen,
  KeyRound,
  Package,
} from "lucide-react"
import { useStore } from "@/lib/store"
import { dispatchCommandNavigation } from "@/lib/command-navigation"

interface CommandMenuProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onNavigate: (page: string) => void
}

// ── Source de vérité RBAC — alignée sur navigation.tsx & store.ts ───────────
const quickActions = [
  { id: "new-quote", label: "Nouveau devis", description: "Créer un nouveau devis", icon: Plus, iconBg: "bg-blue-500/10", iconColor: "text-blue-500", roles: ["admin", "user"] },
  { id: "new-invoice", label: "Nouvelle facture", description: "Créer une nouvelle facture", icon: Plus, iconBg: "bg-indigo-500/10", iconColor: "text-indigo-500", roles: ["admin", "user"] },
  { id: "clients", label: "Nouveau client", description: "Ajouter un client", icon: Users, iconBg: "bg-emerald-500/10", iconColor: "text-emerald-500", roles: ["admin"] },
  { id: "services", label: "Nouveau service", description: "Ajouter un service", icon: Briefcase, iconBg: "bg-amber-500/10", iconColor: "text-amber-500", roles: ["admin"] },
  { id: "new-user", label: "Nouvel utilisateur", description: "Ajouter un utilisateur", icon: Users, iconBg: "bg-purple-500/10", iconColor: "text-purple-500", roles: ["admin"] },
]

const navItems = [
  // Pilotage & Trésorerie
  { id: "dashboard", label: "Tableau de bord", icon: LayoutDashboard, roles: ["admin", "user"] },
  { id: "ledger", label: "Livre des comptes", icon: BookOpen, roles: ["admin", "user"] },
  // Ventes & Documents
  { id: "invoices", label: "Factures", icon: FileText, roles: ["admin", "user"] },
  { id: "quotes", label: "Devis", icon: FileText, roles: ["admin", "user"] },
  { id: "credit-notes", label: "Avoirs", icon: RefreshCcw, roles: ["admin", "user"] },
  // Référentiel
  { id: "clients", label: "Clients", icon: Users, roles: ["admin", "user"] },
  { id: "services", label: "Services", icon: Briefcase, roles: ["admin", "user"] },
  { id: "stock", label: "Gestion de stock", icon: Package, roles: ["admin", "user"] },
  // Administration & Sécurité
  { id: "users", label: "Utilisateurs", icon: KeyRound, roles: ["admin"] },
  { id: "audit", label: "Journal Audit", icon: ScrollText, roles: ["admin"] },
  // Bottom
  { id: "settings", label: "Paramètres", icon: Settings, roles: ["admin", "user"] },
]

export function CommandMenu({ open, onOpenChange, onNavigate }: CommandMenuProps) {
  const invoices = useStore((state) => state.invoices)
  const quotes = useStore((state) => state.quotes)
  const creditNotes = useStore((state) => state.creditNotes)
  const clients = useStore((state) => state.clients)
  const services = useStore((state) => state.services)
  const user = useStore((state) => state.user)
  const [search, setSearch] = React.useState("")

  const role = user?.role || "user"
  const q = search.trim().toLowerCase()
  const maxItems = q.length > 0 ? 15 : 5

  const handleSelect = (page: string, targetQuery?: string, statusFilter?: string) => {
    dispatchCommandNavigation(onNavigate, page, targetQuery, statusFilter)
    onOpenChange(false)
    setSearch("")
  }

  // Filtrage RBAC dynamique
  const visibleQuickActions = quickActions.filter((a) => a.roles.includes(role))
  const visibleNavItems = navItems.filter((n) => n.roles.includes(role))

  const filteredInvoices = React.useMemo(
    () =>
      (invoices || [])
        .filter((i) => !i.deletedAt)
        .filter(
          (i) =>
            !q ||
            (i.number || "").toLowerCase().includes(q) ||
            (i.clientName || "").toLowerCase().includes(q) ||
            (i.date || "").toLowerCase().includes(q)
        )
        .slice(0, maxItems),
    [invoices, q, maxItems]
  )

  const filteredQuotes = React.useMemo(
    () =>
      (quotes || [])
        .filter((quote) => !quote.deletedAt)
        .filter(
          (quote) =>
            !q ||
            (quote.number || "").toLowerCase().includes(q) ||
            (quote.clientName || "").toLowerCase().includes(q) ||
            (quote.date || "").toLowerCase().includes(q)
        )
        .slice(0, maxItems),
    [quotes, q, maxItems]
  )

  const filteredCreditNotes = React.useMemo(
    () =>
      (creditNotes || [])
        .filter((cn) => !cn.deletedAt)
        .filter(
          (cn) =>
            !q ||
            (cn.number || "").toLowerCase().includes(q) ||
            (cn.clientName || "").toLowerCase().includes(q) ||
            (cn.reason || "").toLowerCase().includes(q) ||
            (cn.date || "").toLowerCase().includes(q)
        )
        .slice(0, maxItems),
    [creditNotes, q, maxItems]
  )

  const filteredClients = React.useMemo(
    () =>
      (clients || [])
        .filter((c) => !c.deletedAt)
        .filter(
          (c) =>
            !q ||
            (c.name || "").toLowerCase().includes(q) ||
            (c.email || "").toLowerCase().includes(q) ||
            (c.nif || "").toLowerCase().includes(q) ||
            (c.rccm || "").toLowerCase().includes(q) ||
            (c.phone || "").toLowerCase().includes(q)
        )
        .slice(0, maxItems),
    [clients, q, maxItems]
  )

  const filteredServices = React.useMemo(
    () =>
      (services || [])
        .filter((s) => !(s as any).deletedAt)
        .filter(
          (s) =>
            !q ||
            (s.name || "").toLowerCase().includes(q) ||
            (s.description || "").toLowerCase().includes(q) ||
            ((s as any).stockItemName || "").toLowerCase().includes(q)
        )
        .slice(0, maxItems),
    [services, q, maxItems]
  )

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput
        placeholder="Rechercher une facture, un devis, un avoir, un client..."
        className="border-b border-border"
        value={search}
        onValueChange={setSearch}
      />
      <CommandList className="max-h-[420px]">
        <CommandEmpty>Aucun résultat trouvé pour &quot;{search}&quot;.</CommandEmpty>

        {visibleQuickActions.length > 0 && (
          <CommandGroup heading="Actions rapides">
            {visibleQuickActions.map((action) => (
              <CommandItem
                key={action.id}
                value={`${action.label} ${action.description}`}
                onSelect={() => handleSelect(action.id)}
                className="gap-3 py-3 cursor-pointer"
              >
                <div className={`w-8 h-8 rounded-lg ${action.iconBg} flex items-center justify-center`}>
                  <action.icon className={`w-4 h-4 ${action.iconColor}`} />
                </div>
                <div>
                  <p className="font-medium text-foreground">{action.label}</p>
                  <p className="text-xs text-muted-foreground">{action.description}</p>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        <CommandSeparator />

        <CommandGroup heading="Navigation">
          {visibleNavItems.map((item) => (
            <CommandItem
              key={item.id}
              value={`Navigation ${item.label}`}
              onSelect={() => handleSelect(item.id)}
              className="gap-3 py-2 cursor-pointer"
            >
              <item.icon className="w-4 h-4 text-muted-foreground" />
              <span className="text-foreground">{item.label}</span>
            </CommandItem>
          ))}
        </CommandGroup>

        <CommandSeparator />

        {/* Recherche contextuelle : Factures */}
        {filteredInvoices.length > 0 && (
          <CommandGroup heading="Factures (2023–2026)">
            {filteredInvoices.map((invoice) => (
              <CommandItem
                key={invoice.id}
                value={`${invoice.number} ${invoice.clientName} ${invoice.date || ""} facture`}
                onSelect={() => handleSelect("invoices", invoice.number, "all")}
                className="gap-3 py-2 cursor-pointer"
              >
                <FileText className="w-4 h-4 text-muted-foreground" />
                <div className="flex-1 flex items-center justify-between gap-2">
                  <span className="font-mono text-foreground">{invoice.number}</span>
                  <span className="text-xs text-muted-foreground truncate">{invoice.clientName}</span>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {/* Recherche contextuelle : Devis */}
        {filteredQuotes.length > 0 && (
          <CommandGroup heading="Devis (2023–2026)">
            {filteredQuotes.map((quote) => (
              <CommandItem
                key={quote.id}
                value={`${quote.number} ${quote.clientName} ${quote.date || ""} devis`}
                onSelect={() => handleSelect("quotes", quote.number, "all")}
                className="gap-3 py-2 cursor-pointer"
              >
                <FileText className="w-4 h-4 text-blue-500" />
                <div className="flex-1 flex items-center justify-between gap-2">
                  <span className="font-mono text-foreground">{quote.number}</span>
                  <span className="text-xs text-muted-foreground truncate">{quote.clientName}</span>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {/* Recherche contextuelle : Avoirs */}
        {filteredCreditNotes.length > 0 && (
          <CommandGroup heading="Avoirs OHADA (2023–2026)">
            {filteredCreditNotes.map((cn) => (
              <CommandItem
                key={cn.id}
                value={`${cn.number} ${cn.clientName} ${cn.reason || ""} ${cn.date || ""} avoir`}
                onSelect={() => handleSelect("credit-notes", cn.number, "all")}
                className="gap-3 py-2 cursor-pointer"
              >
                <RefreshCcw className="w-4 h-4 text-amber-500" />
                <div className="flex-1 flex items-center justify-between gap-2">
                  <span className="font-mono text-foreground">{cn.number}</span>
                  <span className="text-xs text-muted-foreground truncate">{cn.clientName}</span>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {/* Recherche contextuelle : Clients */}
        {filteredClients.length > 0 && (
          <CommandGroup heading="Clients">
            {filteredClients.map((client) => (
              <CommandItem
                key={client.id}
                value={`${client.name} ${client.email || ""} ${client.nif || ""} ${client.rccm || ""} ${client.phone || ""} client`}
                onSelect={() => handleSelect("clients", client.name)}
                className="gap-3 py-2 cursor-pointer"
              >
                <Users className="w-4 h-4 text-muted-foreground" />
                <div className="flex-1 flex items-center justify-between gap-2">
                  <span className="text-foreground">{client.name}</span>
                  <span className="text-xs text-muted-foreground truncate">{client.nif || client.email}</span>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {/* Recherche contextuelle : Services */}
        {filteredServices.length > 0 && (
          <CommandGroup heading="Services & Catalogue">
            {filteredServices.map((service) => (
              <CommandItem
                key={service.id}
                value={`${service.name} ${service.description || ""} ${(service as any).stockItemName || ""} service`}
                onSelect={() => handleSelect("services", service.name)}
                className="gap-3 py-2 cursor-pointer"
              >
                <Briefcase className="w-4 h-4 text-muted-foreground" />
                <div className="flex-1 flex items-center justify-between gap-2">
                  <span className="text-foreground">{service.name}</span>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  )
}
