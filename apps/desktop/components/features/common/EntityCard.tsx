"use client"

import * as React from "react"
import { motion, useReducedMotion } from "framer-motion"
import { cn } from "@/lib/utils"

/**
 * Affichages « Lignes » et « Cartes » communs aux factures, devis, avoirs, clients et services (ADR-0106).
 * Chaque page fournit le contenu ; la taille, les marges, les couleurs et l'animation sont les mêmes partout.
 */

const TONES = {
  primary: "bg-primary/10 text-primary",
  orange: "bg-orange-100 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400",
} as const

export function EntityIcon({ children, tone = "primary", size = "md" }: { children: React.ReactNode; tone?: keyof typeof TONES; size?: "sm" | "md" }) {
  return (
    <div
      className={cn(
        "flex items-center justify-center shrink-0",
        size === "sm" ? "w-8 h-8 rounded-md [&_svg]:size-4" : "w-10 h-10 rounded-lg [&_svg]:size-5",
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
    <div ref={ref} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4">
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
      className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3 shadow-xs hover:border-primary/30 transition-colors"
    >
      <div className="flex items-center gap-3.5 min-w-0">
        {icon}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
            <h3 className="font-semibold text-sm text-foreground truncate max-w-full">{title}</h3>
            {badge}
          </div>
          {subtitle && <div className="text-xs text-muted-foreground mt-0.5 truncate">{subtitle}</div>}
        </div>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        {value !== undefined && (
          <div className="text-right">
            {valueLabel && <p className="text-[11px] text-muted-foreground">{valueLabel}</p>}
            <p className="text-sm font-bold text-foreground tabular-nums whitespace-nowrap">{value}</p>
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
      className="flex flex-col rounded-xl border border-border bg-card shadow-xs overflow-hidden hover:border-primary/30 transition-colors min-w-0"
    >
      <div className="p-4 flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2 mb-3">
          {icon}
          <div className="flex items-center gap-1.5 min-w-0">
            {badge}
            {actions}
          </div>
        </div>
        <h3 className="font-semibold text-sm text-foreground truncate" title={titleText}>
          {title}
        </h3>
        <div className="mt-1 space-y-1.5 text-xs text-muted-foreground">{children}</div>
      </div>
      <div className="bg-secondary/30 px-4 py-2.5 border-t border-border/50">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground min-w-0 truncate">{footerLabel}</span>
          <span className="font-bold text-foreground text-sm tabular-nums shrink-0 whitespace-nowrap">{footerValue}</span>
        </div>
        {footerExtra}
      </div>
    </motion.article>
  )
}

/** Ligne d'information d'une carte (icône + texte tronqué avec infobulle). */
export function EntityCardLine({ icon, children, title }: { icon: React.ReactNode; children: React.ReactNode; title?: string }) {
  return (
    <div className="flex items-center gap-2 min-w-0 [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg]:text-muted-foreground/70" title={title}>
      {icon}
      <span className="truncate">{children}</span>
    </div>
  )
}
