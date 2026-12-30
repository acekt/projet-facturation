"use client"

import * as React from "react"
import { Building2 } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { PopoverHeading, PopoverRow } from "@workspace/ui/components/popover-parts"
import type { LicenseInfo } from "@/lib/hooks/useLicense"
import { useStore } from "@/lib/store"
import { cn } from "@/lib/utils"
import { formatTimestampDay } from "@/lib/utils/date-time"

const LICENSE_LABELS: Record<string, string> = {
  active: "Licence active",
  trial: "Période d'essai",
  expired: "Licence expirée",
  suspended: "Organisation suspendue",
}

export function describeLicense(license: LicenseInfo | null): string {
  if (!license) return ""
  if (license.isInGracePeriod) return "Licence à renouveler"
  return LICENSE_LABELS[license.status] ?? "Licence active"
}

function describeRemaining(days: number): string {
  if (days < 0) return `dépassée de ${-days} jour${days < -1 ? "s" : ""}`
  if (days === 0) return "aujourd'hui"
  return `dans ${days} jour${days > 1 ? "s" : ""}`
}

/** Entreprise et licence, au pied du menu. La bulle détaille ce que la ligne résume. */
export function CompanyCard({
  collapsed,
  license,
  onOpenSettings,
}: {
  collapsed: boolean
  license: LicenseInfo | null
  onOpenSettings: () => void
}) {
  const [open, setOpen] = React.useState(false)
  const name = useStore((state) => state.settings.companyName) || "Mon entreprise"
  const savedLogo = useStore((state) => state.settings.logo)
  const [brokenLogo, setBrokenLogo] = React.useState<string | null>(null)
  // « /logo.png » est l'image d'exemple, pas celle de l'entreprise.
  const logo = savedLogo && savedLogo !== "/logo.png" && savedLogo !== brokenLogo ? savedLogo : null
  const summary = describeLicense(license)
  const needsAttention = Boolean(license && (license.isReadOnly || license.isInGracePeriod))

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${name}${summary ? `, ${summary.toLowerCase()}` : ""}`}
          className={cn(
            "relative flex shrink-0 items-center gap-[11px] rounded-xl bg-[rgba(8,20,58,.62)] text-left text-white shadow-[inset_0_0_0_1px_rgba(191,205,242,.16)] transition-colors hover:bg-[rgba(20,38,98,.72)] focus-visible:outline-3 focus-visible:outline-ring",
            collapsed ? "justify-center p-2" : "p-2.5"
          )}
        >
          <span className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-white text-[#103fc6]">
            {logo ? (
              <img src={logo} alt="" className="size-full object-contain p-0.5" onError={() => setBrokenLogo(logo)} />
            ) : (
              <Building2 className="size-[19px]" aria-hidden="true" />
            )}
          </span>
          {!collapsed && (
            <span className="min-w-0 flex-1 leading-[1.3]">
              <span className="block truncate text-[14px] font-semibold">{name}</span>
              <span className={cn("block truncate text-[12.5px]", needsAttention ? "font-semibold text-[#ffce7a]" : "text-[#b7c6ee]")}>
                {summary || " "}
              </span>
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" aria-label="Entreprise et licence" className="w-[300px]">
        <PopoverHeading title={name} hint={license?.message ?? undefined} />
        {license && (
          <>
            <PopoverRow label="Licence" value={summary} />
            {license.planName && <PopoverRow label="Formule" value={license.planName} />}
            {license.expiresAt && (
              <PopoverRow
                label="Échéance"
                value={`${formatTimestampDay(license.expiresAt)}${license.daysRemaining === null ? "" : `, ${describeRemaining(license.daysRemaining)}`}`}
              />
            )}
            {license.maxUsers !== null && <PopoverRow label="Utilisateurs autorisés" value={license.maxUsers} />}
            {license.maxDevices !== null && <PopoverRow label="Postes autorisés" value={license.maxDevices} />}
          </>
        )}
        <Button
          variant="soft"
          className="mt-2.5 w-full"
          onClick={() => {
            setOpen(false)
            onOpenSettings()
          }}
        >
          Paramètres de l&apos;entreprise
        </Button>
      </PopoverContent>
    </Popover>
  )
}
