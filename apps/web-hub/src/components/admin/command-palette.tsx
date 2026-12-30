"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BadgePlus, Bell, Building2, FolderLock, Loader2, Megaphone, MonitorX, Plus, Search, type LucideIcon } from "lucide-react";
import {
  CommandDialog, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@workspace/ui/components/command";
import { IconBubble, type Tone } from "@workspace/ui/components/icon-tile";
import { cn } from "@workspace/ui/lib/utils";
import { searchTenantsAction, type TenantSearchHit } from "@/app/admin/tenants/actions";
import { HUB_SECTIONS } from "@/lib/navigation";
import { matchesSearch } from "@/lib/search";

interface PaletteItem {
  title: string;
  description: string;
  href: string;
  icon: LucideIcon;
  tone?: Tone;
}

const GROUPS: Array<{ heading: string; items: PaletteItem[] }> = [
  { heading: "Rubriques", items: HUB_SECTIONS.map(({ title, description, href, icon }) => ({ title, description, href, icon })) },
  {
    heading: "Actions",
    items: [
      { title: "Ajouter une entreprise", description: "Nouvelle entreprise cliente ou à l'essai", href: "/admin/tenants?new=1", icon: Plus, tone: "turquoise" },
      { title: "Diffuser une annonce", description: "Message affiché sur les postes", href: "/admin/announcements?new=1", icon: Megaphone, tone: "violet" },
      { title: "Créer une formule", description: "Prix, périodicité et quotas", href: "/admin/licences?new=1", icon: BadgePlus, tone: "turquoise" },
    ],
  },
  {
    heading: "À surveiller",
    items: [
      { title: "Alertes ouvertes", description: "Alertes de supervision à traiter", href: "/admin/announcements?tab=alerts", icon: Bell, tone: "corail" },
      { title: "Postes en erreur", description: "Dernière synchronisation échouée", href: "/admin/sync?status=error", icon: MonitorX, tone: "corail" },
      { title: "Accès support (bris de glace)", description: "Accès ouverts et documents consultés", href: "/admin/security?filter=support", icon: FolderLock, tone: "ambre" },
    ],
  },
];

export function CommandPaletteTrigger({ onClick, onPhoto = false, className }: { onClick: () => void; onPhoto?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Rechercher une entreprise ou une page (Ctrl+K)"
      className={cn(
        "flex h-(--commande) min-w-0 max-w-107.5 flex-[99_1_0%] cursor-pointer items-center gap-2.5 rounded-lg pr-2 pl-3.5 text-left text-sm transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring",
        onPhoto ? "glass glass-hover" : "border border-border bg-card text-muted-foreground shadow-xs hover:border-input hover:bg-surface-hover",
        className,
      )}
    >
      <Search className="size-4.5 shrink-0" aria-hidden="true" />
      <span className={cn("min-w-0 flex-1 truncate", onPhoto && "text-[#e4ecff]")}>Une entreprise, une page</span>
      <kbd
        className={cn(
          "shrink-0 rounded-sm px-2 py-1 font-sans text-xs font-semibold @max-[560px]/barre:hidden",
          onPhoto ? "bg-white/18 text-white" : "bg-surface-sunken text-muted-foreground",
        )}
      >
        Ctrl K
      </kbd>
    </button>
  );
}

interface CommandPaletteProps {
  isOpen?: boolean;
  onClose?: () => void;
  /** Ouverture demandée par la palette elle-même (raccourci Ctrl+K) quand l'état est contrôlé par le parent. */
  onOpen?: () => void;
}

/**
 * Recherche du Hub. ADR-0106 : la fenêtre maison (sans gestion du focus) est remplacée par le composant partagé, comme
 * sur le poste ; elle trouve réellement les entreprises, promises par son libellé mais absentes des résultats.
 */
export function CommandPalette({ isOpen: controlledOpen, onClose, onOpen }: CommandPaletteProps = {}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen ?? internalOpen;
  const setIsOpen = (open: boolean) => {
    setInternalOpen(open);
    if (open) onOpen?.();
    else onClose?.();
  };

  const [query, setQuery] = useState("");
  const [tenants, setTenants] = useState<TenantSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const lastSearch = useRef(0);

  const toggle = useRef(() => {});
  useEffect(() => {
    toggle.current = () => setIsOpen(!isOpen);
  });
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        toggle.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (isOpen) setQuery("");
  }, [isOpen]);

  // Entreprises : cherchées dans la base après une courte pause ; seule la dernière réponse compte.
  useEffect(() => {
    const id = ++lastSearch.current;
    const q = query.trim();
    setSearchFailed(false);
    if (!isOpen || q.length < 2) {
      setTenants([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      const res = await searchTenantsAction(q).catch(() => null);
      if (id !== lastSearch.current) return;
      setTenants(res?.data ?? []);
      setSearchFailed(!res?.success);
      setSearching(false);
    }, 250);
    return () => clearTimeout(timer);
  }, [query, isOpen]);

  const groups = useMemo(
    () => GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => matchesSearch([i.title, i.description], query)) })).filter((g) => g.items.length > 0),
    [query],
  );

  const go = (href: string) => {
    setIsOpen(false);
    startTransition(() => router.push(href));
  };

  const row = (key: string, item: PaletteItem) => (
    <CommandItem key={key} value={key} onSelect={() => go(item.href)} className="cursor-pointer gap-3">
      <IconBubble icon={item.icon} tone={item.tone ?? "royal"} className="size-8 [&_svg]:size-4" />
      <span className="truncate font-semibold text-foreground">{item.title}</span>
      <span className="ml-auto max-w-[55%] shrink-0 truncate pl-3 text-xs text-muted-foreground max-sm:hidden">{item.description}</span>
    </CommandItem>
  );

  const nothing = groups.length === 0 && tenants.length === 0 && !searching;

  return (
    <CommandDialog
      open={isOpen}
      onOpenChange={setIsOpen}
      title="Recherche dans le Hub"
      description="Cherchez une entreprise, une rubrique ou une action."
      shouldFilter={false}
      className="sm:max-w-xl"
    >
      <CommandInput value={query} onValueChange={setQuery} placeholder="Nom d'une entreprise, rubrique ou action" />
      <CommandList className="max-h-[60vh]">
        {tenants.length > 0 && (
          <CommandGroup heading="Entreprises">
            {tenants.map((t) => row(`tenant-${t.id}`, { title: t.name, description: t.country || "Pays non renseigné", href: `/admin/tenants/${t.id}`, icon: Building2 }))}
          </CommandGroup>
        )}
        {searching && (
          <p role="status" className="flex items-center gap-2.5 px-4 py-3 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Recherche des entreprises…
          </p>
        )}
        {searchFailed && (
          <p role="alert" className="px-4 py-3 text-sm text-destructive">La recherche des entreprises a échoué. Réessayez dans un instant.</p>
        )}
        {groups.map((g) => (
          <CommandGroup key={g.heading} heading={g.heading}>
            {g.items.map((item) => row(item.href, item))}
          </CommandGroup>
        ))}
        {nothing && !searchFailed && (
          <p role="status" className="px-4 py-8 text-center text-sm text-muted-foreground">Aucun résultat pour «&nbsp;{query.trim()}&nbsp;».</p>
        )}
      </CommandList>
    </CommandDialog>
  );
}
