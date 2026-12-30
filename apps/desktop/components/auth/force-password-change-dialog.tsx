"use client"

import * as React from "react"
import { KeyRound, Loader2, LogOut } from "lucide-react"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { Button } from "@workspace/ui/components/button"
import { Dialog, DialogContent } from "@workspace/ui/components/dialog"
import { IconTile } from "@workspace/ui/components/icon-tile"
import { changeOwnPassword } from "@/app/actions/auth.actions"
import { PasswordStrengthIndicator } from "@/components/editor/PasswordStrengthIndicator"
import { DetailsNote, DialogHead, dialogFootClassName } from "@/components/features/common/DetailsDialog"
import { FieldRow, focusFirstInvalid } from "@/components/features/common/FieldRow"
import { PasswordInput } from "@/components/features/common/PasswordInput"
import { signOut } from "@/lib/auth/sign-out"
import { supabaseSession } from "@/lib/auth/supabaseSession"
import { useStore } from "@/lib/store"
import { toast } from "sonner"
import { describeActionError } from "@/lib/utils/action-error"
import { isPasswordAccepted, PASSWORD_REQUIREMENTS } from "@/lib/utils/password"

interface ForcePasswordChangeDialogProps {
  open: boolean
  isMandatory?: boolean
  onOpenChange?: (open: boolean) => void
  onSuccess?: () => void
}

/**
 * Changement du mot de passe. Obligatoire (mot de passe provisoire donné par l'administrateur), la fenêtre ne se ferme ni
 * par Échap ni par un clic à côté : on choisit un mot de passe ou on se déconnecte.
 */
export function ForcePasswordChangeDialog({
  open,
  isMandatory = false,
  onOpenChange,
  onSuccess,
}: ForcePasswordChangeDialogProps) {
  const user = useStore((state) => state.user)
  const setUser = useStore((state) => state.setUser)
  const updateUserInStore = useStore((state) => state.updateUser)

  const [currentPassword, setCurrentPassword] = React.useState("")
  const [newPassword, setNewPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [showErrors, setShowErrors] = React.useState(false)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [isLoggingOut, setIsLoggingOut] = React.useState(false)

  const mismatch = confirmPassword.length > 0 && newPassword !== confirmPassword
  const fieldErrors = {
    current: !isMandatory && !currentPassword.trim() ? "Saisissez votre mot de passe actuel." : null,
    next: isPasswordAccepted(newPassword) ? null : `Il faut ${PASSWORD_REQUIREMENTS}.`,
    confirm: newPassword === confirmPassword ? null : "Les deux mots de passe sont différents.",
  }

  const resetForm = React.useCallback(() => {
    setCurrentPassword("")
    setNewPassword("")
    setConfirmPassword("")
    setError(null)
    setShowErrors(false)
  }, [])

  const close = () => {
    // La fenêtre rouverte plus tard ne doit pas montrer les mots de passe saisis puis abandonnés.
    resetForm()
    onOpenChange?.(false)
  }

  const handleLogout = async () => {
    setIsLoggingOut(true)
    if (!(await signOut())) {
      setIsLoggingOut(false)
      toast.error("La déconnexion n'a pas abouti. Réessayez.")
    }
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting) return
    setError(null)

    if (fieldErrors.current || fieldErrors.next || fieldErrors.confirm) {
      setShowErrors(true)
      focusFirstInvalid(event.currentTarget)
      return
    }

    setIsSubmitting(true)
    try {
      const res = await changeOwnPassword({
        currentPassword: currentPassword.trim() ? currentPassword : undefined,
        newPassword,
      })

      if (!res.success) {
        setError(describeActionError(res, "Le mot de passe n'a pas pu être modifié."))
        return
      }

      // Synchronisation best-effort avec Supabase Auth si une session Cloud est active
      try {
        if (supabaseSession.isAuthenticated) {
          await supabaseSession.client.auth.updateUser({ password: newPassword })
        }
      } catch (cloudErr) {
        console.warn("[ForcePasswordChangeDialog] Mise à jour Cloud différée:", cloudErr)
      }

      if (user) {
        setUser({
          ...user,
          force_password_change: 0,
        })
        updateUserInStore(user.id, { force_password_change: 0 })
      }

      resetForm()
      toast.success("Mot de passe modifié.")
      onSuccess?.()
      if (!isMandatory) {
        onOpenChange?.(false)
      }
    } catch {
      setError("Le mot de passe n'a pas pu être modifié. Réessayez.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isMandatory && !isSubmitting) close()
      }}
    >
      <DialogContent
        className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[480px]"
        showCloseButton={!isMandatory}
        onInteractOutside={(e) => {
          if (isMandatory) e.preventDefault()
        }}
        onEscapeKeyDown={(e) => {
          if (isMandatory) e.preventDefault()
        }}
      >
        <DialogHead
          media={<IconTile icon={KeyRound} className="size-11 rounded-[14px]" />}
          title={isMandatory ? "Choisissez votre mot de passe" : "Changer mon mot de passe"}
          description={isMandatory ? "Obligatoire avant d'utiliser Facturier." : "Il servira dès votre prochaine connexion."}
        />

        <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-6 pt-1 pb-6">
            {isMandatory && (
              <DetailsNote icon={KeyRound} tone="ambre">
                Votre mot de passe actuel est temporaire&nbsp;: il a été attribué par votre administrateur.
              </DetailsNote>
            )}

            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {!isMandatory && (
              <FieldRow id="current-password" label="Mot de passe actuel" required error={showErrors ? fieldErrors.current : null}>
                {(aria) => (
                  <PasswordInput
                    {...aria}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    disabled={isSubmitting}
                  />
                )}
              </FieldRow>
            )}

            <div className="space-y-3">
              <FieldRow id="new-password" label="Nouveau mot de passe" required error={showErrors ? fieldErrors.next : null}>
                {(aria) => (
                  <PasswordInput
                    {...aria}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    disabled={isSubmitting}
                  />
                )}
              </FieldRow>
              <PasswordStrengthIndicator password={newPassword} />
            </div>

            <FieldRow
              id="confirm-password"
              label="Confirmer le nouveau mot de passe"
              required
              error={mismatch || showErrors ? fieldErrors.confirm : null}
            >
              {(aria) => (
                <PasswordInput
                  {...aria}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  disabled={isSubmitting}
                />
              )}
            </FieldRow>
          </div>

          <div className={dialogFootClassName}>
            {isMandatory ? (
              <Button type="button" variant="ghost" onClick={handleLogout} disabled={isSubmitting || isLoggingOut} className="mr-auto">
                <LogOut aria-hidden="true" />
                {isLoggingOut ? "Déconnexion…" : "Se déconnecter"}
              </Button>
            ) : (
              <Button type="button" variant="outline" onClick={close} disabled={isSubmitting}>
                Annuler
              </Button>
            )}
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin motion-reduce:animate-none" />}
              {isSubmitting ? "Enregistrement…" : "Enregistrer le mot de passe"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
