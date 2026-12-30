"use client"

import * as React from "react"
import { Check, ChevronsUpDown, UserPlus, X } from "lucide-react"
import { InitialsAvatar } from "@workspace/ui/components/icon-tile"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { choiceClassName, PopoverChoice, PopoverRule } from "@workspace/ui/components/popover-parts"
import type { RememberedAccount } from "@/lib/auth/remembered-accounts"
import { cn } from "@/lib/utils"
import { roleLabel } from "@/lib/utils/role-rights"

interface AccountFieldProps {
  accounts: RememberedAccount[]
  selected: RememberedAccount
  disabled?: boolean
  onSelect: (account: RememberedAccount) => void
  /** Saisir l'identifiant d'un autre compte. */
  onOther: () => void
  onForget: (account: RememberedAccount) => void
  /** Après un choix : place le curseur dans le champ à remplir. */
  onChosen: () => void
}

/** Compte retenu sur ce poste ; la bulle permet d'en changer sans rien retaper. */
export function AccountField({ accounts, selected, disabled, onSelect, onOther, onForget, onChosen }: AccountFieldProps) {
  const [open, setOpen] = React.useState(false)
  const hasChosen = React.useRef(false)
  const id = React.useId()

  const choose = (action: () => void) => {
    hasChosen.current = true
    setOpen(false)
    action()
  }

  return (
    <div className="space-y-2">
      <span id={`${id}-label`} className="block text-sm font-semibold">
        Compte
      </span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-labelledby={`${id}-label ${id}-value`}
            className="flex h-(--champ) w-full cursor-pointer items-center gap-3 rounded-[15px] border border-input bg-card pr-4 pl-2 text-left outline-none transition-[border-color,box-shadow] hover:border-[#8ea3d3] focus-visible:border-primary focus-visible:shadow-[0_0_0_4px_var(--primary-light)] disabled:pointer-events-none disabled:opacity-60 data-[state=open]:border-primary data-[state=open]:shadow-[0_0_0_4px_var(--primary-light)]"
          >
            <InitialsAvatar name={selected.name} />
            <AccountIdentity id={`${id}-value`} account={selected} />
            <ChevronsUpDown aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          aria-label="Choisir un compte"
          className="w-(--radix-popover-trigger-width) p-2"
          onCloseAutoFocus={(event) => {
            if (!hasChosen.current) return
            hasChosen.current = false
            event.preventDefault()
            onChosen()
          }}
        >
          <ul>
            {accounts.map((account) => {
              const isSelected = account.identifier === selected.identifier
              return (
                <li key={account.identifier} className="group relative">
                  <button type="button" aria-current={isSelected ? "true" : undefined} onClick={() => choose(() => onSelect(account))} className={cn(choiceClassName, "pr-12")}>
                    <InitialsAvatar name={account.name} />
                    <AccountIdentity account={account} />
                  </button>
                  {isSelected && (
                    <Check
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 right-4 size-[18px] -translate-y-1/2 text-primary group-hover:opacity-0 group-has-[[data-remove]:focus-visible]:opacity-0"
                    />
                  )}
                  <button
                    type="button"
                    data-remove
                    title="Retirer de cette liste"
                    aria-label={`Retirer ${account.name} de cette liste`}
                    onClick={() => onForget(account)}
                    className="absolute top-1/2 right-2 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-secondary hover:text-foreground focus-visible:opacity-100 focus-visible:outline-3 focus-visible:outline-ring"
                  >
                    <X className="size-4" />
                  </button>
                </li>
              )
            })}
          </ul>
          <PopoverRule />
          <PopoverChoice icon={UserPlus} title="Utiliser un autre compte" onClick={() => choose(onOther)} />
        </PopoverContent>
      </Popover>
    </div>
  )
}

function AccountIdentity({ id, account }: { id?: string; account: RememberedAccount }) {
  return (
    <span id={id} className="min-w-0 flex-1 text-left leading-tight">
      <span className="block truncate text-base font-semibold">{account.name}</span>{" "}
      <span className="block truncate pt-0.5 text-sm font-normal text-muted-foreground">{roleLabel(account.role)}</span>
    </span>
  )
}
