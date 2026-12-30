"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, ShieldCheck } from "lucide-react";
import { BrandLogo, BrandMark } from "@workspace/ui/components/brand-logo";
import { PHOTOS } from "@workspace/ui/components/illustration";
import { Tooltip, TooltipContent, TooltipTrigger } from "@workspace/ui/components/tooltip";
import { cn } from "@workspace/ui/lib/utils";
import { HUB_GROUPS, HUB_SECTIONS, isActiveSection, type HubSection } from "@/lib/navigation";
import { plural } from "@/lib/format";

/**
 * Rubrique affichée comme active : celle qu'on vient de choisir, sans attendre que la page soit prête. L'attente est
 * oubliée dès que l'adresse change.
 */
export function useActivePath(): [string, (href: string) => void] {
  const pathname = usePathname();
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => setChosen(null), [pathname]);
  return [chosen ?? pathname, setChosen];
}

interface CollapsibleSidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  /** Alertes ouvertes, affichées à droite de la rubrique « Alertes ». */
  openAlerts?: number;
}

/** Menu du Hub, bleu nuit dans les deux thèmes comme celui du poste. Replié, il ne garde que les icônes. */
export function CollapsibleSidebar({ collapsed, onToggle, openAlerts = 0 }: CollapsibleSidebarProps) {
  const [activePath, choose] = useActivePath();
  const toggleLabel = collapsed ? "Agrandir le menu" : "Réduire le menu";
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  const renderItem = ({ href, menu, title, icon: Icon }: HubSection) => {
    const isActive = isActiveSection(href, activePath);
    const count = href === "/admin/announcements" ? openAlerts : 0;
    const meaning = count > 0 ? plural(count, "alerte ouverte", "alertes ouvertes") : undefined;
    const link = (
      <Link
        href={href}
        prefetch={true}
        onClick={(e) => {
          // Un lien ouvert dans un autre onglet ne change pas la rubrique affichée ici.
          if (!e.metaKey && !e.ctrlKey && !e.shiftKey) choose(href);
        }}
        aria-current={isActive ? "page" : undefined}
        aria-label={collapsed ? [title, meaning].filter(Boolean).join(", ") : undefined}
        title={collapsed ? undefined : meaning}
        className={cn("menu-item [@media(max-height:719px)]:min-h-9", collapsed && "justify-center px-0")}
      >
        <Icon className="size-[19px] shrink-0" aria-hidden="true" />
        {!collapsed && <span className="min-w-0 flex-1 truncate">{menu}</span>}
        {count > 0 && (
          <span
            className={cn(
              "rounded-full text-center leading-none font-bold text-white tabular-nums",
              collapsed ? "absolute top-0 right-0 min-w-5 bg-[#2e66ff] px-1 py-[3px] text-[11px]" : "min-w-[22px] px-1.5 py-[5px] text-[12.5px]",
              !collapsed && (isActive ? "bg-white/25" : "bg-[rgba(191,205,242,.16)]"),
            )}
          >
            {count > 99 ? "99+" : count}
          </span>
        )}
      </Link>
    );
    if (!collapsed) return <li key={href}>{link}</li>;
    return (
      <li key={href}>
        <Tooltip>
          <TooltipTrigger asChild>{link}</TooltipTrigger>
          <TooltipContent side="right">{meaning ? `${title}\u00a0: ${meaning}` : title}</TooltipContent>
        </Tooltip>
      </li>
    );
  };

  return (
    <aside
      className={cn(
        "on-photo relative z-40 hidden h-full shrink-0 flex-col overflow-hidden bg-(image:--menu-fond) pt-5 pb-3.5 transition-[width] duration-200 ease-out md:flex",
        collapsed ? "w-[76px] px-3" : "w-[248px] px-3.5",
      )}
    >
      {/* La photo n'occupe que la place laissée sous le menu : dans une fenêtre basse, elle s'efface devant les rubriques. */}
      <img
        src={PHOTOS.nuit.src}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="pointer-events-none absolute bottom-0 left-0 h-[clamp(110px,calc(100vh-520px),330px)] w-[248px] max-w-none object-cover opacity-[.62] select-none [mask-image:linear-gradient(180deg,transparent,#000_60%)]"
        style={{ objectPosition: "26% 78%" }}
      />

      <div className={cn("relative flex items-center pb-4", collapsed ? "flex-col gap-3" : "justify-between pl-2")}>
        {collapsed ? <BrandMark className="size-[34px]" /> : <BrandLogo suffix="Hub" markClassName="size-[33px]" className="gap-2 text-[21px]" />}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onToggle}
              aria-label={toggleLabel}
              aria-expanded={!collapsed}
              className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-sidebar-foreground transition-colors hover:bg-white/8 hover:text-white focus-visible:outline-3 focus-visible:outline-ring"
            >
              <ToggleIcon className="size-[18px]" aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">{toggleLabel}</TooltipContent>
        </Tooltip>
      </div>

      <nav
        aria-label="Rubriques du Hub"
        className="relative -mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pt-1 pb-3 [mask-image:linear-gradient(180deg,transparent,#000_6px,#000_calc(100%-12px),transparent)] [scrollbar-width:none]"
      >
        {HUB_GROUPS.map((group) => (
          <ul key={group} className="space-y-0.5 [&+ul]:mt-2 [&+ul]:border-t [&+ul]:border-sidebar-border [&+ul]:pt-2">
            {HUB_SECTIONS.filter((section) => section.group === group).map(renderItem)}
          </ul>
        ))}
      </nav>

      <div
        className={cn(
          "relative flex items-center rounded-xl bg-[rgba(8,20,58,.62)] p-2.5 shadow-[inset_0_0_0_1px_rgba(191,205,242,.16)]",
          collapsed ? "justify-center" : "gap-2.5",
        )}
      >
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-white text-[#103fc6]">
          <ShieldCheck className="size-[19px]" />
        </span>
        {!collapsed && (
          <p className="min-w-0 text-[12.5px] leading-tight text-[#b7c6ee]">
            <span className="block truncate text-sm font-semibold text-white">Console Facturier</span>
            Super-administration
          </p>
        )}
      </div>
    </aside>
  );
}
