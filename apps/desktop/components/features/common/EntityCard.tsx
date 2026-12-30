"use client"

import * as React from "react"
import { motion, useReducedMotion } from "framer-motion"
import { cn } from "@/lib/utils"

/**
 * Affichages « Lignes » et « Cartes » communs aux factures, devis, avoirs, clients et services (ADR-0106).
 * Chaque page fournit le contenu ; la taille, les marges, les couleurs et l'animation sont les mêmes partout.
 */

const TONES = {
  primary: "bg-royal-soft text-royal-ink",
  orange: "bg-ambre-soft text-ambre-ink",
} as const

export function EntityIcon({ children, tone = "primary", size = "md" }: { children: React.ReactNode; tone?: keyof typeof TONES; size?: "sm" | "md" }) {
  return (
    <div
      className={cn(
        "flex items-center justify-center shrink-0",
        size === "sm" ? "size-9 rounded-lg [&_svg]:size-[17px]" : "size-[42px] rounded-xl [&_svg]:size-5",
        TONES[tone]
      )}
    >
      {children}
    </div>
  )
}

/** Zone défilante d'une liste en lignes ou en cartes ; revient en haut au changement de page. */
export function EntityList({
  layout,
  resetKey,
  children,
}: {
  layout: "horizontal" | "block"
  /** Change avec la page ou les filtres : la zone revient en haut. */
  resetKey?: string | number
  children: React.ReactNode
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    ref.current?.scrollTo?.({ top: 0 })
  }, [resetKey])
  return (
    <div ref={ref} className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pt-1 pb-5">
      <div className={layout === "block" ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" : "space-y-2.5"}>{children}</div>
    </div>
  )
}

function useEntrance(index: number) {
  const reduced = useReducedMotion()
  if (reduced) return {}
  return {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.18, delay: Math.min(index, 8) * 0.025 },
  }
}

export interface EntityRowProps {
  entityId: string
  index: number
  icon: React.ReactNode
  title: React.ReactNode
  badge?: React.ReactNode
  subtitle?: React.ReactNode
  /** Libellé et valeur alignés à droite (« Total TTC », « 385 500 FCFA »). */
  valueLabel?: string
  value?: React.ReactNode
  actions: React.ReactNode
}

export function EntityRow({ entityId, index, icon, title, badge, subtitle, valueLabel, value, actions }: EntityRowProps) {
  return (
    <motion.article
      data-entity-id={entityId}
      {...useEntrance(index)}
      className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:border-input hover:bg-surface-hover"
    >
      <div className="flex items-center gap-3.5 min-w-0">
        {icon}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
            <h3 className="max-w-full truncate text-base font-semibold text-foreground">{title}</h3>
            {badge}
          </div>
          {subtitle && <div className="mt-0.5 truncate text-sm text-muted-foreground">{subtitle}</div>}
        </div>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        {value !== undefined && (
          <div className="text-right">
            {valueLabel && <p className="text-xs text-muted-foreground">{valueLabel}</p>}
            <p className="text-base font-bold text-foreground tabular-nums whitespace-nowrap">{value}</p>
          </div>
        )}
        {actions}
      </div>
    </motion.article>
  )
}

export interface EntityCardProps {
  entityId: string
  index: number
  icon: React.ReactNode
  badge?: React.ReactNode
  actions: React.ReactNode
  title: React.ReactNode
  titleText?: string
  children?: React.ReactNode
  footerLabel: string
  footerValue: React.ReactNode
  footerExtra?: React.ReactNode
}

export function EntityCard({ entityId, index, icon, badge, actions, title, titleText, children, footerLabel, footerValue, footerExtra }: EntityCardProps) {
  return (
    <motion.article
      data-entity-id={entityId}
      {...useEntrance(index)}
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card transition-[border-color,box-shadow] hover:border-input hover:shadow-sm"
    >
      <div className="p-4 flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2 mb-3">
          {icon}
          <div className="flex items-center gap-1.5 min-w-0">
            {badge}
            {actions}
          </div>
        </div>
        <h3 className="truncate text-base font-semibold text-foreground" title={titleText}>
          {title}
        </h3>
        <div className="mt-1 space-y-1.5 text-sm text-muted-foreground">{children}</div>
      </div>
      <div className="border-t border-border bg-surface-sunken px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs text-muted-foreground">{footerLabel}</span>
          <span className="shrink-0 text-base font-bold whitespace-nowrap text-foreground tabular-nums">{footerValue}</span>
        </div>
        {footerExtra}
      </div>
    </motion.article>
  )
}

/** Ligne d'information d'une carte (icône + texte tronqué avec infobulle). */
export function EntityCardLine({ icon, children, title }: { icon: React.ReactNode; children: React.ReactNode; title?: string }) {
  return (
    <div className="flex items-center gap-2 min-w-0 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground" title={title}>
      {icon}
      <span className="truncate">{children}</span>
    </div>
  )
}
