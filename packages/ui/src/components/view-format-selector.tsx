"use client"

import * as React from "react"
import { LayoutList, Rows, Grid3x3 } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip"
import { cn } from "@workspace/ui/lib/utils"

interface ViewFormatSelectorProps {
  currentFormat: 'table' | 'horizontal' | 'block'
  onFormatChange: (format: 'table' | 'horizontal' | 'block') => void
}

export function ViewFormatSelector({ currentFormat, onFormatChange }: ViewFormatSelectorProps) {
  return (
    <TooltipProvider delayDuration={0}>
      <div className="flex h-(--commande) items-center gap-0.5 rounded-lg bg-surface-sunken p-1" role="group" aria-label="Format d'affichage">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className={cn(
                "h-full w-9 rounded-sm p-0",
                currentFormat === 'table' ? "bg-segment text-primary shadow-[0_1px_2px_rgba(9,24,66,.14)]" : "text-muted-foreground"
              )}
              aria-label="Affichage en tableau"
              aria-pressed={currentFormat === 'table'}
              onClick={() => onFormatChange('table')}
            >
              <LayoutList className="w-4 h-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Tableau</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className={cn(
                "h-full w-9 rounded-sm p-0",
                currentFormat === 'horizontal' ? "bg-segment text-primary shadow-[0_1px_2px_rgba(9,24,66,.14)]" : "text-muted-foreground"
              )}
              aria-label="Affichage en lignes"
              aria-pressed={currentFormat === 'horizontal'}
              onClick={() => onFormatChange('horizontal')}
            >
              <Rows className="w-4 h-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Lignes</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className={cn(
                "h-full w-9 rounded-sm p-0",
                currentFormat === 'block' ? "bg-segment text-primary shadow-[0_1px_2px_rgba(9,24,66,.14)]" : "text-muted-foreground"
              )}
              aria-label="Affichage en cartes"
              aria-pressed={currentFormat === 'block'}
              onClick={() => onFormatChange('block')}
            >
              <Grid3x3 className="w-4 h-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Cartes</TooltipContent>
        </Tooltip>
      </div>
    </TooltipProvider>
  )
}
