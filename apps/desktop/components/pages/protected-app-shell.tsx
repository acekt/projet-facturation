"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { motion } from "framer-motion"
import { Loader2 } from "lucide-react"
import { Sidebar, TopBar, getPageTitle } from "@/components/layout/navigation"
import { CommandMenu } from "@/components/layout/command-menu"
import { FacturierCopilotDrawer } from "@/components/ai/FacturierCopilotDrawer"
import { ForcePasswordChangeDialog } from "@/components/auth/force-password-change-dialog"
import { Dashboard } from "@/components/pages/dashboard"
import { useStore } from "@/lib/store"
import { DataSync } from "@/components/data-sync"
import { SessionIdleGuard } from "@/components/auth/session-idle-guard"
import { AnnouncementBanner } from "@/components/layout/announcement-banner"
import { LicenseBanner } from "@/components/layout/license-banner"
import type { UserResponse } from "@/lib/types/api"
import { Permissions } from "@/lib/permissions"
import { clearPendingCommandNavigation } from "@/lib/command-navigation"
import { requestNavigation } from "@/lib/navigation-guard"
import { useNarrowWindow } from "@/lib/hooks/use-narrow-window"

const PageLoadingFallback = () => (
  <div className="flex-1 flex flex-col items-center justify-center min-h-[300px]">
    <Loader2 className="w-8 h-8 text-primary animate-spin" />
    <span className="mt-3 text-xs text-muted-foreground font-medium">Chargement…</span>
  </div>
)

async function retryDynamicImport<T>(
  loader: () => Promise<T>,
  retries = 3,
  delayMs = 1500
): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      return await loader()
    } catch (error) {
      lastError = error
      if (attempt < retries - 1) {
        await new Promise((resolve) => setTimeout(resolve, delayMs))
      }
    }
  }
  throw lastError
}

const InvoicesPage = dynamic(() => retryDynamicImport(() => import("@/components/pages/invoices").then((m) => m.InvoicesPage)), { loading: () => <PageLoadingFallback />, ssr: false })
const QuotesPage = dynamic(() => retryDynamicImport(() => import("@/components/pages/quotes").then((m) => m.QuotesPage)), { loading: () => <PageLoadingFallback />, ssr: false })
const QuoteEditor = dynamic(() => retryDynamicImport(() => import("@/components/pages/quote-editor").then((m) => m.QuoteEditor)), { loading: () => <PageLoadingFallback />, ssr: false })
const InvoiceEditor = dynamic(() => retryDynamicImport(() => import("@/components/pages/invoice-editor").then((m) => m.InvoiceEditor)), { loading: () => <PageLoadingFallback />, ssr: false })
const ClientsPage = dynamic(() => retryDynamicImport(() => import("@/components/pages/clients").then((m) => m.ClientsPage)), { loading: () => <PageLoadingFallback />, ssr: false })
const ServicesPage = dynamic(() => retryDynamicImport(() => import("@/components/pages/services").then((m) => m.ServicesPage)), { loading: () => <PageLoadingFallback />, ssr: false })
const SettingsPage = dynamic(() => retryDynamicImport(() => import("@/components/pages/settings").then((m) => m.SettingsPage)), { loading: () => <PageLoadingFallback />, ssr: false })
const CreditNotesPage = dynamic(() => retryDynamicImport(() => import("@/components/pages/credit-notes").then((m) => m.CreditNotesPage)), { loading: () => <PageLoadingFallback />, ssr: false })
const AuditLogsPage = dynamic(() => retryDynamicImport(() => import("@/components/pages/audit-logs").then((m) => m.AuditLogsPage)), { loading: () => <PageLoadingFallback />, ssr: false })
const StockPage = dynamic(() => retryDynamicImport(() => import("@/components/pages/stock").then((m) => m.StockPage)), { loading: () => <PageLoadingFallback />, ssr: false })
const UsersPage = dynamic(() => retryDynamicImport(() => import("@/components/pages/users").then((m) => m.UsersPage)), { loading: () => <PageLoadingFallback />, ssr: false })
const LedgerPage = dynamic(() => retryDynamicImport(() => import("@/components/pages/ledger").then((m) => m.LedgerPage)), { loading: () => <PageLoadingFallback />, ssr: false })
const UserEditor = dynamic(() => retryDynamicImport(() => import("@/components/pages/user-editor").then((m) => m.UserEditor)), { loading: () => <PageLoadingFallback />, ssr: false })
const NotificationsPage = dynamic(() => retryDynamicImport(() => import("@/components/pages/notifications").then((m) => m.NotificationsPage)), { loading: () => <PageLoadingFallback />, ssr: false })

