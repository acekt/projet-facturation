"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ShieldCheck, LogOut, ChevronDown, Settings } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { CommandPalette, CommandPaletteTrigger } from "./command-palette";
import { AdminBreadcrumb } from "./breadcrumb";

export interface AdminHeaderProps {
  user?: {
    email: string;
    fullName?: string | null;
    aalLevel?: string;
  };
  logoutAction?: () => Promise<void>;
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
}

export function AdminHeader({ user, logoutAction }: AdminHeaderProps = {}) {
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [loggingOut, startLogout] = useTransition();

  // Initiales du prénom et du nom ; sans nom, les deux premières lettres de l'adresse.
  const words = (user?.fullName || "").trim().split(/\s+/).filter(Boolean);
  const userInitials = (words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] || user?.email || "SA").substring(0, 2)).toUpperCase();

  return (
    <>
      <header className="h-16 border-b border-border bg-card/80 backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-40 transition-colors shadow-xs">
        {/* Section gauche : Fil d'Ariane contextuel */}
        <div className="flex items-center gap-3 min-w-0">
          <AdminBreadcrumb />
        </div>

        {/* Section centrale & droite : Recherche ⌘K + Status + ThemeToggle + Profil */}
        <div className="flex items-center gap-3 shrink-0">
          {/* Déclencheur Palette de commande ⌘K */}
          <div className="w-44 sm:w-60 md:w-72">
            <CommandPaletteTrigger onClick={() => setIsCommandOpen(true)} />
          </div>

          <div className="w-px h-5 bg-border hidden sm:block" />

          {/* Sélecteur de thème Clair / Sombre unifié */}
          <ThemeToggle />

          {/* Menu Profil utilisateur avec Avatar (si user fourni) */}
          {user && (
            <>
              <div className="w-px h-5 bg-border hidden sm:block" />
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="flex items-center gap-2 p-1 pl-1.5 rounded-full hover:bg-secondary border border-transparent hover:border-border transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label="Menu de votre compte"
                >
                  <span className="h-8 w-8 rounded-full bg-primary text-primary-foreground font-extrabold text-xs flex items-center justify-center shadow-sm">
                    {userInitials}
                  </span>
                  <ChevronDown className="h-3 w-3 text-muted-foreground group-hover:text-foreground hidden sm:block" aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64 text-xs">
                  <DropdownMenuLabel className="space-y-1">
                    <p className="font-semibold text-foreground truncate">{user.fullName || "Super-administrateur"}</p>
                    <p className="text-[11px] font-normal text-muted-foreground truncate" title={user.email}>{user.email}</p>
                    <p className="inline-flex items-center gap-1 text-[11px] font-normal text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      {(user.aalLevel || "AAL2") === "AAL2" ? "Double authentification active" : "Double authentification requise"}
                    </p>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild className="text-xs cursor-pointer">
                    <Link href="/admin/settings">
                      <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                      Paramètres
                    </Link>
                  </DropdownMenuItem>
                  {logoutAction && (
                    <DropdownMenuItem
                      variant="destructive"
                      disabled={loggingOut}
                      className="text-xs cursor-pointer"
                      onSelect={() => startLogout(() => logoutAction())}
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      Se déconnecter
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        </div>
      </header>

      {/* Palette de commande modale */}
      <CommandPalette isOpen={isCommandOpen} onOpen={() => setIsCommandOpen(true)} onClose={() => setIsCommandOpen(false)} />
    </>
  );
}
