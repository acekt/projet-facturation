import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@workspace/ui/lib/utils";

const TONES = {
  primary: "bg-primary/10 border-primary/20 text-primary",
  warning: "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400",
  danger: "bg-destructive/10 border-destructive/20 text-destructive",
};

/**
 * Écran d'état unique du Hub (ADR-0106) : page introuvable, erreur, accès refusé, session requise. Même carte et mêmes
 * boutons partout ; `full` occupe tout l'écran, pour les pages affichées hors de l'administration.
 */
export function StateScreen({ icon: Icon, tone = "primary", title, children, detail, actions, full = false, role }: {
  icon: LucideIcon;
  tone?: keyof typeof TONES;
  title: string;
  children: ReactNode;
  detail?: ReactNode;
  actions: ReactNode;
  full?: boolean;
  role?: "alert";
}) {
  return (
    <div className={cn("w-full flex items-center justify-center p-4", full ? "min-h-screen bg-background text-foreground" : "min-h-[60vh]")}>
      <div role={role} className="w-full max-w-md p-6 sm:p-8 rounded-2xl bg-card border border-border shadow-sm text-center space-y-5">
        <div className={cn("h-14 w-14 rounded-2xl border flex items-center justify-center mx-auto", TONES[tone])}>
          <Icon className="h-7 w-7" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-bold text-foreground tracking-tight">{title}</h1>
          <div className="text-sm text-muted-foreground leading-relaxed">{children}</div>
        </div>
        {detail}
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center gap-2 pt-1">{actions}</div>
      </div>
    </div>
  );
}
