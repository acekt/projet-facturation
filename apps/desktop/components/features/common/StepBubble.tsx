import { Check } from "lucide-react"
import { cn } from "@/lib/utils"

/** Numéro d'une étape : coché une fois passée, plein quand c'est la sienne. Commun aux éditeurs et à l'installation. */
export function StepBubble({ number, state }: { number: number; state: "done" | "current" | "next" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-[30px] shrink-0 items-center justify-center rounded-full text-[14px] font-bold",
        state === "done" ? "bg-turquoise-soft text-turquoise-ink" : state === "current" ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"
      )}
    >
      {state === "done" ? <Check className="size-4" strokeWidth={3} /> : number}
    </span>
  )
}
