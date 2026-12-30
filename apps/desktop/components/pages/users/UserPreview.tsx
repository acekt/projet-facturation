"use client"

import * as React from "react"
import { Hourglass, KeyRound, Lock, LogIn, Pencil, type LucideIcon } from "lucide-react"
import { InitialsAvatar, type Tone } from "@workspace/ui/components/icon-tile"
import { PreviewPanel } from "@/components/features/common/PreviewPanel"
import type { UserResponse } from "@/lib/types/api"
import { cn, formatNumberOnly } from "@/lib/utils"
import { formatTimestampRelative } from "@/lib/utils/date-time"
import { plural } from "@/lib/utils/french"
import { roleLabel } from "@/lib/utils/role-rights"
import { isUserActive, type UserActivity } from "@/lib/utils/user-activity"
import { UserActionsMenu, type UserHandlers } from "./UserViews"

/** Le badge de la personne, pendu à son cordon. Blanc dans les deux thèmes, comme les documents. */
export function AccessBadge({ name, email, role, isActive }: { name: string; email?: string | null; role: string; isActive: boolean }) {
  return (
    <div className="relative w-full max-w-[268px]">
      <span aria-hidden="true" className="absolute -top-[600px] left-1/2 h-[614px] w-[30px] -translate-x-1/2 bg-[linear-gradient(90deg,#c9d8ff,#f4f7ff_45%,#b4c8ff)] shadow-[0_0_18px_rgba(3,10,40,.35)]" />
      <span aria-hidden="true" className="absolute -top-2.5 left-1/2 z-10 h-7 w-11 -translate-x-1/2 rounded-[9px] bg-linear-to-b from-[#f7f9ff] to-[#a9b8de] shadow-[0_4px_8px_rgba(3,10,40,.35),inset_0_1px_0_#fff]" />
      <div className="relative rounded-[22px] bg-white px-5 pt-8 pb-5 text-center text-[#0b1a47] shadow-[0_2px_4px_rgba(3,10,40,.25),0_30px_50px_-14px_rgba(3,10,40,.75)]">
        <InitialsAvatar name={name} className={cn("size-[clamp(52px,9vh,78px)] rounded-[24px] text-[clamp(18px,3vh,26px)]", !isActive && "opacity-60 grayscale")} />
        <p className="line-clamp-2 pt-3 text-[17px] leading-tight font-bold tracking-[-0.015em]" title={name || undefined}>{name || "Nom à saisir"}</p>
        <p className="pt-1 text-sm font-semibold text-[#1450f5]">{roleLabel(role)}</p>
        <p className="truncate pt-1 text-sm text-[#55648f]" title={email || undefined}>{email || "Adresse e-mail à saisir"}</p>
      </div>
    </div>
  )
}

/** Ce qu'il faut savoir de l'accès de cette personne : dernière connexion, mot de passe à changer, compte coupé. */
export function accessNote(user: UserResponse, now = new Date()): { text: string; tone: Tone; icon: LucideIcon } {
  if (!isUserActive(user)) return { text: "Connexion bloquée. Ses documents et son historique sont conservés.", tone: "neutre", icon: Lock }
  if (!user.last_login_at) return { text: "Aucune connexion pour l'instant\u00a0: l'identifiant et le mot de passe sont à transmettre.", tone: "ambre", icon: Hourglass }
  if (user.force_password_change) return { text: "Un nouveau mot de passe sera demandé à la prochaine connexion.", tone: "ambre", icon: KeyRound }
  const when = formatTimestampRelative(user.last_login_at, now)
  return { text: `Dernière connexion ${/^\d/.test(when) ? `le ${when}` : when}.`, tone: "turquoise", icon: LogIn }
}

interface UserPreviewProps extends UserHandlers {
  user: UserResponse
  activity?: UserActivity
  year: string
  currentUser: { id?: string; role?: string } | null
}

/** Aperçu du compte choisi dans la liste. */
export const UserPreview = React.forwardRef<HTMLElement, UserPreviewProps>(function UserPreview({ user, activity, year, currentUser, ...handlers }, ref) {
  const { invoices, quotes } = activity ?? { invoices: 0, quotes: 0 }
  return (
    <PreviewPanel
      ref={ref}
      label="Aperçu du compte"
      stage={
        <div key={user.id} className="flex w-full animate-in justify-center duration-200 fade-in-0">
          <AccessBadge name={user.name} email={user.email || user.username} role={user.role} isActive={isUserActive(user)} />
        </div>
      }
      stageClassName="items-center px-6 pt-7 pb-5"
      title={`Documents créés en ${year}`}
      subtitle={invoices + quotes > 0 ? `${formatNumberOnly(invoices)} facture${plural(invoices)}, ${formatNumberOnly(quotes)} devis` : "Ni facture ni devis"}
      amount={formatNumberOnly(invoices + quotes)}
      note={accessNote(user)}
      primary={{ label: "Modifier", icon: Pencil, onClick: () => handlers.onEditUser(user.id) }}
      actions={<UserActionsMenu user={user} currentUser={currentUser} look="outline" {...handlers} />}
    />
  )
})
