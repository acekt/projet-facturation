"use client"

import * as React from "react"
import { LucideIcon } from "lucide-react"
import { Button } from "@workspace/ui/components/button"

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
}

export function EmptyState({ icon: Icon, title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-4">
      <div className="w-14 h-14 bg-muted/70 rounded-full flex items-center justify-center mx-auto mb-4">
        <Icon className="w-7 h-7 text-muted-foreground opacity-60" />
      </div>
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="text-sm font-normal text-slate-500 dark:text-slate-400 max-w-md text-center mt-1.5 leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <Button onClick={onAction} variant="outline" className="mt-5 gap-2 font-medium text-xs h-9 px-5">
          {actionLabel}
        </Button>
      )}
    </div>
  )
}
