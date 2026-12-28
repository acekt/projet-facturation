"use client"

import * as React from "react"
import { Lock, ShieldAlert, LogOut, Loader2, KeyRound } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@workspace/ui/components/dialog"
import { Button } from "@workspace/ui/components/button"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { changeOwnPassword } from "@/app/actions/auth.actions"
import { signOut } from "@/lib/auth/sign-out"
import { FieldRow } from "@/components/features/common/FieldRow"
import { PasswordInput } from "@/components/features/common/PasswordInput"
import { PasswordStrengthIndicator } from "@/components/editor/PasswordStrengthIndicator"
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
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [isLoggingOut, setIsLoggingOut] = React.useState(false)

  const hasCurrentPassword = isMandatory || currentPassword.trim().length > 0
  const mismatch = confirmPassword.length > 0 && newPassword !== confirmPassword
  const canSubmit = isPasswordAccepted(newPassword) && newPassword === confirmPassword && hasCurrentPassword

  const resetForm = React.useCallback(() => {
    setCurrentPassword("")
    setNewPassword("")
    setConfirmPassword("")
    setError(null)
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return
    setError(null)

    if (!isPasswordAccepted(newPassword)) {
      setError(`Le nouveau mot de passe doit comporter ${PASSWORD_REQUIREMENTS}.`)
      return
    }

    if (newPassword !== confirmPassword) {
      setError("La confirmation du mot de passe ne correspond pas.")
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
        className="bg-card border-border sm:max-w-md"
        showCloseButton={!isMandatory}
        onInteractOutside={(e) => {
          if (isMandatory) e.preventDefault()
        }}
        onEscapeKeyDown={(e) => {
          if (isMandatory) e.preventDefault()
        }}
      >
        <DialogHeader>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-foreground text-lg">
                {isMandatory ? "Choisissez votre mot de passe" : "Changer mon mot de passe"}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                {isMandatory
                  ? "Obligatoire avant d'utiliser Facturier"
                  : "Il servira dès votre prochaine connexion"}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {isMandatory && (
          <Alert className="bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-900/50">
            <ShieldAlert className="h-4 w-4" />
            <AlertDescription className="text-xs leading-relaxed font-medium">
              Votre mot de passe actuel est temporaire : il a été attribué par votre administrateur.
            </AlertDescription>
          </Alert>
        )}

        {error && (
          <Alert variant="destructive" className="py-2.5">
            <AlertDescription className="text-xs font-medium">{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isMandatory && (
            <FieldRow id="current-password" label="Mot de passe actuel" required>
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

          <FieldRow id="new-password" label="Nouveau mot de passe" required>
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

          <FieldRow
            id="confirm-password"
            label="Confirmer le nouveau mot de passe"
            required
            error={mismatch ? "Les deux mots de passe sont différents." : null}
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

          <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2 pt-2">
            {isMandatory ? (
              <Button
                type="button"
                variant="ghost"
                onClick={handleLogout}
                disabled={isSubmitting || isLoggingOut}
                className="text-destructive hover:text-destructive hover:bg-destructive/10 gap-2"
              >
                <LogOut className="w-4 h-4" />
                {isLoggingOut ? "Déconnexion…" : "Se déconnecter"}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={close}
                disabled={isSubmitting}
              >
                Annuler
              </Button>
            )}

            <Button
              type="submit"
              disabled={isSubmitting || !canSubmit}
              className="gap-2 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Enregistrement…
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  Enregistrer le mot de passe
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
