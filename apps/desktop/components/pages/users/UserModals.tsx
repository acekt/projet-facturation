"use client"

import * as React from "react"
import { Copy, KeyRound } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { toast } from "sonner"
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog"
import { FieldRow } from "@/components/features/common/FieldRow"
import type { UserResponse } from "@/lib/types/api"

export type UserDialogKind = "status" | "delete" | "reset"

interface UserModalsProps {
  /** Action demandée et utilisateur visé ; `null` : aucune fenêtre ouverte. */
  request: { kind: UserDialogKind; user: UserResponse } | null
  onClose: () => void
  isActive: (user: UserResponse) => boolean
  /** Chaque action retourne `false` en cas d'échec : la fenêtre reste ouverte. */
  onToggleStatus: (user: UserResponse) => Promise<boolean>
  onDelete: (user: UserResponse) => Promise<boolean>
  onResetPassword: (user: UserResponse) => Promise<boolean>
  /** Mot de passe temporaire à transmettre, affiché une seule fois. */
  issuedPassword: { userName: string; password: string } | null
  onIssuedPasswordClose: () => void
}

export function UserModals({
  request,
  onClose,
  isActive,
  onToggleStatus,
  onDelete,
  onResetPassword,
  issuedPassword,
  onIssuedPasswordClose,
}: UserModalsProps) {
  // Dernière demande conservée pendant l'animation de fermeture, pour que le texte ne se vide pas à l'écran.
  const [last, setLast] = React.useState(request)
  if (request && request !== last) setLast(request)
  const user = (request ?? last)?.user
  const name = user?.name ?? ""
  const active = user ? isActive(user) : false

  const [typedName, setTypedName] = React.useState("")
  React.useEffect(() => setTypedName(""), [request])

  const handleOpenChange = (open: boolean) => {
    if (!open) onClose()
  }

  const copyPassword = async () => {
    if (!issuedPassword) return
    try {
      await navigator.clipboard.writeText(issuedPassword.password)
      toast.success("Mot de passe copié.")
    } catch {
      toast.error("Copie impossible : sélectionnez le mot de passe et copiez-le à la main.")
    }
  }

  return (
    <>
      <ConfirmDialog
        open={request?.kind === "status"}
        onOpenChange={handleOpenChange}
        title={active ? "Désactiver ce compte ?" : "Réactiver ce compte ?"}
        description={
          active
            ? `${name} ne pourra plus se connecter. Ses documents et son historique sont conservés, et le compte peut être réactivé à tout moment.`
            : `${name} pourra de nouveau se connecter avec son mot de passe habituel.`
        }
        confirmLabel={active ? "Désactiver" : "Réactiver"}
        pendingLabel={active ? "Désactivation…" : "Réactivation…"}
        tone={active ? "destructive" : "default"}
        onConfirm={() => (user ? onToggleStatus(user) : false)}
      />

      <ConfirmDialog
        open={request?.kind === "delete"}
        onOpenChange={handleOpenChange}
        title="Supprimer cet utilisateur ?"
        description={`Le compte de ${name} disparaîtra de la liste et ne pourra plus se connecter. Ses documents et son historique sont conservés.`}
        confirmLabel="Supprimer"
        pendingLabel="Suppression…"
        confirmDisabled={!user || typedName.trim() !== name.trim()}
        onConfirm={() => (user ? onDelete(user) : false)}
      >
        <FieldRow id="delete-user-name" label={<>Saisissez <strong className="text-foreground">{name}</strong> pour confirmer</>}>
          {(aria) => (
            <Input
              {...aria}
              data-testid="delete-input"
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              autoComplete="off"
              className="bg-secondary/50 border-border"
            />
          )}
        </FieldRow>
      </ConfirmDialog>

      <ConfirmDialog
        open={request?.kind === "reset"}
        onOpenChange={handleOpenChange}
        title="Réinitialiser le mot de passe ?"
        description={`Le mot de passe actuel de ${name} ne fonctionnera plus. Un mot de passe temporaire s'affichera pour que vous le transmettiez ; il devra être changé à la prochaine connexion.`}
        confirmLabel="Réinitialiser"
        pendingLabel="Réinitialisation…"
        tone="default"
        onConfirm={() => (user ? onResetPassword(user) : false)}
      />

      <Dialog open={issuedPassword !== null} onOpenChange={(open) => { if (!open) onIssuedPasswordClose() }}>
        <DialogContent className="bg-card border-border sm:max-w-md" onInteractOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-foreground">
              <KeyRound className="w-5 h-5 text-primary" />
              Mot de passe temporaire
            </DialogTitle>
            <DialogDescription>
              Transmettez-le à {issuedPassword?.userName}. Il ne sera plus affiché après la fermeture de cette fenêtre.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-between gap-2 p-3 pl-4 bg-secondary/60 border border-border rounded-xl">
            <code className="font-mono text-lg tracking-wide text-foreground select-all">{issuedPassword?.password}</code>
            <Button type="button" variant="outline" size="sm" onClick={copyPassword} className="gap-2 cursor-pointer">
              <Copy className="w-4 h-4" />
              Copier
            </Button>
          </div>
          <DialogFooter>
            <Button type="button" onClick={onIssuedPasswordClose} className="cursor-pointer">C&apos;est noté</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
