"use client"

import * as React from "react"
import { Command, CommandInput, CommandItem, CommandList } from "@workspace/ui/components/command"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { cn } from "@/lib/utils"

/** Au-delà, la liste demande de préciser : on ne parcourt pas des centaines de lignes à la souris. */
const MAX_SHOWN = 80

interface SearchPickerProps<T> {
  /** Bouton qui ouvre la liste : une carte, un champ. */
  trigger: React.ReactNode
  /** « Rechercher un client » : invite du champ et nom de la liste. */
  label: string
  items: readonly T[]
  keyOf: (item: T) => string
  matches: (item: T, query: string) => boolean
  renderItem: (item: T) => React.ReactNode
  isDisabled?: (item: T) => boolean
  itemTitle?: (item: T) => string | undefined
  onSelect: (item: T) => void
  /** Phrase affichée quand rien ne correspond ; `query` est vide si la liste elle-même est vide. */
  empty: (query: string) => string
  /** Bas de la bulle : « Nouveau client ». `query` permet de reprendre ce qui vient d'être tapé. */
  footer?: (close: () => void, query: string) => React.ReactNode
  /** Champ à remplir ensuite (la quantité d'un article). Sans lui, le curseur revient sur le bouton. */
  focusAfterSelect?: () => HTMLElement | null | undefined
  /** À activer dans une fenêtre : sans lui, la molette ne ferait pas défiler la liste. */
  modal?: boolean
  className?: string
}

/** Choix dans une longue liste, dans une bulle : on tape, on descend avec les flèches, on valide avec Entrée (ADR-0109). */
export function SearchPicker<T>({ trigger, label, items, keyOf, matches, renderItem, isDisabled, itemTitle, onSelect, empty, footer, focusAfterSelect, modal = false, className }: SearchPickerProps<T>) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const hasPicked = React.useRef(false)
  const found = React.useMemo(() => (open ? items.filter((item) => matches(item, query)) : []), [open, items, matches, query])
  const change = (next: boolean) => {
    setOpen(next)
    if (!next) setQuery("")
  }
  return (
    <Popover open={open} onOpenChange={change} modal={modal}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="start"
        className={cn("flex w-(--radix-popover-trigger-width) min-w-85 flex-col overflow-hidden p-0", className)}
        onCloseAutoFocus={(event) => {
          const next = hasPicked.current ? focusAfterSelect?.() : null
          hasPicked.current = false
          if (!next) return
          event.preventDefault()
          next.focus()
        }}
      >
        <Command shouldFilter={false} label={label} className="min-h-0 **:data-[slot=command-input-wrapper]:h-11">
          <CommandInput value={query} onValueChange={setQuery} placeholder={label} />
          <CommandList label={label} className="max-h-[min(--spacing(85),46vh)] p-1.5">
            {found.length === 0 && <p className="px-4 py-6 text-center text-sm text-pretty text-muted-foreground">{empty(query.trim())}</p>}
            {found.slice(0, MAX_SHOWN).map((item) => (
              <CommandItem
                key={keyOf(item)}
                value={keyOf(item)}
                title={itemTitle?.(item)}
                disabled={isDisabled?.(item)}
                onSelect={() => {
                  hasPicked.current = true
                  change(false)
                  onSelect(item)
                }}
              >
                {renderItem(item)}
              </CommandItem>
            ))}
            {found.length > MAX_SHOWN && (
              <p className="px-3 py-2.5 text-center text-sm text-muted-foreground">Et {(found.length - MAX_SHOWN).toLocaleString("fr-FR")} autres&nbsp;: précisez la recherche.</p>
            )}
          </CommandList>
        </Command>
        {footer && <div className="border-t border-border bg-surface-sunken p-1.5">{footer(() => change(false), query.trim())}</div>}
      </PopoverContent>
    </Popover>
  )
}
