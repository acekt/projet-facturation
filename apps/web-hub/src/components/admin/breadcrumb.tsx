"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";
import { HUB_SECTIONS } from "@/lib/navigation";

const SECTION_LABELS: Record<string, string> = {
  ...Object.fromEntries(HUB_SECTIONS.map((s) => [s.href.split("/").pop() as string, s.title])),
  alerts: "Annonces et alertes",
  support: "Consultation support",
};

interface BreadcrumbLabels {
  labels: Record<string, string>;
  setLabel: (segment: string, label: string | null) => void;
}
const BreadcrumbContext = createContext<BreadcrumbLabels>({ labels: {}, setLabel: () => {} });

/** Noms connus de la page seulement (nom d'une entreprise) : le fil d'Ariane affichait un identifiant coupé. */
export function BreadcrumbProvider({ children }: { children: ReactNode }) {
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [setLabel] = useState(() => (segment: string, label: string | null) =>
    setLabels((prev) => {
      if ((prev[segment] ?? null) === label) return prev;
      const next = { ...prev };
      if (label === null) delete next[segment];
      else next[segment] = label;
      return next;
    }));
  return <BreadcrumbContext.Provider value={{ labels, setLabel }}>{children}</BreadcrumbContext.Provider>;
}

/** À placer dans une page : donne son nom au segment d'adresse `segment`. */
export function BreadcrumbLabel({ segment, label }: { segment: string; label: string }) {
  const { setLabel } = useContext(BreadcrumbContext);
  useEffect(() => {
    setLabel(segment, label);
    return () => setLabel(segment, null);
  }, [segment, label, setLabel]);
  return null;
}

export function AdminBreadcrumb() {
  const pathname = usePathname();
  const { labels } = useContext(BreadcrumbContext);
  const segments = pathname.split("/").filter(Boolean);

  if (segments.length <= 1) {
    return (
      <div className="hidden lg:flex items-center gap-1.5 text-xs font-medium">
        <Home className="h-3 w-3 text-primary" aria-hidden="true" />
        <span className="text-foreground">{HUB_SECTIONS[0].title}</span>
      </div>
    );
  }

  let currentPath = "";
  const crumbs = segments.map((seg, index) => {
    currentPath += `/${seg}`;
    return { href: currentPath, label: labels[seg] || SECTION_LABELS[seg] || "Fiche", isLast: index === segments.length - 1 };
  });

  return (
    <nav aria-label="Fil d'Ariane" className="hidden lg:flex items-center gap-1.5 text-xs font-medium min-w-0">
      <Link href="/admin" className="flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors">
        <Home className="h-3 w-3 text-primary" aria-hidden="true" />
        <span>Hub</span>
      </Link>

      {crumbs.slice(1).map((crumb) => (
        <div key={crumb.href} className="flex items-center gap-1.5 min-w-0">
          <ChevronRight className="h-3 w-3 text-muted-foreground/60 shrink-0" aria-hidden="true" />
          {crumb.isLast ? (
            <span aria-current="page" title={crumb.label} className="text-primary font-semibold truncate max-w-[220px]">
              {crumb.label}
            </span>
          ) : (
            <Link href={crumb.href} title={crumb.label} className="text-muted-foreground hover:text-foreground transition-colors truncate max-w-[180px]">
              {crumb.label}
            </Link>
          )}
        </div>
      ))}
    </nav>
  );
}
