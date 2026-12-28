"use client"

import * as React from "react"
import { Card } from "@workspace/ui/components/card"

export function DashboardSkeleton() {
  return (
    <div role="status" aria-label="Chargement du tableau de bord" className="space-y-6 animate-pulse">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
            <div className="h-8 w-48 bg-muted rounded-md" />
            <div className="h-4 w-32 bg-muted rounded-md" />
        </div>
        <div className="flex gap-2">
            <div className="h-10 w-32 bg-muted rounded-md" />
            <div className="h-10 w-32 bg-muted rounded-md" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="h-[92px] rounded-xl border border-border bg-card px-3.5 py-2.5 space-y-3">
            <div className="h-3 w-20 bg-muted rounded" />
            <div className="h-6 w-24 max-w-full bg-muted rounded" />
            <div className="h-3 w-full bg-muted rounded" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 h-[350px] bg-card border-border shadow-sm" />
        <Card className="h-[350px] bg-card border-border shadow-sm" />
      </div>

      <Card className="h-48 bg-card border-border shadow-sm" />
    </div>
  )
}
