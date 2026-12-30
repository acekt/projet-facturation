"use client"

import * as React from "react"
import { Search, Sparkles } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { AccountMenu } from "@/components/layout/account-menu"
import { DataStatusMenu } from "@/components/layout/data-status-menu"
import { NotificationsMenu } from "@/components/layout/notifications-menu"
import { UpdateButton } from "@/components/layout/update-button"
import { useStore, type User } from "@/lib/store"
import { cn } from "@/lib/utils"

export interface TopBarProps {
  onCommandOpen: () => void
  onOpenPasswordChange?: () => void
  onNavigate?: (page: string) => void
  onCopilotToggle?: () => void
  copilotOpen?: boolean
  user?: User | null
  /** Posée sur la photo du tableau de bord : commandes en verre. */
  onPhoto?: boolean
}

export function TopBar({ onCommandOpen, onOpenPasswordChange, onNavigate, onCopilotToggle, copilotOpen, user: propUser, onPhoto = false }: TopBarProps) {
  const storeUser = useStore((state) => state.user)
  const user = propUser || storeUser
  const variant = onPhoto ? "glass" : "outline"

  return (
    <header className={cn("@container/barre relative z-30 shrink-0", onPhoto && "on-photo")}>
      <div className="flex items-center gap-2.5 py-4 pr-(--page-fenetre,var(--page)) pl-(--page)">
        <button
          type="button"
          onClick={onCommandOpen}
          aria-label="Rechercher un client, une facture ou un article (Ctrl+K)"
          className={cn(
            "flex h-(--commande) min-w-0 max-w-107.5 flex-[99_1_0%] cursor-pointer items-center gap-2.5 rounded-lg pr-2 pl-3.5 text-left text-sm transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring",
            onPhoto
              ? "glass glass-hover"
              : "border border-border bg-card text-muted-foreground shadow-xs hover:border-input hover:bg-surface-hover"
          )}
        >
          <Search className="size-4.5 shrink-0" aria-hidden="true" />
          <span className={cn("min-w-0 flex-1 truncate", onPhoto && "text-[#e4ecff]")}>Un client, une facture, un article</span>
          <kbd
            className={cn(
              "shrink-0 rounded-sm px-2 py-1 font-sans text-xs font-semibold @max-[560px]/barre:hidden",
              onPhoto ? "bg-white/18 text-white" : "bg-surface-sunken text-muted-foreground"
            )}
          >
            Ctrl K
          </kbd>
        </button>

        <span className="flex-1" />

        <UpdateButton onPhoto={onPhoto} />
        {onCopilotToggle && (
          <Button
            variant={copilotOpen ? "default" : variant}
            onClick={onCopilotToggle}
            aria-label="Ouvrir Facturier Copilot IA (Ctrl+J)"
            aria-expanded={Boolean(copilotOpen)}
            className="px-3.5 @max-[770px]/barre:w-(--commande) @max-[770px]/barre:px-0"
          >
            <Sparkles aria-hidden="true" />
            <span className="@max-[770px]/barre:hidden">Copilot</span>
          </Button>
        )}
        <DataStatusMenu role={user?.role} onNavigate={onNavigate} triggerVariant={variant} />
        <NotificationsMenu onNavigate={onNavigate} triggerVariant={variant} />
        <AccountMenu user={user} onOpenPasswordChange={onOpenPasswordChange} triggerVariant={variant} />
      </div>
    </header>
  )
}
