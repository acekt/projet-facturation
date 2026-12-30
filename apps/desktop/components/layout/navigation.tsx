"use client"

import * as React from "react"
import {
  BookOpen,
  ChevronDown,
  FilePenLine,
  LayoutDashboard,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ReceiptText,
  ScrollText,
  Settings,
  Undo2,
  UserCog,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react"
import { useShallow } from "zustand/react/shallow"
import { BrandLogo, BrandMark } from "@workspace/ui/components/brand-logo"
import { Button } from "@workspace/ui/components/button"
import { PHOTOS } from "@workspace/ui/components/illustration"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { PopoverChoice, PopoverRule } from "@workspace/ui/components/popover-parts"
import { Tooltip, TooltipContent, TooltipTrigger } from "@workspace/ui/components/tooltip"
import { CompanyCard } from "@/components/layout/company-card"
import { CREATE_ACTIONS, type CreateAction } from "@/components/layout/create-actions"
import { dispatchCommandNavigation, registerGlobalCommandNavigator } from "@/lib/command-navigation"
import type { LicenseInfo } from "@/lib/hooks/useLicense"
import { useStore, type User } from "@/lib/store"
import { cn } from "@/lib/utils"
import { isCreditNoteRefundDue, isInvoicePendingPayment, isPendingQuote } from "@/lib/utils/counters"

export { TopBar, type TopBarProps } from "./topbar"

export type NavGroup = 'pilotage' | 'sales' | 'repository' | 'admin' | 'bottom'

export interface NavItemConfig {
  id: string
  label: string
  icon: LucideIcon
  roles: string[]
  group: NavGroup
}

/** Rubriques du menu, dans l'ordre d'affichage. Un filet sépare les groupes. */
export const navItems: NavItemConfig[] = [
  // Pilotage et trésorerie
  { id: "dashboard", label: "Tableau de bord", icon: LayoutDashboard, roles: ['admin', 'user'], group: 'pilotage' },
  { id: "ledger", label: "Livre des comptes", icon: BookOpen, roles: ['admin', 'user'], group: 'pilotage' },

  // Ventes et documents
  { id: "invoices", label: "Factures", icon: ReceiptText, roles: ['admin', 'user'], group: 'sales' },
  { id: "quotes", label: "Devis", icon: FilePenLine, roles: ['admin', 'user'], group: 'sales' },
  { id: "credit-notes", label: "Avoirs", icon: Undo2, roles: ['admin', 'user'], group: 'sales' },

  // Référentiel
  { id: "clients", label: "Clients", icon: Users, roles: ['admin', 'user'], group: 'repository' },
  { id: "services", label: "Services", icon: Wrench, roles: ['admin', 'user'], group: 'repository' },
  { id: "stock", label: "Gestion de stock", icon: Package, roles: ['admin', 'user'], group: 'repository' },

  // Administration et sécurité
  { id: "users", label: "Utilisateurs", icon: UserCog, roles: ['admin'], group: 'admin' },
  { id: "audit", label: "Journal d'audit", icon: ScrollText, roles: ['admin'], group: 'admin' },

  { id: "settings", label: "Paramètres", icon: Settings, roles: ['admin', 'user'], group: 'bottom' },
]

/** Blocs du menu : les paramètres rejoignent l'administration. */
const NAV_BLOCKS: ReadonlyArray<readonly NavGroup[]> = [['pilotage'], ['sales'], ['repository'], ['admin', 'bottom']]

/** Titres des écrans qui n'ont pas leur entrée dans le menu ; `section` : entrée du menu à garder active. */
const SUB_PAGES: Record<string, { title: string; section?: string }> = {
  "new-invoice": { title: "Nouvelle facture", section: "invoices" },
  "edit-invoice": { title: "Modifier une facture", section: "invoices" },
  "new-quote": { title: "Nouveau devis", section: "quotes" },
  "edit-quote": { title: "Modifier un devis", section: "quotes" },
  "new-user": { title: "Nouvel utilisateur", section: "users" },
  "edit-user": { title: "Modifier un utilisateur", section: "users" },
  notifications: { title: "Notifications" },
}

export function getPageTitle(page: string): string | undefined {
  return navItems.find((item) => item.id === page)?.label ?? SUB_PAGES[page]?.title
}

const getActiveSection = (page: string) => SUB_PAGES[page]?.section ?? page

interface SidebarProps {
  currentPage: string
  onPageChange: (page: string) => void
  collapsed: boolean
  onToggle: () => void
  user?: User | null
  license?: LicenseInfo | null
}

export function Sidebar({ currentPage, onPageChange, collapsed, onToggle, user: propUser, license = null }: SidebarProps) {
  const {
    user: storeUser,
    invoices,
    quotes,
    creditNotes,
    lowStockAlerts,
    refreshStockData,
  } = useStore(
    useShallow((state) => ({
      user: state.user,
      invoices: state.invoices,
      quotes: state.quotes,
      creditNotes: state.creditNotes,
      lowStockAlerts: state.lowStockAlerts,
      refreshStockData: state.refreshStockData,
    }))
  )
  const role = (propUser || storeUser)?.role || 'user'

  const unpaidCount = React.useMemo(
    () => invoices.filter((i) => isInvoicePendingPayment(i, creditNotes)).length,
    [invoices, creditNotes]
  )
  // Les devis expirés (EXPIRED), convertis et refusés ne comptent pas : voir isPendingQuote.
  const pendingQuotesCount = React.useMemo(() => quotes.filter((q) => isPendingQuote(q)).length, [quotes])
  // Badge « Avoirs » : seulement les remboursements réellement dus (mission 09, lot 1).
  const openCreditNotesCount = React.useMemo(
    () => creditNotes.filter((cn) => isCreditNoteRefundDue(cn, invoices, creditNotes)).length,
    [creditNotes, invoices]
  )
  const badges: Record<string, { count: number; meaning: string }> = {
    invoices: { count: unpaidCount, meaning: "à encaisser" },
    quotes: { count: pendingQuotesCount, meaning: "en attente de réponse" },
    "credit-notes": { count: openCreditNotesCount, meaning: "à rembourser" },
    stock: { count: lowStockAlerts.length, meaning: "à réapprovisionner" },
  }

  React.useEffect(() => {
    registerGlobalCommandNavigator(onPageChange);
  }, [onPageChange]);

  React.useEffect(() => {
    void refreshStockData(false);
  }, [refreshStockData]);

  const activeSection = getActiveSection(currentPage)

  const renderItem = ({ id, label, icon: Icon }: NavItemConfig) => {
    const badge = badges[id]?.count ? badges[id] : null
    const isActive = activeSection === id
    const button = (
      <button
        type="button"
        onClick={() => onPageChange(id)}
        aria-current={isActive ? "page" : undefined}
        aria-label={collapsed ? `${label}${badge ? ` ${badge.count}` : ""}` : undefined}
        title={badge && !collapsed ? `${badge.count} ${badge.meaning}` : undefined}
        className={cn("menu-item [@media(max-height:779px)]:min-h-9", collapsed && "justify-center px-0")}
      >
        <Icon className="size-[19px] shrink-0" aria-hidden="true" />
        {!collapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
        {badge && (
          <span
            className={cn(
              "min-w-[22px] rounded-full text-center text-[12.5px] leading-none font-bold text-white tabular-nums",
              collapsed ? "absolute top-0 right-0 min-w-5 bg-[#2e66ff] px-1 py-[3px] text-[11px]" : "px-1.5 py-[5px]",
              !collapsed && (isActive ? "bg-white/25" : "bg-[rgba(191,205,242,.16)]")
            )}
          >
            {badge.count}
          </span>
        )}
      </button>
    )
    if (!collapsed) return <li key={id}>{button}</li>
    return (
      <li key={id}>
        <Tooltip>
          <TooltipTrigger asChild>{button}</TooltipTrigger>
          <TooltipContent side="right">{badge ? `${label}\u00a0: ${badge.count} ${badge.meaning}` : label}</TooltipContent>
        </Tooltip>
      </li>
    )
  }

  const toggleLabel = collapsed ? "Agrandir le menu" : "Réduire le menu"
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose

  return (
    <aside
      className={cn(
        "on-photo relative z-40 flex h-full shrink-0 flex-col overflow-hidden bg-(image:--menu-fond) pt-5 pb-3.5 transition-[width] duration-200 ease-out",
        collapsed ? "w-[76px] px-3" : "w-[248px] px-3.5"
      )}
    >
      {/* La photo n'occupe que la place laissée sous le menu : dans une fenêtre basse, elle s'efface devant les rubriques. */}
      <img
        src={PHOTOS.nuit.src}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="pointer-events-none absolute bottom-0 left-0 h-[clamp(110px,calc(100vh-570px),330px)] w-[248px] max-w-none object-cover opacity-[.62] select-none [mask-image:linear-gradient(180deg,transparent,#000_60%)]"
        style={{ objectPosition: "26% 78%" }}
      />

      <div className={cn("relative flex items-center pb-4", collapsed ? "flex-col gap-3" : "justify-between pl-2")}>
        {collapsed ? <BrandMark className="size-[34px]" /> : <BrandLogo markClassName="size-[33px]" />}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onToggle}
              aria-label={toggleLabel}
              aria-expanded={!collapsed}
              className="flex size-9 items-center justify-center rounded-[10px] text-sidebar-foreground transition-colors hover:bg-white/8 hover:text-white focus-visible:outline-3 focus-visible:outline-ring"
            >
              <ToggleIcon className="size-[18px]" aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">{toggleLabel}</TooltipContent>
        </Tooltip>
      </div>

      <CreateButton collapsed={collapsed} role={role} onNavigate={onPageChange} />

      <nav aria-label="Menu principal" className="relative -mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pt-3.5 pb-3 [mask-image:linear-gradient(180deg,transparent,#000_14px,#000_calc(100%-12px),transparent)] [scrollbar-width:none]">
        {NAV_BLOCKS.map((groups) => {
          const items = navItems.filter((item) => groups.includes(item.group) && item.roles.includes(role))
          if (items.length === 0) return null
          return (
            <ul
              key={groups[0]}
              className="space-y-0.5 [&+ul]:mt-2 [&+ul]:border-t [&+ul]:border-sidebar-border [&+ul]:pt-2"
            >
              {items.map(renderItem)}
            </ul>
          )
        })}
      </nav>

      <CompanyCard collapsed={collapsed} license={license} onOpenSettings={() => onPageChange("settings")} />
    </aside>
  )
}

/** « Nouvelle facture », l'action la plus fréquente, et tout ce qui se crée derrière la flèche. */
function CreateButton({ collapsed, role, onNavigate }: { collapsed: boolean; role: string; onNavigate: (page: string) => void }) {
  const [open, setOpen] = React.useState(false)
  const actions = CREATE_ACTIONS.filter((action) => !action.paletteOnly && action.allowed(role))
  const documents = actions.filter((action) => action.hint)
  const others = actions.filter((action) => !action.hint)

  const create = (action: CreateAction) => {
    setOpen(false)
    if (action.action) dispatchCommandNavigation(onNavigate, action.page, undefined, undefined, action.action)
    else onNavigate(action.page)
  }
  const choice = (action: CreateAction) => (
    <PopoverChoice key={action.id} icon={action.icon} tone={action.tone} title={action.title} hint={action.hint} onClick={() => create(action)} />
  )

  const newInvoice = (
    <Button
      variant="soleil"
      aria-label={collapsed ? "Nouvelle facture" : undefined}
      onClick={() => onNavigate("new-invoice")}
      className={collapsed ? "w-full rounded-b-sm px-0" : "min-w-0 flex-1 rounded-r-sm px-3"}
    >
      <Plus aria-hidden="true" />
      {!collapsed && <span>Nouvelle facture</span>}
    </Button>
  )

  return (
    <div className={cn("relative flex gap-0.5", collapsed && "flex-col")}>
      {collapsed ? (
        <Tooltip>
          <TooltipTrigger asChild>{newInvoice}</TooltipTrigger>
          <TooltipContent side="right">Nouvelle facture</TooltipContent>
        </Tooltip>
      ) : (
        newInvoice
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="soleil"
            aria-label="Créer autre chose"
            className={collapsed ? "h-7 w-full rounded-t-sm px-0" : "w-[42px] shrink-0 rounded-l-sm px-0"}
          >
            <ChevronDown aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          side={collapsed ? "right" : "bottom"}
          align={collapsed ? "start" : "end"}
          aria-label="Créer"
          className="w-[290px] p-2"
        >
          {documents.map(choice)}
          {others.length > 0 && <PopoverRule className="mx-2.5" />}
          {others.map(choice)}
        </PopoverContent>
      </Popover>
    </div>
  )
}
