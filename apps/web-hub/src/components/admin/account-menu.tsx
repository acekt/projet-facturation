"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { ChevronDown, LogOut, Monitor, Moon, Settings, ShieldCheck, Sun } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { ChoiceContent, PopoverChoice, PopoverHeading, choiceClassName } from "@workspace/ui/components/popover-parts";
import { Segmented } from "@workspace/ui/components/segmented";
import { ofName } from "@workspace/ui/lib/french";

export interface HubUser {
  email: string;
  fullName?: string | null;
  aalLevel?: string;
}

type ThemeName = "light" | "dark" | "system";
const THEMES: ReadonlyArray<{ value: ThemeName; label: React.ReactNode }> = [
  { value: "light", label: <><Sun className="size-4" aria-hidden="true" />Clair</> },
  { value: "dark", label: <><Moon className="size-4" aria-hidden="true" />Sombre</> },
  { value: "system", label: <><Monitor className="size-4" aria-hidden="true" />Auto</> },
];

/** Initiales du prénom et du nom ; sans nom, les deux premières lettres de l'adresse. */
export function accountInitials(user: HubUser): string {
  const words = (user.fullName || "").trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] || user.email || "SA").slice(0, 2)).toUpperCase();
}

export const isDoublyAuthenticated = (user: HubUser) => (user.aalLevel || "AAL2") === "AAL2";

/** Compte connecté : thème, paramètres, déconnexion. */
export function AccountMenu({ user, logoutAction, triggerVariant }: { user: HubUser; logoutAction?: () => Promise<void>; triggerVariant: "glass" | "outline" }) {
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [leaving, startLogout] = useTransition();
  const name = user.fullName || "Super-administrateur";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant={triggerVariant} aria-label={`Compte ${ofName(name)}`} className="gap-2 pr-2.5 pl-[5px] has-[>svg]:pr-2.5 has-[>svg]:pl-[5px]">
          <span
            aria-hidden="true"
            className="flex size-[34px] items-center justify-center rounded-[9px] bg-white text-[13.5px] font-bold text-[#103fc6] shadow-[inset_0_0_0_1px_rgba(16,63,198,.14)]"
          >
            {accountInitials(user)}
          </span>
          <ChevronDown className="size-4" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Compte" className="w-[306px] px-2 pt-3.5 pb-2">
        <PopoverHeading className="px-2.5 pb-2" title={<span className="block break-words">{name}</span>} hint={<span className="block break-all">{user.email}</span>} />
        <p className="flex items-center gap-2 px-2.5 pb-3 text-sm font-semibold text-turquoise-ink">
          <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
          {isDoublyAuthenticated(user) ? "Double authentification active" : "Double authentification requise"}
        </p>
        <Segmented label="Thème" options={THEMES} value={(theme as ThemeName | undefined) ?? "system"} onChange={setTheme} className="mx-1 mb-2" />
        <Link href="/admin/settings" onClick={() => setOpen(false)} className={choiceClassName}>
          <ChoiceContent icon={Settings} tone="royal" title="Paramètres" hint="État de la configuration du serveur" />
        </Link>
        {logoutAction && (
          <PopoverChoice
            icon={LogOut}
            tone="corail"
            title={leaving ? "Déconnexion…" : "Se déconnecter"}
            disabled={leaving}
            onClick={() => startLogout(() => logoutAction())}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
