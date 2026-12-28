"use client"

import * as React from "react"
import { Filter, RotateCcw, type LucideIcon } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { EmptyState } from "@workspace/ui/components/empty-state"
import { Pagination } from "@workspace/ui/components/pagination-custom"
import { SearchBar, type SearchBarProps } from "@workspace/ui/components/search-bar"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { cn } from "@/lib/utils"

/**
 * Cadre commun à toutes les listes de l'application (ADR-0106) : barre de filtres en haut, contenu défilant,
 * pied de page avec le nombre d'éléments et la pagination.
 */
export function ListPanel({
  toolbar,
  children,
  pagination,
  className,
}: {
  toolbar?: React.ReactNode
  children: React.ReactNode
  pagination?: React.ComponentProps<typeof Pagination>
  className?: string
}) {
  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden pb-1">
      <div className={cn("bg-card rounded-2xl border border-border shadow-xs flex flex-col flex-1 min-h-0 overflow-hidden", className)}>
        {toolbar && <div className="p-3.5 sm:p-4 border-b border-border/60 shrink-0">{toolbar}</div>}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">{children}</div>
        {pagination && (
          <div className="px-4 py-2.5 border-t border-border/60 bg-muted/20 shrink-0">
            <Pagination {...pagination} />
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Barre de recherche et de filtres commune. Les filtres passent sous la recherche quand la largeur manque, et le
 * bouton de remise à zéro n'apparaît que si un filtre est actif.
 */
export function ListToolbar({
  searchPlaceholder,
  searchValue,
  onSearchChange,
  viewFormatKey,
  isFiltered,
  onReset,
  children,
}: {
  searchPlaceholder: string
  searchValue: string
  onSearchChange: (value: string) => void
  viewFormatKey?: SearchBarProps["viewFormatKey"]
  isFiltered: boolean
  onReset: () => void
  children?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-2.5 w-full">
      <div className="flex-1 basis-[300px] min-w-0">
        <SearchBar placeholder={searchPlaceholder} value={searchValue} onChange={onSearchChange} viewFormatKey={viewFormatKey} />
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        {children}
        {isFiltered && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            title="Réinitialiser les filtres"
            onClick={onReset}
            className="h-10 w-10 rounded-xl text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span className="sr-only">Réinitialiser les filtres</span>
          </Button>
        )}
      </div>
    </div>
  )
}

export interface FilterOption {
  value: string
  label: string
  /** Nombre d'éléments correspondants, affiché entre parenthèses. */
  count?: number
}

/**
 * Contenu d'une liste de filtre : icône puis valeur, avec des points de suspension si la place manque. Le texte
 * était coupé net (« Toutes les année »).
 */
export const FILTER_VALUE_CLASS =
  "flex items-center gap-2 min-w-0 [&>[data-slot=select-value]]:block [&>[data-slot=select-value]]:min-w-0 [&>[data-slot=select-value]]:truncate"

/** Liste déroulante de filtre : même taille, même icône, même libellé accessible sur toutes les pages. */
export function FilterSelect({
  label,
  value,
  onValueChange,
  options,
  icon: Icon = Filter,
  className,
}: {
  /** Libellé lu par les lecteurs d'écran (« Filtrer par statut »). */
  label: string
  value: string
  onValueChange: (value: string) => void
  options: ReadonlyArray<FilterOption>
  icon?: LucideIcon
  className?: string
}) {
  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger
        aria-label={label}
        className={cn("w-[170px] h-10 rounded-xl bg-card border-border text-xs font-medium shrink-0", className)}
      >
        <div className={FILTER_VALUE_CLASS}>
          <Icon className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <SelectValue placeholder={label} />
        </div>
      </SelectTrigger>
      <SelectContent className="bg-card border-border">
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value} className="text-xs">
            {typeof opt.count === "number" ? `${opt.label} (${opt.count})` : opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/**
 * Liste vide. Deux cas à ne pas confondre : aucun résultat pour les filtres en cours (on propose de les
 * réinitialiser), ou aucun élément enregistré (on propose d'en créer un).
 */
export function ListEmptyState({
  icon,
  title,
  isFiltered,
  description,
  onReset,
  createLabel,
  onCreate,
}: {
  icon: LucideIcon
  title: string
  isFiltered: boolean
  /** Texte affiché quand rien n'est encore enregistré. */
  description: string
  onReset?: () => void
  createLabel?: string
  /** Absent si la personne n'a pas le droit de créer. */
  onCreate?: () => void
}) {
  return isFiltered ? (
    <EmptyState
      icon={icon}
      title={title}
      description="Aucun résultat pour la recherche ou les filtres en cours."
      actionLabel={onReset ? "Réinitialiser les filtres" : undefined}
      onAction={onReset}
    />
  ) : (
    <EmptyState icon={icon} title={title} description={description} actionLabel={onCreate ? createLabel : undefined} onAction={onCreate} />
  )
}
