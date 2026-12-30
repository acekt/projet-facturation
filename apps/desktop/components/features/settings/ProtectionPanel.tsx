"use client"

import { Check, Info, TriangleAlert } from "lucide-react"
import { Illustration } from "@workspace/ui/components/illustration"
import { cn } from "@/lib/utils"
import { protectionHeadline, type ProtectionPoint } from "@/lib/utils/protection"

const MARKS = {
  ok: { icon: Check, className: "bg-[#12c2b0] text-[#04323a]", label: "" },
  info: { icon: Info, className: "bg-white/20 text-white", label: "" },
  warn: { icon: TriangleAlert, className: "bg-soleil text-[#071437]", label: "À vérifier\u00a0: " },
} as const

/** Ce qui protège les données de ce poste, constaté à l'ouverture de la page (ADR-0109). */
export function ProtectionPanel({ points, checkedAt }: { points: ProtectionPoint[]; checkedAt: Date }) {
  const { title, text } = protectionHeadline(points, checkedAt)
  return (
    <section
      aria-label="Protection des données"
      className="on-photo relative overflow-hidden rounded-3xl bg-[radial-gradient(60%_120%_at_14%_30%,#3e7af8_0%,rgba(75,134,255,0)_72%),linear-gradient(120deg,#1746d8_0%,#0c2a86_60%,#081b57_100%)] px-7 py-7 @min-[620px]/section:pl-[200px] @min-[780px]/section:pl-[238px]"
    >
      <Illustration
        name="bouclier"
        className="absolute top-1/2 left-6 hidden h-[88%] max-h-[180px] w-auto -translate-y-1/2 drop-shadow-[0_20px_22px_rgba(3,10,40,.55)] @min-[620px]/section:block @min-[780px]/section:left-8 @min-[780px]/section:max-h-[212px]"
      />
      <h2 className="text-2xl font-bold tracking-[-0.022em] text-balance">{title}</h2>
      <p className="pt-1 text-[#dfe8ff]">{text}</p>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(196px,1fr))] gap-x-5 gap-y-4 pt-5">
        {points.map((point) => {
          const { icon: Icon, className, label } = MARKS[point.state]
          return (
            <li key={point.id} className="flex items-start gap-3">
              <span aria-hidden="true" className={cn("mt-0.5 inline-flex size-[26px] shrink-0 items-center justify-center rounded-full", className)}>
                <Icon className="size-[15px]" strokeWidth={2.6} />
              </span>
              <span className="min-w-0 text-sm">
                <span className="block font-semibold">
                  {label && <span className="sr-only">{label}</span>}
                  {point.title}
                </span>
                <span className="block text-pretty text-[#dfe8ff]">{point.text}</span>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
