"use client"

import * as React from "react"
import { Check, Coins, Landmark, Smartphone, Wallet, type LucideIcon } from "lucide-react"
import { curvePath } from "@workspace/ui/lib/curve"
import { cn, formatNumberOnly } from "@/lib/utils"
import { LEDGER_ACCOUNT_LABELS, type LedgerAccount, type LedgerAccountKey } from "@/lib/utils/ledger"

export const ACCOUNT_LOOK: Record<LedgerAccountKey, { label: string; icon: LucideIcon; surface: string }> = {
  bank: { label: LEDGER_ACCOUNT_LABELS.bank, icon: Landmark, surface: "bg-[linear-gradient(135deg,#2b66fa_0%,#1450f5_48%,#0c36b4_100%)] text-white" },
  mobile: { label: LEDGER_ACCOUNT_LABELS.mobile, icon: Smartphone, surface: "bg-[linear-gradient(135deg,#0b8576_0%,#08766a_50%,#055a51_100%)] text-white" },
  cash: { label: LEDGER_ACCOUNT_LABELS.cash, icon: Coins, surface: "bg-[linear-gradient(135deg,#ffd465_0%,#ffbe2e_52%,#f2a20c_100%)] text-[#071437]" },
  other: { label: LEDGER_ACCOUNT_LABELS.other, icon: Wallet, surface: "bg-[linear-gradient(135deg,#7a5cf0_0%,#5f43da_50%,#45299f_100%)] text-white" },
}

/** « Virement bancaire » devient « Virement » : le titre de la carte dit déjà « Banque ». */
const shortMethod = (name: string) => name.replace(/\s+(bancaire|money)$/i, "")

/** Ce que contient le compte : chaque mode et son solde s'il y en a plusieurs, son nom s'il est seul. */
function accountDetails({ balance, methods }: LedgerAccount): string[] {
  if (methods.length === 0) return ["Aucun mouvement"]
  if (balance < 0) return ["Solde négatif\u00a0: une entrée manque peut-être"]
  return methods.length === 1 ? [methods[0].name] : methods.map((method) => `${shortMethod(method.name)} ${formatNumberOnly(method.balance)}`)
}

/** L'argent là où il est : un compte par carte. Choisir une carte montre ses seules écritures. */
export function AccountCards({ accounts, value, onChange }: { accounts: LedgerAccount[]; value: "all" | LedgerAccountKey; onChange: (value: "all" | LedgerAccountKey) => void }) {
  return (
    <div role="group" aria-label="Soldes des comptes" className="grid shrink-0 grid-cols-[repeat(auto-fit,minmax(min(100%,190px),1fr))] gap-[18px] @max-[819px]/livre:gap-3">
      {accounts.map((account) => {
        const { label, icon: Icon, surface } = ACCOUNT_LOOK[account.key]
        const isChosen = value === account.key
        const details = accountDetails(account)
        const { line } = curvePath(account.trend, 400, 8, 52)
        return (
          <button
            key={account.key}
            type="button"
            aria-pressed={isChosen}
            title={isChosen ? "Montrer tous les comptes" : `Montrer les écritures\u00a0: ${label}`}
            onClick={() => onChange(isChosen ? "all" : account.key)}
            className={cn(
              "relative isolate flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-[20px] px-5 pt-4 pb-4 text-left shadow-[inset_0_1px_0_rgba(255,255,255,.35),0_24px_36px_-26px_rgba(9,24,66,.8)] transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring motion-reduce:transition-none motion-reduce:hover:translate-y-0 aria-pressed:ring-3 aria-pressed:ring-primary aria-pressed:ring-offset-3 aria-pressed:ring-offset-background [@media(min-height:860px)]:min-h-[148px] @max-[819px]/livre:px-4",
              surface
            )}
          >
            <svg aria-hidden="true" viewBox="0 0 400 60" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 -z-10 h-10 w-full [@media(max-height:859px)]:hidden">
              <path d={`${line}L400 60L0 60Z`} fill="currentColor" fillOpacity=".12" />
              <path d={line} fill="none" stroke="currentColor" strokeOpacity=".75" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
            <span className="flex w-full items-center gap-2.5 text-[15.5px] font-semibold">
              <Icon aria-hidden="true" className="size-[21px] shrink-0" />
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {isChosen && (
                <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white text-[#0b2a8c]">
                  <Check className="size-4" />
                </span>
              )}
            </span>
            <span className="block w-full truncate pt-2.5 text-[30px] leading-[1.15] font-bold tracking-[-.035em] [@media(max-height:859px)]:pt-1 [@media(max-height:859px)]:text-[25px] @max-[819px]/livre:text-[21px]">
              {formatNumberOnly(account.balance)}
              <span className="text-[15px] font-medium tracking-normal"> FCFA</span>
            </span>
            {/* Sur une ligne : un mode qui n'y tient pas passe dessous et disparaît entier, plutôt qu'un montant coupé. */}
            <span className="flex h-[1.45em] w-full flex-wrap gap-x-3.5 overflow-hidden text-sm opacity-90 [@media(max-height:699px)]:sr-only" title={details.join(", ")}>
              {details.map((detail) => (
                <span key={detail} className="max-w-full truncate">{detail}</span>
              ))}
            </span>
          </button>
        )
      })}
    </div>
  )
}