/**
 * Préchargement des modules en tâche de fond, après le chargement des données.
 * Sans lui, le premier clic sur chaque module attend le téléchargement et
 * l'évaluation de son chunk (plusieurs secondes en mode dev webpack).
 * Mêmes spécificateurs que les `dynamic()` ci-dessus : webpack partage le chunk.
 */
const PAGE_PRELOADERS: ReadonlyArray<() => Promise<unknown>> = [
  () => import("@/components/pages/invoices"),
  () => import("@/components/pages/quotes"),
  () => import("@/components/pages/clients"),
  () => import("@/components/pages/invoice-editor"),
  () => import("@/components/pages/quote-editor"),
  () => import("@/components/pages/services"),
  () => import("@/components/pages/stock"),
  () => import("@/components/pages/credit-notes"),
  () => import("@/components/pages/ledger"),
  () => import("@/components/pages/notifications"),
  () => import("@/components/pages/settings"),
  () => import("@/components/pages/users"),
  () => import("@/components/pages/user-editor"),
  () => import("@/components/pages/audit-logs"),
]

function usePreloadPageModules(enabled: boolean) {
  React.useEffect(() => {
    if (!enabled || typeof window === "undefined") return
    let cancelled = false
    let idleHandle: number | undefined
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined
    const queue = [...PAGE_PRELOADERS]

    // Un module à la fois, pendant les temps morts du thread principal
    const scheduleNext = () => {
      if (cancelled || queue.length === 0) return
      const run = () => {
        const load = queue.shift()
        if (!load || cancelled) return
        load().catch(() => {}).finally(scheduleNext)
      }
      if (typeof window.requestIdleCallback === "function") {
        idleHandle = window.requestIdleCallback(run, { timeout: 3000 })
      } else {
        timeoutHandle = setTimeout(run, 200)
      }
    }
    scheduleNext()

    return () => {
      cancelled = true
      if (idleHandle !== undefined && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleHandle)
      }
      if (timeoutHandle !== undefined) clearTimeout(timeoutHandle)
    }
  }, [enabled])
}

const ADMIN_ONLY_PAGES = new Set(["users", "new-user", "edit-user", "audit"])
// Lot L8 (ADR-0101) : l'accès aux pages d'administration suit la table unique des droits.
const canOpenPage = (page: string, role: string | null | undefined) =>
  !ADMIN_ONLY_PAGES.has(page) || (page === "audit" ? Permissions.viewAuditLog(role) : Permissions.manageUsers(role))

/** Écrans de création : les rouvrir depuis eux-mêmes (« Nouvelle facture ») repart d'un formulaire vierge. */
const CREATION_PAGES = new Set(["new-invoice", "new-quote", "new-user"])

/** Oublie un brouillon préparé par l'assistant dont l'ouverture vient d'être refusée. */
function discardCopilotPrefill() {
  const win = window as unknown as Record<string, unknown>
  delete win.__facturierCopilotInvoicePrefill
  delete win.__facturierCopilotQuotePrefill
}

interface ProtectedAppShellProps {
  initialUser: UserResponse
}

