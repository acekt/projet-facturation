"use client"

import * as React from "react"
import type { LucideIcon } from "lucide-react"
import { TabsList, TabsTrigger } from "@workspace/ui/components/tabs"
import type { Tone } from "@workspace/ui/components/icon-tile"
import { cn } from "@workspace/ui/lib/utils"

const ACTIVE: Record<Tone, string> = {
  royal: "data-[state=active]:bg-royal-soft data-[state=active]:text-royal-ink",
  turquoise: "data-[state=active]:bg-turquoise-soft data-[state=active]:text-turquoise-ink",
  ambre: "data-[state=active]:bg-ambre-soft data-[state=active]:text-ambre-ink",
  corail: "data-[state=active]:bg-corail-soft data-[state=active]:text-corail-ink",
  violet: "data-[state=active]:bg-violet-soft data-[state=active]:text-violet-ink",
  neutre: "data-[state=active]:bg-neutre-soft data-[state=active]:text-neutre-ink",
}

export interface CountedTab {
  value: string
  label: string
  icon: LucideIcon
  tone: Tone
  count?: number
}

/**
 * Onglets d'une fiche, avec le nombre d'éléments de chacun. À poser dans `Tabs`. Dans une place étroite, les icônes laissent
 * la leur aux mots. Sur un téléphone, trois onglets tiennent sur une ligne et quatre forment deux rangées égales.
 */
export function CountedTabsList({ label, tabs, className }: { label: string; tabs: CountedTab[]; className?: string }) {
  const four = tabs.length >= 4
  return (
    <div className={cn("@container/onglets w-full", className)}>
      <TabsList
        aria-label={label}
        className={cn("h-auto w-full flex-wrap justify-start gap-1.5 rounded-none bg-transparent p-0", four ? "@max-[439px]/onglets:grid @max-[439px]/onglets:grid-cols-2" : "@max-[439px]/onglets:gap-1")}
      >
        {tabs.map(({ value, label: title, icon: Icon, tone, count }) => (
          <TabsTrigger
            key={value}
            value={value}
            className={cn(
              "group h-11 flex-none gap-2 rounded-xl px-3.5 text-[15px] hover:bg-surface-hover data-[state=active]:shadow-none [&_svg:not([class*='size-'])]:size-[18px]",
              four ? "@max-[439px]/onglets:px-3" : "@max-[439px]/onglets:gap-1.5 @max-[439px]/onglets:px-2.5 @max-[439px]/onglets:text-sm @max-[339px]/onglets:px-2",
              ACTIVE[tone]
            )}
          >
            <Icon aria-hidden="true" className={cn("size-[18px]", four ? "@max-[619px]/onglets:hidden" : "@max-[439px]/onglets:hidden")} />
            {title}
            {count !== undefined && (
              <span className="min-w-[22px] rounded-full bg-surface-sunken px-1.5 py-[3px] text-center text-xs leading-tight tabular-nums group-data-[state=active]:bg-card">
                {count}
              </span>
            )}
          </TabsTrigger>
        ))}
      </TabsList>
    </div>
  )
}
