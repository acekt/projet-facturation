"use client"

import * as React from "react"
import { Check, Minus, ShieldCheck } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { PopoverHeading } from "@workspace/ui/components/popover-parts"
import { cn } from "@/lib/utils"
import { ROLE_LABELS, ROLE_RIGHTS } from "@/lib/utils/role-rights"

/** Oui ou non, lisible sans la couleur. */
function Allowed({ yes }: { yes: boolean }) {
  return (
    <span className={cn("inline-flex size-6 items-center justify-center rounded-full", yes ? "bg-turquoise-soft text-turquoise-ink" : "text-muted-foreground")}>
      {yes ? <Check aria-hidden="true" className="size-3.5" strokeWidth={3} /> : <Minus aria-hidden="true" className="size-3.5" />}
      <span className="sr-only">{yes ? "Oui" : "Non"}</span>
    </span>
  )
}

const ROLES = ["user", "admin"] as const

/** « Les deux rôles » : ce que chacun permet, côte à côte. */
export function RolesPopover() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline">
          <ShieldCheck /> Les deux rôles
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(--spacing(117),calc(100vw_-_--spacing(8)))]">
        <PopoverHeading title="Qui peut faire quoi" hint="Le rôle se change à tout moment depuis la fiche du compte." />
        <table className="mt-1 w-full text-sm">
          <thead>
            <tr>
              <th scope="col" className="p-0"><span className="sr-only">Droit</span></th>
              {ROLES.map((role) => (
                <th key={role} scope="col" className="w-[1%] px-2.5 py-1.5 text-center text-xs font-semibold whitespace-nowrap text-muted-foreground last:pr-0">{ROLE_LABELS[role]}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border border-t border-border">
            {ROLE_RIGHTS.map(({ label, allows }) => (
              <tr key={label}>
                <th scope="row" className="py-2 pr-2 text-left font-medium text-foreground">{label}</th>
                {ROLES.map((role) => (
                  <td key={role} className="px-2.5 py-1.5 text-center last:pr-0"><Allowed yes={allows(role)} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </PopoverContent>
    </Popover>
  )
}
