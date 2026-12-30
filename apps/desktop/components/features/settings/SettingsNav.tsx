"use client"

import type { LucideIcon } from "lucide-react"
import { IconBubble, type Tone } from "@workspace/ui/components/icon-tile"
import { TabsList, TabsTrigger } from "@workspace/ui/components/tabs"
import { cn } from "@/lib/utils"

export interface SettingsNavItem {
  id: string
  label: string
  /** Ce que la rubrique contient, ou son état : « FAC-152 sera la prochaine ». */
  hint: string
  icon: LucideIcon
  tone: Tone
  /** Point à droite, avec sa raison pour les lecteurs d'écran. */
  dot?: { tone: "corail" | "ambre"; label: string } | null
}

/** Rubriques des paramètres : une colonne, ou une ligne de boutons sans icône quand la fenêtre est étroite. */
export function SettingsNav({ items }: { items: SettingsNavItem[] }) {
  return (
    <TabsList
      aria-label="Rubriques des paramètres"
      className="h-auto w-full shrink-0 flex-wrap justify-start gap-2 rounded-none bg-transparent p-0 @min-[900px]/reglages:w-[262px] @min-[900px]/reglages:flex-col @min-[900px]/reglages:flex-nowrap @min-[900px]/reglages:gap-1.5 @min-[900px]/reglages:pt-1 @min-[1080px]/reglages:w-[276px]"
    >
      {items.map(({ id, label, hint, icon: Icon, tone, dot }) => (
        <TabsTrigger
          key={id}
          value={id}
          className={cn(
            "h-auto min-h-11 flex-none justify-start gap-2.5 rounded-xl px-3.5 py-1.5 text-left whitespace-normal text-foreground transition-[background-color,box-shadow]",
            "hover:bg-card data-[state=active]:bg-card data-[state=active]:shadow-[inset_0_0_0_1.5px_var(--primary),0_10px_20px_-14px_rgba(9,24,66,.35)]",
            "@min-[900px]/reglages:min-h-[68px] @min-[900px]/reglages:w-full @min-[900px]/reglages:gap-3.5 @min-[900px]/reglages:rounded-[17px] @min-[900px]/reglages:py-3 @min-[900px]/reglages:pr-4 @min-[900px]/reglages:pl-3"
          )}
        >
          <IconBubble tone={tone} className="hidden size-[42px] @min-[900px]/reglages:inline-flex [&_svg]:size-5">
            {/* Une classe de taille sur l'icône : sans elle, la règle des onglets l'emporterait sur celle de la pastille. */}
            <Icon className="size-4" />
          </IconBubble>
          <span className="min-w-0">
            <span className="block text-sm leading-tight font-semibold @min-[900px]/reglages:text-base">{label}</span>
            <span className="hidden truncate pt-0.5 text-sm leading-tight font-normal text-muted-foreground @min-[900px]/reglages:block">{hint}</span>
          </span>
          {dot && (
            <span className={cn("ml-auto size-2.5 shrink-0 rounded-full", dot.tone === "corail" ? "bg-corail" : "bg-ambre")}>
              <span className="sr-only">{dot.label}</span>
            </span>
          )}
        </TabsTrigger>
      ))}
    </TabsList>
  )
}
