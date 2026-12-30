"use client"

import * as React from "react"
import { PhotoPage } from "@workspace/ui/components/photo-hero"

const bar = "animate-pulse rounded-lg bg-neutre-soft"
const glassBar = "animate-pulse rounded-lg bg-white/20"

/** Mêmes emplacements que la page chargée : rien ne saute quand les chiffres arrivent. */
export function DashboardSkeleton() {
  return (
    <PhotoPage
      hero={
        <div role="status" aria-label="Chargement du tableau de bord">
          <div className={`${glassBar} h-(--commande) w-64 max-w-full`} />
          <div className={`${glassBar} mt-3.5 h-5 w-80 max-w-full`} />
          <div className={`${glassBar} mt-2.5 h-5 w-56 max-w-full`} />
          <div className="flex gap-2.5 pt-5">
            <div className={`${glassBar} h-(--commande) w-48`} />
            <div className={`${glassBar} h-(--commande) w-44`} />
          </div>
        </div>
      }
      slab={
        <div className="@container/slab rounded-3xl shadow-lg">
          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-3xl bg-border @min-[490px]/slab:grid-cols-2 @min-[810px]/slab:grid-cols-4">
            {[0, 1, 2, 3].map((cell) => (
              <div key={cell} className="h-46.5 bg-card px-5 pt-4.5">
                <div className="flex items-center gap-3">
                  <div className={`${bar} size-9.5 rounded-xl`} />
                  <div className={`${bar} h-4 w-24`} />
                </div>
                <div className={`${bar} mt-4 h-7 w-40 max-w-full`} />
                <div className={`${bar} mt-5 h-2 w-full`} />
                <div className={`${bar} mt-4 h-4 w-32`} />
              </div>
            ))}
          </div>
        </div>
      }
    >
      <div className="flex flex-wrap items-start gap-6 pt-6">
        <div className="panel h-81 min-w-0 flex-[999_1_560px]" />
        <div className="panel h-81 min-w-0 flex-[1_1_336px]" />
      </div>
    </PhotoPage>
  )
}
