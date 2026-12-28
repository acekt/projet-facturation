"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Building2, Laptop, Loader2, Plus, Search, Send, ShieldCheck, type LucideIcon } from "lucide-react";
import {
  CommandDialog, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@workspace/ui/components/command";
import { searchTenantsAction, type TenantSearchHit } from "@/app/admin/tenants/actions";
import { HUB_SECTIONS } from "@/lib/navigation";
import { matchesSearch } from "@/lib/search";

interface PaletteItem {
  title: string;
  description: string;
  href: string;
  icon: LucideIcon;
}

const GROUPS: Array<{ heading: string; items: PaletteItem[] }> = [
  { heading: "Rubriques", items: HUB_SECTIONS.map(({ title, description, href, icon }) => ({ title, description, href, icon })) },
  {
    heading: "Actions",
    items: [
      { title: "Créer une entreprise", description: "Nouvelle entreprise cliente ou à l'essai", href: "/admin/tenants?new=1", icon: Plus },
      { title: "Diffuser une annonce", description: "Message affiché sur les postes", href: "/admin/announcements?new=1", icon: Send },
      { title: "Créer une formule", description: "Prix, périodicité et quotas", href: "/admin/licences?new=1", icon: Plus },
    ],
  },
  {
    heading: "À surveiller",
    items: [
      { title: "Alertes ouvertes", description: "Alertes de supervision à traiter", href: "/admin/announcements?tab=alerts", icon: AlertTriangle },
      { title: "Postes en erreur", description: "Dernière synchronisation échouée", href: "/admin/sync?status=error", icon: Laptop },
      { title: "Accès support (bris de glace)", description: "Accès ouverts et documents consultés", href: "/admin/security?filter=support", icon: ShieldCheck },
    ],
  },
];

export function CommandPaletteTrigger({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full max-w-md flex items-center justify-between gap-3 bg-secondary/60 hover:bg-secondary border border-border hover:border-primary/40 rounded-xl pl-3 pr-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-all group focus:outline-none focus-visible:ring-2 focus-visible:ring-ring shadow-sm cursor-pointer"
      aria-label="Rechercher dans le Hub (Ctrl+K)"
    >
      <span className="flex items-center gap-2.5 min-w-0">
        <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-hover:text-primary transition-colors" aria-hidden="true" />
        <span className="truncate">Rechercher une entreprise, une page…</span>
      </span>
      <kbd className="hidden sm:inline-flex shrink-0 px-1.5 py-0.5 rounded bg-muted border border-border text-[10px] font-mono">Ctrl K</kbd>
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
    <CommandItem key={key} value={key} onSelect={() => go(item.href)} className="gap-3 cursor-pointer">
      <item.icon className="text-primary" aria-hidden="true" />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-foreground truncate">{item.title}</span>
        <span className="block text-xs text-muted-foreground truncate">{item.description}</span>
      </span>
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
      <CommandInput value={query} onValueChange={setQuery} placeholder="Nom d'une entreprise, rubrique, action…" />
      <CommandList className="max-h-[60vh]">
        {tenants.length > 0 && (
          <CommandGroup heading="Entreprises">
            {tenants.map((t) => row(`tenant-${t.id}`, { title: t.name, description: t.country || "Pays non renseigné", href: `/admin/tenants/${t.id}`, icon: Building2 }))}
          </CommandGroup>
        )}
        {searching && (
          <p role="status" className="flex items-center gap-2 px-4 py-3 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Recherche des entreprises…
          </p>
        )}
        {searchFailed && (
          <p role="alert" className="px-4 py-3 text-xs text-destructive">La recherche des entreprises a échoué. Réessayez dans un instant.</p>
        )}
        {groups.map((g) => (
          <CommandGroup key={g.heading} heading={g.heading}>
            {g.items.map((item) => row(item.href, item))}
          </CommandGroup>
        ))}
        {nothing && !searchFailed && (
          <p role="status" className="px-4 py-8 text-center text-sm text-muted-foreground">Aucun résultat pour « {query.trim()} ».</p>
        )}
      </CommandList>
    </CommandDialog>
  );
}
