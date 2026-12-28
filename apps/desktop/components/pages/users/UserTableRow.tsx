"use client"

import * as React from "react"
import { MoreVertical, Trash2, Key, Edit2, UserX, UserCheck, ShieldCheck } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@workspace/ui/components/dropdown-menu"
import { ActionsCell, DataTableCell, DataTableRow } from "@workspace/ui/components/data-table"
import { StatusBadge } from "@workspace/ui/components/status-badge"
import { cn, getInitials } from "@/lib/utils"
import { formatTimestamp, formatTimestampDay } from "@/lib/utils/date-time"
import type { UserResponse } from "@/lib/types/api"
import { Permissions } from "@/lib/permissions"
import type { UserDialogKind } from "./UserModals"

interface UserTableRowProps {
  user: UserResponse
  currentUser: { id?: string; role?: string } | null
  isActive: boolean
  onEditUser: (id: string) => void
  onRequest: (kind: UserDialogKind, user: UserResponse) => void
}

export function UserTableRow({ user, currentUser, isActive, onEditUser, onRequest }: UserTableRowProps) {
  const isSelf = user.id === currentUser?.id
  const isAdmin = user.role === "admin"
  const RoleIcon = isAdmin ? ShieldCheck : UserCheck

  return (
    <DataTableRow data-entity-id={user.id}>
      <DataTableCell className="w-full max-w-[320px]">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar className="h-8 w-8 rounded-lg shrink-0">
            <AvatarFallback
              className={cn("rounded-lg text-xs font-semibold", isActive ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}
            >
              {getInitials(user.name, "U")}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="font-medium text-foreground truncate" title={user.name}>
              {user.name}
              {isSelf && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(vous)</span>}
            </p>
            <p className="text-xs text-muted-foreground truncate" title={user.email || user.username}>
              {user.email || user.username}
            </p>
          </div>
        </div>
      </DataTableCell>
      <DataTableCell className="whitespace-nowrap">
        <span className="inline-flex items-center gap-1.5 text-foreground">
          <RoleIcon className={cn("w-4 h-4", isAdmin ? "text-primary" : "text-muted-foreground")} />
          {isAdmin ? "Administrateur" : "Opérateur"}
        </span>
      </DataTableCell>
      <DataTableCell className="whitespace-nowrap">
        <StatusBadge variant={isActive ? "active" : "inactive"} label={isActive ? "Actif" : "Inactif"} />
      </DataTableCell>
      <DataTableCell className="whitespace-nowrap tabular-nums">{formatTimestampDay(user.created_at)}</DataTableCell>
      <DataTableCell className="whitespace-nowrap tabular-nums">{formatTimestamp(user.last_login_at, "Jamais")}</DataTableCell>
      <ActionsCell>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              disabled={!Permissions.manageUsers(currentUser?.role)}
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <MoreVertical className="w-4 h-4" />
              <span className="sr-only">Actions de l&apos;utilisateur {user.name}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60 bg-card border-border shadow-lg p-1.5 rounded-xl">
            <DropdownMenuItem onClick={() => setTimeout(() => onEditUser(user.id), 0)} className="gap-2.5 cursor-pointer">
              <Edit2 className="w-4 h-4 text-muted-foreground" /> Modifier
            </DropdownMenuItem>
            {/* Son propre mot de passe se change depuis le menu du compte, en haut à droite. */}
            {!isSelf && isActive && (
              <DropdownMenuItem onClick={() => setTimeout(() => onRequest("reset", user), 0)} className="gap-2.5 cursor-pointer">
                <Key className="w-4 h-4 text-muted-foreground" /> Réinitialiser le mot de passe
              </DropdownMenuItem>
            )}
            {!isSelf && (
              <>
                <DropdownMenuItem onClick={() => setTimeout(() => onRequest("status", user), 0)} className="gap-2.5 cursor-pointer">
                  {isActive ? <UserX className="w-4 h-4 text-muted-foreground" /> : <UserCheck className="w-4 h-4 text-muted-foreground" />}
                  {isActive ? "Désactiver" : "Réactiver"}
                </DropdownMenuItem>
                <DropdownMenuSeparator className="my-1 bg-border/60" />
                <DropdownMenuItem
                  onClick={() => setTimeout(() => onRequest("delete", user), 0)}
                  className="gap-2.5 cursor-pointer text-destructive focus:text-destructive"
                >
                  <Trash2 className="w-4 h-4 text-destructive" /> Supprimer
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </ActionsCell>
    </DataTableRow>
  )
}
