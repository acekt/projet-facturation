"use client"

import * as React from "react"
import { KeyRound, MoreHorizontal, Pencil, ShieldCheck, Trash2, UserCheck, UserRound, UserX } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import {
  ActionsCell,
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeaderCell,
  DataTableRow,
} from "@workspace/ui/components/data-table"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import { InitialsAvatar } from "@workspace/ui/components/icon-tile"
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row"
import { StatusBadge } from "@workspace/ui/components/status-badge"
import { Permissions } from "@/lib/permissions"
import type { UserResponse } from "@/lib/types/api"
import { cn } from "@/lib/utils"
import { formatTimestamp, formatTimestampRelative } from "@/lib/utils/date-time"
import { capitalize } from "@/lib/utils/french"
import { roleLabel } from "@/lib/utils/role-rights"
import { isUserActive } from "@/lib/utils/user-activity"
import type { UserDialogKind } from "./UserModals"

type CurrentUser = { id?: string; role?: string } | null

/** Actions proposées sur un compte, communes à la liste et à l'aperçu. */
export interface UserHandlers {
  onEditUser: (id: string) => void
  onRequest: (kind: UserDialogKind, user: UserResponse) => void
}

/** Menu « … » d'un compte. Chaque action part après la fermeture du menu, sinon la fenêtre ouverte perd le focus. */
export function UserActionsMenu({ user, currentUser, onEditUser, onRequest, look = "ghost" }: UserHandlers & { user: UserResponse; currentUser: CurrentUser; look?: "ghost" | "outline" }) {
  const isSelf = user.id === currentUser?.id
  const isActive = isUserActive(user)
  const after = (action: () => void) => () => setTimeout(action, 0)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          disabled={!Permissions.manageUsers(currentUser?.role)}
          variant={look}
          size={look === "ghost" ? "icon-sm" : "icon"}
          className={look === "ghost" ? "text-muted-foreground" : undefined}
        >
          <MoreHorizontal />
          <span className="sr-only">Actions de l&apos;utilisateur {user.name}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem onClick={after(() => onEditUser(user.id))}>
          <Pencil /> Modifier
        </DropdownMenuItem>
        {/* Son propre mot de passe se change depuis le menu du compte, en haut à droite. */}
        {!isSelf && isActive && (
          <DropdownMenuItem onClick={after(() => onRequest("reset", user))}>
            <KeyRound /> Réinitialiser le mot de passe
          </DropdownMenuItem>
        )}
        {!isSelf && (
          <>
            <DropdownMenuItem onClick={after(() => onRequest("status", user))}>
              {isActive ? <UserX /> : <UserCheck />}
              {isActive ? "Désactiver" : "Réactiver"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={after(() => onRequest("delete", user))}>
              <Trash2 /> Supprimer
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

interface UserViewsProps extends UserHandlers {
  users: UserResponse[]
  currentUser: CurrentUser
  /** Compte montré dans l'aperçu voisin. */
  selectedId?: string
  /** Clic sur une ligne : l'aperçu s'il est affiché, sinon la fiche du compte. */
  onOpen?: (user: UserResponse) => void
}

export function UserViews({ users, currentUser, selectedId, onOpen, ...handlers }: UserViewsProps) {
  const now = new Date()
  return (
    <DataTable variant="list" aria-label="Utilisateurs">
      <DataTableHead>
        <DataTableRow>
          <DataTableHeaderCell>Utilisateur</DataTableHeaderCell>
          <DataTableHeaderCell className="@max-[479px]/tableau:hidden">Rôle</DataTableHeaderCell>
          <DataTableHeaderCell className="@max-[699px]/tableau:hidden">Dernière connexion</DataTableHeaderCell>
          <DataTableHeaderCell>Accès</DataTableHeaderCell>
          <DataTableHeaderCell className="w-px @min-[940px]/liste:hidden"><span className="sr-only">Actions</span></DataTableHeaderCell>
        </DataTableRow>
      </DataTableHead>
      <DataTableBody onKeyDown={moveBetweenRows}>
        {users.map((user) => {
          const isActive = isUserActive(user)
          const isAdmin = user.role === "admin"
          const RoleIcon = isAdmin ? ShieldCheck : UserRound
          return (
            <DataTableRow key={user.id} data-entity-id={user.id} selected={user.id === selectedId}>
              <LeadCell
                media={<InitialsAvatar name={user.name} className={cn("size-10", !isActive && "opacity-60 grayscale")} />}
                title={
                  <>
                    {user.name}
                    {user.id === currentUser?.id && <span className="font-normal text-muted-foreground"> (vous)</span>}
                  </>
                }
                titleText={user.name}
                subtitle={user.email || user.username}
                selected={user.id === selectedId}
                onOpen={onOpen ? () => onOpen(user) : undefined}
              />
              <DataTableCell className="py-2 whitespace-nowrap @max-[479px]/tableau:hidden">
                <span className="flex items-center gap-1.5">
                  <RoleIcon aria-hidden="true" className={cn("size-[17px]", isAdmin ? "text-primary" : "text-muted-foreground")} />
                  {roleLabel(user.role)}
                </span>
              </DataTableCell>
              <DataTableCell className="py-2 whitespace-nowrap text-muted-foreground tabular-nums @max-[699px]/tableau:hidden" title={formatTimestamp(user.last_login_at, "")}>
                {capitalize(formatTimestampRelative(user.last_login_at, now, "jamais"))}
              </DataTableCell>
              <DataTableCell data-end="" className="w-px py-2">
                <StatusBadge variant={isActive ? "active" : "inactive"} label={isActive ? "Actif" : "Désactivé"} />
              </DataTableCell>
              <ActionsCell className="@min-[940px]/liste:hidden">
                <UserActionsMenu user={user} currentUser={currentUser} {...handlers} />
              </ActionsCell>
            </DataTableRow>
          )
        })}
      </DataTableBody>
    </DataTable>
  )
}
