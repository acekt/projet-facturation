"use client"

import * as React from "react"
import { HeroLightPicker, useHeroLight } from "@workspace/ui/components/photo-hero"
import { formatCurrency } from "@/lib/utils"
import type { HeroMessage } from "@/lib/utils/dashboard-view"

/** Texte posé sur la photo : bonjour, ce qui demande une décision, et les deux gestes qui en découlent. */
export function DashboardHero({
  name,
  message,
  actions,
  children,
}: {
  name: string
  message: HeroMessage
  actions?: React.ReactNode
  /** Réglage de période, à côté du choix de la photo. */
  children?: React.ReactNode
}) {
  const { greeting } = useHeroLight()
  return (
    <div className="flex flex-wrap items-end justify-between gap-5">
      <div className="min-w-0 flex-[1_1_460px]">
        <h1 className="text-[clamp(1.875rem,7cqi,2.625rem)] leading-[1.08] font-bold tracking-[-0.032em]">
          {name ? `${greeting}, ${name}` : greeting}
        </h1>
        {/* Largeur bornée : au-delà, la phrase passerait sur les lumières de la photo, hors du voile sombre. */}
        <p className="max-w-[25em] pt-2.5 text-[19px] leading-[1.42] text-pretty text-[#dfe8ff]">
          {message.sentence}
          {message.amount !== undefined && (
            <>
              <br />
              <strong className="font-bold whitespace-nowrap text-white tabular-nums">{formatCurrency(message.amount)}</strong> {message.tail}
            </>
          )}
        </p>
        {actions && <div className="flex flex-wrap gap-2.5 pt-5">{actions}</div>}
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        {children}
        <HeroLightPicker />
      </div>
    </div>
  )
}
