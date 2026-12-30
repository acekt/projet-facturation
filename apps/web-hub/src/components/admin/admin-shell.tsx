"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { HeroLightProvider, PhotoBackdrop, glassFor, useHeroLight, usePhotoRefused, usePhotoRequested } from "@workspace/ui/components/photo-hero";
import { useNarrowWindow } from "@workspace/ui/lib/use-narrow-window";
import { isPhotoPage } from "@/lib/navigation";
import { useFreshData } from "@/lib/use-fresh-data";
import type { HubUser } from "./account-menu";
import type { OpenAlerts } from "./alerts-menu";
import { BreakGlassBanner, type BreakGlassBannerGrant } from "./break-glass-banner";
import { CollapsibleSidebar } from "./collapsible-sidebar";
import { AdminHeader } from "./header";
import { MobileNav } from "./mobile-nav";
import { NavigationProgressBar } from "./navigation-progress";

interface AdminShellProps {
  children: React.ReactNode;
  user: HubUser;
  logoutAction: () => Promise<void>;
  /** Alertes ouvertes ; null quand elles n'ont pas pu être lues. */
  alerts?: OpenAlerts | null;
  /** Accès support en cours. */
  grants?: BreakGlassBannerGrant[];
}

export function AdminShell(props: AdminShellProps) {
  return (
    <HeroLightProvider>
      <Shell {...props} />
    </HeroLightProvider>
  );
}

/** Colonne de droite. À part de la coque : la photo change de hauteur avec la fenêtre, le menu n'a pas à se redessiner. */
function ContentColumn({ onPhoto, children }: { onPhoto: boolean; children: React.ReactNode }) {
  const { photo, height } = useHeroLight();
  return (
    <div data-hero-frame="" className="@container/hero relative flex min-w-0 flex-1 flex-col overflow-hidden" style={onPhoto ? glassFor(photo) : undefined}>
      {onPhoto && <PhotoBackdrop photo={photo} height={height} />}
      {children}
    </div>
  );
}

function Shell({ children, user, logoutAction, alerts = null, grants = [] }: AdminShellProps) {
  const pathname = usePathname();
  // L'accueil et la fiche d'une entreprise sont sur la photo dès le premier rendu, sans attendre qu'elles la demandent ;
  // une fiche introuvable ou en erreur n'en a pas.
  const photoRequested = usePhotoRequested();
  const photoRefused = usePhotoRefused();
  const onPhoto = (isPhotoPage(pathname) || photoRequested) && !photoRefused;

  // Fenêtre étroite : le menu se replie de lui-même. Le choix fait à la main l'emporte, jusqu'au prochain changement de
  // taille de fenêtre.
  const isNarrow = useNarrowWindow(1100);
  const [choice, setChoice] = useState<{ narrow: boolean; collapsed: boolean } | null>(null);
  const collapsed = choice?.narrow === isNarrow ? choice.collapsed : isNarrow;
  const openAlerts = alerts?.total ?? 0;

  useFreshData();

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <a
        href="#contenu"
        className="sr-only z-[80] rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Aller au contenu
      </a>
      <NavigationProgressBar />
      <CollapsibleSidebar collapsed={collapsed} onToggle={() => setChoice({ narrow: isNarrow, collapsed: !collapsed })} openAlerts={openAlerts} />
      <ContentColumn onPhoto={onPhoto}>
        <AdminHeader user={user} logoutAction={logoutAction} alerts={alerts} grants={grants} onPhoto={onPhoto} />
        <BreakGlassBanner grants={grants} />
        <main id="contenu" tabIndex={-1} className="relative flex min-h-0 flex-1 flex-col overflow-hidden outline-none">
          {children}
        </main>
        <MobileNav openAlerts={openAlerts} />
      </ContentColumn>
    </div>
  );
}
