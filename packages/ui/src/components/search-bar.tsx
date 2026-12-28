"use client"

import * as React from "react"
import { Search } from "lucide-react"
import { Input } from "@workspace/ui/components/input"
import { cn } from "@workspace/ui/lib/utils"
import { ViewFormatSelector } from "@workspace/ui/components/view-format-selector"
import { useStore } from "@/lib/store"

export interface SearchBarProps {
  placeholder?: string
  value: string
  onChange: (value: string) => void
  viewFormatKey?: 'clients' | 'invoices' | 'quotes' | 'services' | 'creditNotes'
  className?: string
}

export function SearchBar({
  placeholder = "Rechercher...",
  value,
  onChange,
  viewFormatKey,
  className,
}: SearchBarProps) {
  const viewFormat = useStore((state) => state.viewFormat)
  const setViewFormat = useStore((state) => state.setViewFormat)

  return (
    // ADR-0102 : le champ peut rétrécir (min-w réduit) et le sélecteur d'affichage ne rétrécit pas. Avant, le champ
    // gardait 240 px minimum et le sélecteur débordait sur le filtre voisin quand la barre d'outils était étroite.
    <div className={cn("flex items-center gap-2 w-full min-w-0", className)}>
      <div className="relative flex-1 min-w-[120px]">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          type="search"
          aria-label={placeholder.replace(/\s*(\.{3}|…)$/, "")}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="pl-9 h-10 text-ellipsis [&::-webkit-search-cancel-button]:cursor-pointer rounded-xl bg-slate-50/70 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700 focus:bg-white dark:focus:bg-slate-900 text-foreground transition-colors"
        />
      </div>
      {viewFormatKey && viewFormat && setViewFormat && (
        <div className="shrink-0">
          <ViewFormatSelector
            currentFormat={viewFormat[viewFormatKey] || 'table'}
            onFormatChange={(format) => setViewFormat(viewFormatKey, format)}
          />
        </div>
      )}
    </div>
  )
}
