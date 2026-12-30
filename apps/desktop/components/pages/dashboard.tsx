"use client"

import * as React from "react"
import { useStore } from "@/lib/store"
import { DashboardAdmin } from "@/components/dashboard/admin"
import { DashboardUser } from "@/components/dashboard/user"
import { DashboardSkeleton } from "@/components/dashboard/skeleton"

interface DashboardProps {
  onNavigate: (page: string) => void
  user?: any
  /** Ouvre le Copilot, avec une question si elle est fournie. Absent pour les rôles qui n'y ont pas accès. */
  onAskCopilot?: (question?: string) => void
}

export function Dashboard({ onNavigate, user: propUser, onAskCopilot }: DashboardProps) {
  const storeUser = useStore(state => state.user)
  const user = propUser || storeUser
  const isDataLoaded = useStore(state => state.isDataLoaded)

  if (!isDataLoaded || !user) {
    return <DashboardSkeleton />
  }

  if (user.role === 'admin') {
    return <DashboardAdmin onNavigate={onNavigate} onAskCopilot={onAskCopilot} />
  }

  return <DashboardUser onNavigate={onNavigate} />
}
