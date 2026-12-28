"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@workspace/ui/lib/utils";
import { Layers } from "lucide-react";
import { HUB_SECTIONS, isActiveSection } from "@/lib/navigation";

/** Entrées du menu : la liste unique de lib/navigation (menu, mobile, fil d'Ariane, recherche). */
export const ADMIN_NAV_ITEMS = HUB_SECTIONS;

export function AdminSidebarNav() {
  const pathname = usePathname();

  return (
    <nav className="space-y-1 px-3 py-4">
      {ADMIN_NAV_ITEMS.map((item) => {
        const isActive = isActiveSection(item.href, pathname);

        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={true}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-all group relative",
              isActive
                ? "bg-primary/10 text-primary border border-primary/20 shadow-sm font-semibold before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:bg-primary before:rounded-r-full"
                : "text-muted-foreground hover:text-foreground hover:bg-secondary border border-transparent"
            )}
          >
            <div className="flex items-center gap-3">
              <item.icon
                className={cn(
                  "h-4 w-4 shrink-0 transition-colors",
                  isActive
                    ? "text-primary"
                    : "text-muted-foreground group-hover:text-foreground"
                )}
              />
              <span>{item.title}</span>
            </div>
          </Link>
        );
      })}
    </nav>
  );
}

export function HubBrandHeader() {
  return (
    <div className="h-16 flex items-center gap-3 px-5 border-b border-border bg-card transition-colors">
      <div className="h-9 w-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shadow-md shadow-primary/20">
        <Layers className="h-5 w-5" />
      </div>
      <div>
        <span className="font-bold tracking-tight text-foreground text-sm">Facturier Hub</span>
        <p className="text-[11px] text-muted-foreground">Super-administration</p>
      </div>
    </div>
  );
}
