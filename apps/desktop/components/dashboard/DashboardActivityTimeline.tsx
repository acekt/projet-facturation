"use client"

import * as React from "react"
import { ScrollText, ArrowUpRight, Inbox } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@workspace/ui/components/card"
import { Button } from "@workspace/ui/components/button"
import { formatAuditShortDateTimeFr } from "@/lib/utils/auditFormatter"

interface TimelineItem {
  id: string
  action: string
  client: string
  time: string
}

interface DashboardActivityTimelineProps {
  activityTimeline: TimelineItem[]
  onNavigate: (page: string) => void
}

export function DashboardActivityTimeline({
  activityTimeline,
  onNavigate,
}: DashboardActivityTimelineProps) {
  return (
    <Card className="border-border shadow-sm overflow-hidden gap-3 pb-0">
      <CardHeader className="flex flex-row items-center justify-between shrink-0">
        <div>
          <CardTitle className="text-md font-semibold flex items-center gap-2">
            <ScrollText className="w-4 h-4 text-primary" aria-hidden="true" /> Dernières actions
          </CardTitle>
          <CardDescription className="text-xs">Extrait du journal d&apos;audit</CardDescription>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="text-xs h-7 px-2 font-medium text-muted-foreground hover:text-foreground cursor-pointer"
          onClick={() => onNavigate("audit")}
        >
          Voir tout <ArrowUpRight className="w-3.5 h-3.5 ml-1" aria-hidden="true" />
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        <div className="divide-y divide-border/50 border-t border-border/50">
          {(activityTimeline || []).slice(0, 5).map((log) => {
            const formattedTime = log.time && log.time.includes(" à ")
              ? log.time
              : formatAuditShortDateTimeFr(log.time)
            return (
              <div key={log.id} className="flex items-center justify-between gap-4 px-6 py-3 hover:bg-secondary/20 transition-colors">
                <div className="min-w-0">
                  <p className="text-sm font-medium line-clamp-2">{log.action}</p>
                  <p className="text-xs text-muted-foreground truncate">{log.client}</p>
                </div>
                <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap shrink-0">{formattedTime}</span>
              </div>
            )
          })}
          {(!activityTimeline || activityTimeline.length === 0) && (
            <div className="flex flex-col items-center justify-center py-12 gap-3 text-center">
              <Inbox className="w-8 h-8 text-muted-foreground/40" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">Aucune action enregistrée</p>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

