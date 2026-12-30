"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu } from "lucide-react";
import { ChoiceContent, choiceClassName } from "@workspace/ui/components/popover-parts";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@workspace/ui/components/sheet";
import { cn } from "@workspace/ui/lib/utils";
import { plural } from "@/lib/format";
import { HUB_SECTIONS, isActiveSection, sectionOf } from "@/lib/navigation";
import { AlertCount } from "./alerts-menu";
import { useActivePath } from "./collapsible-sidebar";

/** Les quatre rubriques du quotidien ; les autres sont derrière « Plus ». */
const TABS = [
  { ...sectionOf("/admin"), menu: "Accueil" },
  sectionOf("/admin/tenants"),
  sectionOf("/admin/announcements"),
  sectionOf("/admin/finance"),
];
const OTHERS = HUB_SECTIONS.filter((section) => !TABS.some((tab) => tab.href === section.href));

const TAB_CLASS =
  "relative flex min-h-[60px] min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-1 px-1 text-[12px] leading-none font-semibold text-muted-foreground transition-colors aria-[current=page]:text-primary focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring";

/** Barre du bas sur téléphone. */
export function MobileNav({ openAlerts = 0 }: { openAlerts?: number }) {
  const [isOpen, setIsOpen] = useState(false);
  const [activePath, choose] = useActivePath();
  const elsewhere = OTHERS.some((section) => isActiveSection(section.href, activePath));

  return (
    <>
      <nav aria-label="Rubriques du Hub" className="relative z-30 flex shrink-0 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
        {TABS.map(({ href, menu, icon: Icon }) => {
          const count = href === "/admin/announcements" ? openAlerts : 0;
          return (
            <Link
              key={href}
              href={href}
              prefetch={true}
              onClick={() => choose(href)}
              aria-current={isActiveSection(href, activePath) ? "page" : undefined}
              aria-label={count > 0 ? `${menu}, ${plural(count, "alerte ouverte", "alertes ouvertes")}` : undefined}
              className={TAB_CLASS}
            >
              <span className="relative">
                <Icon className="size-[22px]" aria-hidden="true" />
                {count > 0 && <AlertCount count={count} className="-top-2 left-3 ring-card" />}
              </span>
              <span className="max-w-full truncate">{menu}</span>
            </Link>
          );
        })}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-current={elsewhere ? "page" : undefined}
          onClick={() => setIsOpen(true)}
          className={TAB_CLASS}
        >
          <Menu className="size-[22px]" aria-hidden="true" />
          Plus
        </button>
      </nav>

      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent side="bottom" className="max-h-[85dvh] gap-1 overflow-y-auto rounded-t-3xl px-3 pt-5 pb-[calc(1rem+env(safe-area-inset-bottom))] md:hidden">
          <SheetTitle className="px-2.5 text-lg font-bold">Autres rubriques</SheetTitle>
          <SheetDescription className="sr-only">Rubriques du Hub absentes de la barre du bas</SheetDescription>
          <nav aria-label="Autres rubriques" className="pt-1">
            {OTHERS.map(({ href, menu, description, icon }) => (
              <Link
                key={href}
                href={href}
                onClick={() => {
                  choose(href);
                  setIsOpen(false);
                }}
                aria-current={isActiveSection(href, activePath) ? "page" : undefined}
                className={cn(choiceClassName, "min-h-[56px] aria-[current=page]:bg-primary-light")}
              >
                <ChoiceContent icon={icon} tone="royal" title={menu} hint={description} />
              </Link>
            ))}
          </nav>
        </SheetContent>
      </Sheet>
    </>
  );
}
