"use client"

import * as React from "react"
import { AlertCircle, Filter, RotateCcw, type LucideIcon } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { EmptyState } from "@workspace/ui/components/empty-state"
import type { IllustrationName } from "@workspace/ui/components/illustration"
import { Pagination } from "@workspace/ui/components/pagination-custom"
import { SearchBar } from "@workspace/ui/components/search-bar"
import { ViewFormatSelector } from "@workspace/ui/components/view-format-selector"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { useStore } from "@/lib/store"
import { cn } from "@/lib/utils"

/**
 * Cadre commun à toutes les listes de l'application (ADR-0106) : barre de filtres en haut, contenu défilant,
 * pied de page avec le nombre d'éléments et la pagination. À droite, un aperçu facultatif (ADR-0109).
 */
export function ListPanel({
  toolbar,
  children,
  pagination,
  aside,
  bodyRef,
  className,
}: {
  toolbar?: React.ReactNode
  children: React.ReactNode
  pagination?: React.ComponentProps<typeof Pagination>
  /** Aperçu de l'élément choisi. Il se cache de lui-même quand la place manque (`@container/liste`). */
  aside?: React.ReactNode
  /** Zone de contenu, à mesurer pour savoir combien de lignes y tiennent (`useFittingRows`). */
  bodyRef?: React.Ref<HTMLDivElement>
  className?: string
}) {
  return (
    <div className="@container/liste flex min-h-0 flex-1 gap-5 pb-1">
      <div className={cn("panel @container/tableau flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden", className)}>
        {toolbar && <div className="@container/outils shrink-0 px-5 pt-4 pb-3">{toolbar}</div>}
        <div ref={bodyRef} className="flex-1 min-h-0 flex flex-col overflow-hidden">{children}</div>
        {pagination && (
          <div className="shrink-0 border-t border-border px-5 py-3">
            <Pagination {...pagination} />
          </div>
        )}
      </div>
      {aside}
    </div>
  )
}

type ViewFormatKey = "clients" | "invoices" | "quotes" | "services" | "creditNotes"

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
  tags,
  children,
}: {
  searchPlaceholder: string
  searchValue: string
  onSearchChange: (value: string) => void
  /** Liste dont l'affichage (tableau, lignes, cartes) se choisit et se retient. */
  viewFormatKey?: ViewFormatKey
  isFiltered: boolean
  onReset: () => void
  /** Rappel des filtres actifs, sous la recherche. */
  tags?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <div className="w-full">
      <div className="flex w-full flex-wrap items-center gap-x-1 gap-y-2">
        <div className="mr-1.5 min-w-0 flex-1 basis-[180px]">
          <SearchBar placeholder={searchPlaceholder} value={searchValue} onChange={onSearchChange} />
        </div>
        <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
          {children}
          {isFiltered && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title="Réinitialiser les filtres"
              onClick={onReset}
              className="text-muted-foreground"
            >
              <RotateCcw />
              <span className="sr-only">Réinitialiser les filtres</span>
            </Button>
          )}
          {viewFormatKey && <ListViewFormat formatKey={viewFormatKey} />}
        </div>
      </div>
      {tags}
    </div>
  )
}

/** Tableau, lignes ou cartes : le choix est gardé pour chaque liste. */
function ListViewFormat({ formatKey }: { formatKey: ViewFormatKey }) {
  const format = useStore((state) => state.viewFormat?.[formatKey])
  const setViewFormat = useStore((state) => state.setViewFormat)
  if (!setViewFormat) return null
  return (
    <div className="ml-1.5 shrink-0">
      <ViewFormatSelector currentFormat={format || "table"} onFormatChange={(next) => setViewFormat(formatKey, next)} />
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
 * était coupé net (« Toutes les année »). Dans une barre étroite, il ne reste que l'icône ; le libellé reste lu.
 */
export const FILTER_VALUE_CLASS =
  "flex items-center gap-2 min-w-0 [&>[data-slot=select-value]]:block [&>[data-slot=select-value]]:min-w-0 [&>[data-slot=select-value]]:truncate @max-[619px]/outils:[&>[data-slot=select-value]]:sr-only"

/** Réglage de liste posé dans la barre d'outils : un bouton discret plutôt qu'un champ encadré. */
export const TOOLBAR_SELECT_CLASS =
  "w-auto max-w-[230px] shrink-0 border-transparent bg-transparent px-3 font-semibold hover:border-transparent hover:bg-primary-light hover:text-primary @max-[619px]/outils:px-2.5"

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
        className={cn(TOOLBAR_SELECT_CLASS, className)}
      >
        <div className={FILTER_VALUE_CLASS}>
          <Icon className="size-[18px] shrink-0 text-current" />
          <SelectValue placeholder={label} />
        </div>
      </SelectTrigger>
      <SelectContent>
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value}>
            {typeof opt.count === "number" ? `${opt.label} (${opt.count})` : opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Lecture impossible : dit ce qui a échoué et propose de recommencer, au-dessus des lignes déjà affichées. */
export function ListLoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="mx-5 mb-2 flex flex-wrap items-center gap-3 rounded-xl bg-corail-soft px-4 py-2.5 text-sm font-medium text-corail-ink">
      <AlertCircle aria-hidden="true" className="size-[18px] shrink-0" />
      <span className="min-w-0 flex-1">{message}</span>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        Réessayer
      </Button>
    </div>
  )
}

/**
 * Liste vide. Deux cas à ne pas confondre : aucun résultat pour les filtres en cours (on propose de les
 * réinitialiser), ou aucun élément enregistré (on propose d'en créer un).
 */
export function ListEmptyState({
  icon,
  illustration,
  title,
  isFiltered,
  description,
  onReset,
  createLabel,
  onCreate,
}: {
  icon: LucideIcon
  /** Objet 3D de la rubrique, montré quand rien n'est encore enregistré. */
  illustration?: IllustrationName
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
    <EmptyState
      icon={icon}
      illustration={illustration}
      title={title}
      description={description}
      actionLabel={onCreate ? createLabel : undefined}
      actionVariant="default"
      onAction={onCreate}
    />
  )
}
