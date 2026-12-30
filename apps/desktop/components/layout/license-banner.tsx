"use client"

import { AlertTriangle, Lock } from "lucide-react"
import { NoticeBar } from "@/components/layout/notice-bar"
import type { LicenseInfo } from "@/lib/hooks/useLicense"

/**
 * Bandeau de licence (audit 24/12, D13) : organisation suspendue par le Hub, licence expirée (consultation seule)
 * ou proche de l'échéance. Non masquable : en consultation seule, l'émission de documents est refusée.
 */
export function LicenseBanner({ license }: { license: LicenseInfo | null }) {
  if (!license?.message) return null
  return (
    <NoticeBar tone={license.isReadOnly ? "danger" : "warning"} icon={license.isReadOnly ? Lock : AlertTriangle} role="alert" aria-live="polite">
      {license.message}
    </NoticeBar>
  )
}
