"use client"

import * as React from "react"
import { SlidersHorizontal, X } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { PopoverHeading } from "@workspace/ui/components/popover-parts"
import type { FilterOption } from "@/components/features/common/ListPanel"
import { useActivityYears } from "@/lib/hooks/useActivityYears"
import { cn } from "@/lib/utils"

export interface ListFilterGroup {
  /** « Année », « Autres états ». */
  label: string
  value: string
  /** Valeur qui ne filtre rien. */
  neutral: string
  options: ReadonlyArray<FilterOption>
  onValueChange: (value: string) => void
  /** Texte de l'étiquette affichée sous la recherche quand ce filtre est actif (par défaut : le libellé du choix). */
  tag?: (option: FilterOption) => string
}

/** Groupe « Année » : les années viennent des documents de l'entreprise, aucune n'est écrite en dur. */
export function useYearGroup(value: string, onValueChange: (value: string) => void): ListFilterGroup {
  const years = useActivityYears()
  // Une année choisie qui n'a plus aucun document reste proposée, sinon le filtre deviendrait invisible.
  const all = value === "all" || years.includes(value) ? years : [value, ...years]
  return {
    label: "Année",
    value,
    neutral: "all",
    options: [{ value: "all", label: "Toutes" }, ...all.map((year) => ({ value: year, label: year }))],
    onValueChange,
    tag: (option) => `Année ${option.label}`,
  }
}

const activeOption = (group: ListFilterGroup) => (group.value === group.neutral ? undefined : group.options.find((option) => option.value === group.value))

/** « Filtrer » : les réglages moins fréquents que les cartes, dans une bulle. Chaque choix s'applique tout de suite. */
export function ListFilter({ groups, compact = false }: { groups: ListFilterGroup[]; /** Icône seule, quand la barre porte déjà d'autres réglages. */ compact?: boolean }) {
  const active = groups.filter(activeOption)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" className="px-3 has-[>svg]:px-3" title={compact ? "Filtrer" : undefined}>
          <SlidersHorizontal />
          <span className={compact ? "sr-only" : "@max-[519px]/outils:sr-only"}>Filtrer</span>
          {active.length > 0 && (
            <span className="inline-flex size-5 items-center justify-center rounded-full bg-primary text-[11.5px] font-bold text-primary-foreground">
              {active.length}
              <span className="sr-only">{active.length > 1 ? " filtres actifs" : " filtre actif"}</span>
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[324px]">
        <PopoverHeading title="Filtrer la liste" />
        {groups.map((group) => (
          <div key={group.label} role="group" aria-label={group.label} className="pt-2.5">
            <p aria-hidden="true" className="pb-1.5 text-sm font-semibold text-muted-foreground">{group.label}</p>
            <div className="flex flex-wrap gap-1.5">
              {group.options.map((option) => {
                const chosen = option.value === group.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={chosen}
                    onClick={() => group.onValueChange(chosen ? group.neutral : option.value)}
                    className={cn(
                      "inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-3 focus-visible:outline-ring",
                      chosen ? "border-transparent bg-primary text-primary-foreground" : "border-border text-foreground hover:border-input hover:bg-surface-hover"
                    )}
                  >
                    {option.label}
                    {typeof option.count === "number" && (
                      <span className={cn("tabular-nums", chosen ? "text-primary-foreground" : "text-muted-foreground")}>{option.count}</span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
        {active.length > 0 && (
          <Button type="button" variant="outline" className="mt-4 w-full" onClick={() => active.forEach((group) => group.onValueChange(group.neutral))}>
            Effacer {active.length > 1 ? "ces filtres" : "ce filtre"}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** Filtres actifs, rappelés sous la recherche : on voit pourquoi la liste est courte et on les retire d'un clic. */
export function ActiveFilterTags({ groups }: { groups: ListFilterGroup[] }) {
  const tags = groups.flatMap((group) => {
    const option = activeOption(group)
    return option ? [{ group, text: group.tag?.(option) ?? option.label }] : []
  })
  if (tags.length === 0) return null
  return (
    <div className="flex flex-wrap gap-2 pt-2.5">
      {tags.map(({ group, text }) => (
        <button
          key={group.label}
          type="button"
          onClick={() => group.onValueChange(group.neutral)}
          className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full bg-primary-light py-1 pr-2.5 pl-3.5 text-sm font-semibold text-primary hover:shadow-[inset_0_0_0_1px_var(--primary)] focus-visible:outline-3 focus-visible:outline-ring"
        >
          {text}
          <X aria-hidden="true" className="size-3.5" />
          <span className="sr-only">, retirer ce filtre</span>
        </button>
      ))}
    </div>
  )
}
