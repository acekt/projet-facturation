"use client"

import * as React from "react"
import { Search } from "lucide-react"
import { Input } from "@workspace/ui/components/input"
import { cn } from "@workspace/ui/lib/utils"

export interface SearchBarProps {
  placeholder?: string
  value: string
  onChange: (value: string) => void
  className?: string
}

/** Champ de recherche d'une liste. */
export function SearchBar({ placeholder = "Rechercher", value, onChange, className }: SearchBarProps) {
  return (
    <div className={cn("relative w-full min-w-0", className)}>
      <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        aria-label={placeholder.replace(/\s*(\.{3}|…)$/, "")}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="border-transparent bg-surface-sunken pl-[42px] text-ellipsis focus-visible:bg-card [&::-webkit-search-cancel-button]:cursor-pointer"
      />
    </div>
  )
}
