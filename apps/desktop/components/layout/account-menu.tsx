"use client"

import * as React from "react"
import { ChevronDown, KeyRound, LogOut, Monitor, Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"
import { Button } from "@workspace/ui/components/button"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { PopoverChoice, PopoverHeading } from "@workspace/ui/components/popover-parts"
import { LogoutDialog } from "@/components/auth/LogoutDialog"
import { SegmentedControl } from "@/components/features/common/SegmentedControl"
import type { User } from "@/lib/store"
import { getInitials } from "@/lib/utils"
import { ofName } from "@/lib/utils/french"

type ThemeName = "light" | "dark" | "system"

const THEMES = [
  { value: "light", label: <><Sun className="size-4" aria-hidden="true" />Clair</> },
  { value: "dark", label: <><Moon className="size-4" aria-hidden="true" />Sombre</> },
  { value: "system", label: <><Monitor className="size-4" aria-hidden="true" />Auto</> },
] as const satisfies ReadonlyArray<{ value: ThemeName; label: React.ReactNode }>

/** Compte connecté : thème, mot de passe, déconnexion. */
export function AccountMenu({
  user,
  onOpenPasswordChange,
  triggerVariant,
}: {
  user: User | null
  onOpenPasswordChange?: () => void
  triggerVariant: "glass" | "outline"
}) {
  const { theme, setTheme } = useTheme()
  const [open, setOpen] = React.useState(false)
  const [showLogoutDialog, setShowLogoutDialog] = React.useState(false)
  const name = user?.name || "Utilisateur"

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant={triggerVariant} aria-label={`Compte ${ofName(name)}`} className="gap-2 pr-2.5 pl-[5px] has-[>svg]:pr-2.5 has-[>svg]:pl-[5px]">
            <span
              aria-hidden="true"
              className="flex size-[34px] items-center justify-center rounded-[9px] bg-white text-[13.5px] font-bold text-[#103fc6] shadow-[inset_0_0_0_1px_rgba(16,63,198,.14)]"
            >
              {getInitials(user?.name, "U")}
            </span>
            <ChevronDown className="size-4" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" aria-label="Compte" className="w-[296px] px-2 pt-3.5 pb-2">
          <PopoverHeading className="px-2.5 pb-3" title={name} hint={user?.role === "admin" ? "Administrateur" : "Opérateur"} />
          <SegmentedControl
            label="Thème"
            options={THEMES}
            value={(theme as ThemeName | undefined) ?? "system"}
            onChange={setTheme}
            className="mx-1 mb-2 flex-nowrap [&>button]:flex-1 [&>button]:px-2 [&>button>span]:justify-center"
          />
          <PopoverChoice
            icon={KeyRound}
            tone="royal"
            title="Changer mon mot de passe"
            onClick={() => {
              setOpen(false)
              onOpenPasswordChange?.()
            }}
          />
          <PopoverChoice
            icon={LogOut}
            tone="corail"
            title="Se déconnecter"
            onClick={() => {
              setOpen(false)
              setShowLogoutDialog(true)
            }}
          />
        </PopoverContent>
      </Popover>
      <LogoutDialog open={showLogoutDialog} onOpenChange={setShowLogoutDialog} />
    </>
  )
}
