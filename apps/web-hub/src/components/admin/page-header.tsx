import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** En-tête de page unique du Hub : titre de la rubrique, une phrase, actions à droite. */
export function HubPageHeader({ icon: Icon, title, description, badge, children }: {
  icon: LucideIcon;
  title: string;
  description: ReactNode;
  badge?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 p-6 rounded-2xl bg-card border border-border shadow-xs">
      <div className="space-y-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
            <Icon className="h-6 w-6 text-primary shrink-0" aria-hidden="true" />
            {title}
          </h1>
          {badge}
        </div>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2 shrink-0">{children}</div>}
    </div>
  );
}
