"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { BrandLogo } from "@workspace/ui/components/brand-logo";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { AccessMenu } from "./access-menu";
import { AccountMenu, type HubUser } from "./account-menu";
import { AlertsMenu, type OpenAlerts } from "./alerts-menu";
import type { BreakGlassBannerGrant } from "./break-glass-banner";
import { CommandPalette, CommandPaletteTrigger } from "./command-palette";

export interface AdminHeaderProps {
  user?: HubUser;
  logoutAction?: () => Promise<void>;
  /** Null : les alertes n'ont pas pu être lues. */
  alerts?: OpenAlerts | null;
  grants?: BreakGlassBannerGrant[];
  /** Posée sur la photo : commandes en verre. */
  onPhoto?: boolean;
}

/** Barre du haut : recherche, protection de la session, alertes et compte. Sur un téléphone, la marque et l'essentiel. */
export function AdminHeader({ user, logoutAction, alerts = null, grants = [], onPhoto = false }: AdminHeaderProps = {}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const variant = onPhoto ? "glass" : "outline";
  const openSearch = () => setSearchOpen(true);

  return (
    <header className={cn("@container/barre relative z-30 shrink-0", onPhoto && "on-photo")}>
      <div className="flex items-center gap-2.5 px-(--page) py-3 md:py-4">
        <Link
          href="/admin"
          aria-label="Facturier Hub, centre de contrôle"
          className="-ml-1 rounded-lg px-1 py-1.5 focus-visible:outline-3 focus-visible:outline-ring md:hidden"
        >
          <BrandLogo
            suffix="Hub"
            markClassName="size-[31px]"
            seal={onPhoto ? undefined : "var(--background)"}
            className={cn("text-[20px]", !onPhoto && "[&>span:last-child]:bg-primary [&>span:last-child]:text-white")}
          />
        </Link>
        <CommandPaletteTrigger onClick={openSearch} onPhoto={onPhoto} className="max-md:hidden" />
        <span className="flex-1" />
        <Button variant={variant} size="icon" aria-label="Rechercher dans le Hub" onClick={openSearch} className="md:hidden">
          <Search className="size-[19px]" aria-hidden="true" />
        </Button>
        {user && (
          <>
            <AccessMenu user={user} grants={grants} triggerVariant={variant} />
            <AlertsMenu alerts={alerts} triggerVariant={variant} />
            <AccountMenu user={user} logoutAction={logoutAction} triggerVariant={variant} />
          </>
        )}
      </div>
      <CommandPalette isOpen={searchOpen} onOpen={openSearch} onClose={() => setSearchOpen(false)} />
    </header>
  );
}
