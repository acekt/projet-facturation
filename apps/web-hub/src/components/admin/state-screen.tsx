import type { ReactNode } from "react";
import { Illustration, PHOTOS, type IllustrationName } from "@workspace/ui/components/illustration";
import { NoPhoto } from "@workspace/ui/components/photo-hero";
import { cn } from "@workspace/ui/lib/utils";

/**
 * Écran d'état unique du Hub (ADR-0106, dessin de l'ADR-0109) : page introuvable, erreur, accès refusé, session requise.
 * Même carte et mêmes boutons partout ; `full` occupe tout l'écran, sur la photo, pour les pages affichées hors de
 * l'administration.
 */
export function StateScreen({ illustration, title, children, detail, actions, full = false, role }: {
  illustration: IllustrationName;
  title: string;
  children: ReactNode;
  detail?: ReactNode;
  actions: ReactNode;
  full?: boolean;
  role?: "alert";
}) {
  const card = (
    <div role={role} className={cn("m-auto w-full max-w-[480px] rounded-[26px] bg-card px-7 pt-7 pb-8 text-center text-card-foreground", full ? "shadow-[0_40px_80px_-30px_rgba(3,10,40,.75)]" : "shadow-sm")}>
      <Illustration name={illustration} className="mx-auto h-[128px] w-[150px]" />
      <h1 className="pt-4 text-2xl font-bold tracking-[-0.025em] text-balance">{title}</h1>
      <div className="pt-2 text-sm text-pretty text-muted-foreground">{children}</div>
      {detail}
      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-6">{actions}</div>
    </div>
  );
  if (!full) {
    return (
      <div className="relative flex min-h-0 flex-1 overflow-y-auto bg-background px-(--page) py-6">
        <NoPhoto />
        {card}
      </div>
    );
  }
  return (
    <main className="relative isolate flex min-h-dvh overflow-clip bg-[#0b2170] px-4 py-8">
      <img src={PHOTOS.nuit.src} alt="" aria-hidden="true" draggable={false} className="absolute inset-0 -z-10 size-full object-cover object-[30%_40%]" />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[rgba(6,20,74,.56)]" />
      {card}
    </main>
  );
}
