"use client"

import * as React from "react"
import { ArrowUp } from "lucide-react"
import { Illustration } from "@workspace/ui/components/illustration"
import { countInWords, ofName } from "@/lib/utils/french"

const MAX_QUESTION_LENGTH = 500

interface CopilotCardProps {
  overdueCount: number
  stockAlerts: number
  onAsk: (question?: string) => void
}

/** « de décembre », « d'octobre ». */
function currentMonth(): string {
  return ofName(new Intl.DateTimeFormat("fr-FR", { month: "long", timeZone: "Africa/Libreville" }).format(new Date()))
}

/** Copilot sur le tableau de bord : la question part dans son panneau, qui s'ouvre à droite. */
export function CopilotCard({ overdueCount, stockAlerts, onAsk }: CopilotCardProps) {
  const [question, setQuestion] = React.useState("")
  const month = currentMonth()
  const prompts = [
    { label: `Bilan ${month}`, question: `Bilan de la trésorerie et du chiffre d'affaires ${month}` },
    ...(overdueCount > 0 ? [{ label: "Retards", question: "Quelles factures sont en retard, et chez quels clients\u00a0?" }] : []),
    ...(stockAlerts > 0 ? [{ label: "Stock à refaire", question: "Quels articles sont en rupture ou sous leur seuil d'alerte\u00a0?" }] : []),
    { label: "Meilleurs clients", question: "Quels sont mes meilleurs clients cette année\u00a0?" },
  ].slice(0, 2)

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const text = question.trim()
    if (!text) return
    onAsk(text)
    setQuestion("")
  }

  return (
    <section
      aria-label="Copilot"
      className="on-photo relative rounded-2xl bg-[radial-gradient(120%_90%_at_92%_6%,#3e7bff_0%,rgba(62,123,255,0)_58%),linear-gradient(165deg,#1746d8_0%,#0c2a86_52%,#081b57_100%)] px-5.5 pt-5.5 pb-4.5 shadow-[0_1px_2px_rgba(9,24,66,.2),0_26px_44px_-24px_rgba(12,42,134,.95)]"
    >
      <Illustration name="robot" className="absolute -top-9 -right-2.5 h-48.75 w-43.5 drop-shadow-[0_20px_20px_rgba(3,10,40,.45)]" />
      <div className="min-h-37.5 max-w-[calc(100%_-_--spacing(37.5))]">
        <h2 className="text-xl font-bold tracking-[-0.02em]">Copilot</h2>
        <p className="pt-1.5 text-base leading-[1.42] text-pretty text-[#e1eaff]">
          {overdueCount > 0
            ? `${overdueCount > 1 ? "Voici" : "Il y a"} ${countInWords(overdueCount)} facture${overdueCount > 1 ? "s" : ""} en retard. On fait le point\u00a0?`
            : "Une question sur vos ventes, vos clients ou votre stock\u00a0?"}
        </p>
      </div>
      <div className="flex flex-wrap gap-2 pt-1.5 pb-3">
        {prompts.map((prompt) => (
          <button
            key={prompt.label}
            type="button"
            onClick={() => onAsk(prompt.question)}
            className="glass glass-hover inline-flex h-(--commande) cursor-pointer items-center rounded-full px-3.5 text-sm font-semibold transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {prompt.label}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="flex items-center rounded-xl bg-white p-1 shadow-[0_14px_26px_-16px_rgba(3,10,40,.9)] focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-ring">
        <input
          aria-label="Question au Copilot"
          placeholder="Posez votre question"
          value={question}
          maxLength={MAX_QUESTION_LENGTH}
          onChange={(event) => setQuestion(event.target.value)}
          className="h-(--commande) min-w-0 flex-1 bg-transparent px-3 text-base text-[#0b1533] outline-none placeholder:text-[#536080]"
        />
        <button
          type="submit"
          aria-label="Envoyer la question"
          disabled={!question.trim()}
          className="inline-flex size-(--commande) shrink-0 cursor-pointer items-center justify-center rounded-md bg-[#1450f5] text-white transition-[background-color,opacity] hover:bg-[#0d3fd0] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#1450f5] disabled:cursor-default disabled:bg-[#8ba7f5]"
        >
          <ArrowUp className="size-5" aria-hidden="true" />
        </button>
      </form>
    </section>
  )
}
