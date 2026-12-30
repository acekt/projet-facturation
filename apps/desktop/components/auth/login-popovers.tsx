"use client"

import * as React from "react"
import { ChevronUp, KeyRound, Laptop, Mail } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { IconBubble } from "@workspace/ui/components/icon-tile"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { PopoverChoice, PopoverHeading, PopoverRow, PopoverRule } from "@workspace/ui/components/popover-parts"
import { useAppVersion } from "@/lib/app-update"
import { supabaseSession } from "@/lib/auth/supabaseSession"

/** Copie dans le Cloud activée sur ce poste ; null tant que le réglage n'est pas lu. */
function useCloudEnabled(open: boolean): boolean | null {
  const [enabled, setEnabled] = React.useState<boolean | null>(null)
  React.useEffect(() => {
    if (open) void supabaseSession.ensureEnabled().then(setEnabled)
  }, [open])
  return enabled
}

/** Que faire sans son mot de passe : l'administrateur en donne un nouveau, ou un lien arrive par e-mail avec le Cloud. */
export function ForgotPassword({ disabled, onUseEmail }: { disabled?: boolean; onUseEmail: () => void }) {
  const [open, setOpen] = React.useState(false)
  const isCloudEnabled = useCloudEnabled(open)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="link" disabled={disabled} className="h-auto min-h-9 px-0">
          Mot de passe oublié&nbsp;?
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Mot de passe oublié" className="w-[336px]">
        <div className="flex gap-3.5">
          <IconBubble icon={KeyRound} tone="ambre" className="size-10" />
          <PopoverHeading
            className="pb-0"
            title="Demandez à votre administrateur"
            hint="Dans Utilisateurs, il peut vous donner un nouveau mot de passe. Vous le changerez à la connexion suivante."
          />
        </div>
        {isCloudEnabled && (
          <>
            <PopoverRule className="mt-3.5" />
            <PopoverChoice
              icon={Mail}
              title="Recevoir un lien par e-mail"
              hint="Si votre compte est aussi ouvert dans le Cloud"
              onClick={() => {
                setOpen(false)
                onUseEmail()
              }}
            />
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** Où sont les données : rassure avant la connexion, sans rien montrer de l'entreprise. */
export function LocalSpace({ className }: { className?: string }) {
  const [open, setOpen] = React.useState(false)
  const isCloudEnabled = useCloudEnabled(open)
  const version = useAppVersion()
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="soft" className={className}>
          <Laptop aria-hidden="true" />
          Espace local
          <ChevronUp aria-hidden="true" className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" aria-label="Espace local" className="w-[348px]">
        <PopoverHeading
          title="Cet ordinateur suffit"
          hint={
            isCloudEnabled
              ? "Vous travaillez sans Internet. La copie Cloud part dès que la connexion revient."
              : "Vous travaillez sans Internet. Vos données sont enregistrées ici."
          }
        />
        <PopoverRow label="Copie dans le Cloud" value={isCloudEnabled === null ? "Vérification…" : isCloudEnabled ? "Activée" : "Désactivée"} />
        {version && <PopoverRow label="Version de Facturier" value={version} />}
      </PopoverContent>
    </Popover>
  )
}