export function ProtectedAppShell({ initialUser }: ProtectedAppShellProps) {
  const user = useStore(state => state.user)
  const setUser = useStore(state => state.setUser)
  const isDataLoaded = useStore(state => state.isDataLoaded)

  // Synchronisation prioritaire du store avec l'utilisateur validé par le Server Component
  React.useEffect(() => {
    if (initialUser) {
      const state = useStore.getState();
      if (
        !state.user ||
        state.user.id !== initialUser.id ||
        state.user.role !== initialUser.role ||
        state.user.force_password_change !== initialUser.force_password_change
      ) {
        setUser(initialUser);
      }
      // Mission 09, lot 5 : notifications « lues » propres à l'utilisateur connecté (et non au poste).
      useStore.getState().loadNotificationReadStateForUser(initialUser.id);
    }
  }, [initialUser, setUser]);

  // Signal de transition fluide depuis le splash screen Electron
  React.useEffect(() => {
    window.electron?.reportAppReady?.();
  }, []);

  const [currentPage, setCurrentPage] = React.useState("dashboard")
  const [editingId, setEditingId] = React.useState<string | null>(null)
  // Change à chaque ouverture d'écran : fait repartir un éditeur à zéro.
  const [visit, setVisit] = React.useState(0)
  // Fenêtre étroite : le menu se replie de lui-même, sinon les listes perdent la colonne des montants. Le choix fait
  // à la main l'emporte, jusqu'au prochain changement de taille de fenêtre.
  const isNarrowWindow = useNarrowWindow(1280)
  const [sidebarChoice, setSidebarChoice] = React.useState<{ narrow: boolean; collapsed: boolean } | null>(null)
  const sidebarCollapsed = sidebarChoice?.narrow === isNarrowWindow ? sidebarChoice.collapsed : isNarrowWindow
  const [commandOpen, setCommandOpen] = React.useState(false)
  const [copilotOpen, setCopilotOpen] = React.useState(false)
  const [passwordDialogOpen, setPasswordDialogOpen] = React.useState(false)

  usePreloadPageModules(isDataLoaded)

  // L'utilisateur du store est prioritaire après hydratation pour refléter en temps réel force_password_change = 0
  const effectiveUser = user || initialUser
  const isMandatoryPasswordChange = Boolean(
    effectiveUser &&
      (effectiveUser.force_password_change === 1 || effectiveUser.force_password_change === true)
  )
  // Copilot IA réservé à l'administrateur jusqu'à la validation de BD-02 : ni bouton, ni raccourci, ni panneau pour
  // les autres rôles. Le serveur refuse de toute façon (resolveCopilotContext).
  const canUseCopilot = Permissions.useCopilot(effectiveUser?.role)

  // Raccourcis clavier globaux Cmd/Ctrl+K (Palette) et Cmd/Ctrl+J (Facturier Copilot IA)
  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isMandatoryPasswordChange) return
      const key = e.key.toLowerCase()
      if (key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setCommandOpen((open) => !open)
      } else if (key === "j" && (e.metaKey || e.ctrlKey) && canUseCopilot) {
        e.preventDefault()
        setCopilotOpen((open) => !open)
      }
    }
    document.addEventListener("keydown", down)
    return () => document.removeEventListener("keydown", down)
  }, [isMandatoryPasswordChange, canUseCopilot])

  const navigateTo = React.useCallback(
    (page: string, options?: { editingId?: string | null }) => {
      if (!canOpenPage(page, effectiveUser?.role)) {
        return
      }
      React.startTransition(() => {
        setEditingId(options?.editingId ?? null)
        setCurrentPage(page)
        setVisit((n) => n + 1)
      })
    },
    [effectiveUser?.role]
  )

  // Menu, Ctrl+K, notifications et assistant passent tous ici : une saisie en cours demande confirmation (ADR-0106).
  const handlePageChange = React.useCallback(
    (page: string) => {
      if (page === currentPage && !CREATION_PAGES.has(page)) return
      requestNavigation(
        () => navigateTo(page, { editingId: null }),
        () => {
          clearPendingCommandNavigation()
          discardCopilotPrefill()
        }
      )
    },
    [navigateTo, currentPage]
  )

  const renderPage = React.useCallback(() => {
    // Protection RBAC stricte sur les vues réservées à l'Administrateur
    if (!canOpenPage(currentPage, effectiveUser?.role)) {
      return <Dashboard onNavigate={handlePageChange} user={effectiveUser} />
    }

    switch (currentPage) {
      case "dashboard":
        return <Dashboard onNavigate={handlePageChange} user={effectiveUser} />
      case "users":
        return (
          <UsersPage 
            onCreateUser={() => navigateTo("new-user", { editingId: null })}
            onEditUser={(id: string) => navigateTo("edit-user", { editingId: id })}
          />
        )
      case "new-user":
        return (
          <UserEditor
            key={`user-editor-new-${visit}`}
            onBack={() => navigateTo("users", { editingId: null })}
            editingId={null}
          />
        )
      case "edit-user":
        return (
          <UserEditor
            key={`user-editor-edit-${editingId || "edit"}`}
            onBack={() => navigateTo("users", { editingId: null })}
            editingId={editingId}
          />
        )
      case "quotes":
        return (
          <QuotesPage
            onCreateQuote={(id) => navigateTo(id ? "edit-quote" : "new-quote", { editingId: id || null })}
          />
        )
      case "new-quote":
      case "edit-quote":
        return (
          <QuoteEditor
            key={`quote-editor-${editingId || `new-${visit}`}`}
            onBack={() => navigateTo("quotes", { editingId: null })}
            editingId={editingId}
          />
        )
      case "invoices":
        return (
          <InvoicesPage 
            onCreateInvoice={() => navigateTo("new-invoice", { editingId: null })} 
            onEditInvoice={(id) => navigateTo("edit-invoice", { editingId: id })} 
          />
        )
      case "new-invoice":
        return (
          <InvoiceEditor
            key={`invoice-editor-new-${visit}`}
            onBack={() => navigateTo("invoices", { editingId: null })}
            editingId={null}
          />
        )
      case "edit-invoice":
        return (
          <InvoiceEditor
            key={`invoice-editor-edit-${editingId || "edit"}`}
            onBack={() => navigateTo("invoices", { editingId: null })}
            editingId={editingId}
          />
        )
      case "clients":
        return <ClientsPage />
      case "services":
        return <ServicesPage />
      case "stock":
        return <StockPage />
      case "credit-notes":
        return <CreditNotesPage />
      case "ledger":
        return <LedgerPage />
      case "notifications":
        return <NotificationsPage onNavigate={handlePageChange} />
      case "audit":
        return <AuditLogsPage />
      case "settings":
        return <SettingsPage />
      default:
        return <Dashboard onNavigate={handlePageChange} user={effectiveUser} />
    }
  }, [currentPage, handlePageChange, navigateTo, editingId, visit, effectiveUser])

  // Audit 24/12 : titre de fenêtre par section. Sans lui, l'annonceur de navigation des lecteurs d'écran
  // répétait « Bienvenue » (titre de l'écran de connexion) sur toutes les pages de l'application.
  React.useEffect(() => {
    const label = getPageTitle(currentPage)
    document.title = label ? `${label} — Facturier` : "Facturier"
  }, [currentPage])

  return (
    <div className="h-screen bg-background overflow-hidden flex flex-col">
      <DataSync />
      <SessionIdleGuard />
      {/* Portail de changement de mot de passe obligatoire ou volontaire */}
      <ForcePasswordChangeDialog
        open={isMandatoryPasswordChange || passwordDialogOpen}
        isMandatory={isMandatoryPasswordChange}
        onOpenChange={setPasswordDialogOpen}
      />
      {/* Sidebar */}
      <Sidebar
        currentPage={currentPage}
        onPageChange={handlePageChange}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarChoice({ narrow: isNarrowWindow, collapsed: !sidebarCollapsed })}
        user={effectiveUser}
      />
      {/* Top Bar */}
      <TopBar 
        collapsed={sidebarCollapsed} 
        onCommandOpen={() => !isMandatoryPasswordChange && setCommandOpen(true)} 
        onOpenPasswordChange={() => setPasswordDialogOpen(true)}
        onNavigate={handlePageChange}
        onCopilotToggle={canUseCopilot ? () => !isMandatoryPasswordChange && setCopilotOpen((prev) => !prev) : undefined}
        copilotOpen={canUseCopilot && copilotOpen && !isMandatoryPasswordChange}
        user={effectiveUser}
      />
      {/* Command Menu */}
      <CommandMenu
        open={commandOpen && !isMandatoryPasswordChange}
        onOpenChange={setCommandOpen}
        onNavigate={handlePageChange}
      />
      {/* Facturier Copilot IA Drawer (administrateur seulement, BD-02) */}
      {canUseCopilot && (
        <FacturierCopilotDrawer
          open={copilotOpen && !isMandatoryPasswordChange}
          onOpenChange={setCopilotOpen}
          contextTab={currentPage}
          onNavigate={handlePageChange}
        />
      )}
      {/* Main Content */}
      <motion.main
        initial={false}
        animate={{ marginLeft: sidebarCollapsed ? 72 : 260 }}
        transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
        className="h-screen pt-16 flex flex-col overflow-hidden relative"
      >
        <LicenseBanner />
        <AnnouncementBanner />
        {/* Pas d'animation de sortie : la page suivante est montée immédiatement
            (l'ancien AnimatePresence mode="wait" ajoutait ~200 ms à chaque navigation). */}
        <motion.div
          key={currentPage}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.15, ease: [0.4, 0, 0.2, 1] }}
          className="flex-1 flex flex-col overflow-hidden px-8 py-6 h-full relative"
        >
          {renderPage()}
        </motion.div>
      </motion.main>
    </div>
  )
}
