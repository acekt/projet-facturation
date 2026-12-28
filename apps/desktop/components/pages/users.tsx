"use client"

import * as React from "react"
import { ArrowUpDown, Plus, ShieldAlert, ShieldCheck, UserCheck, Users } from "lucide-react"
import { toast } from "sonner"
import { getUsers, updateUser as updateUserService, deleteUser } from "@/app/actions/user.actions"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { Button } from "@workspace/ui/components/button"
import {
  DataTable,
  DataTableBody,
  DataTableHead,
  DataTableHeaderCell,
  DataTableRow,
} from "@workspace/ui/components/data-table"
import { FilterSelect, ListEmptyState, ListPanel, ListToolbar } from "@/components/features/common/ListPanel"
import { PageHeader } from "@/components/features/common/PageHeader"
import { UserModals, type UserDialogKind } from "./users/UserModals"
import { UserTableRow } from "./users/UserTableRow"
import { useStore } from "@/lib/store"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { Permissions } from "@/lib/permissions"
import type { UserResponse } from "@/lib/types/api"
import { describeActionError } from "@/lib/utils/action-error"
import { parseTimestamp } from "@/lib/utils/date-time"
import { generateTemporaryPassword } from "@/lib/utils/password"
import { compareText, matchesPhone, matchesSearch } from "@/lib/utils/text"

const checkIsActive = (u: UserResponse): boolean => {
  if (!u) return false
  if (u.deletedAt && u.deletedAt !== null) return false
  if (
    "isActive" in u &&
    (u as unknown as Record<string, unknown>).isActive !== undefined &&
    (u as unknown as Record<string, unknown>).isActive !== null
  ) {
    const isActive = (u as unknown as Record<string, unknown>).isActive
    return isActive === true || isActive === 1 || isActive === "1" || isActive === "ACTIF"
  }
  if (u.is_active !== undefined && u.is_active !== null) {
    return u.is_active === 1 || u.is_active === (true as unknown as number)
  }
  if (u.role === "admin") return true
  return false
}

const SORT_OPTIONS = [
  { value: "alpha_asc", label: "Alphabétique (A-Z)" },
  { value: "alpha_desc", label: "Alphabétique (Z-A)" },
  { value: "recent", label: "Plus récents d'abord" },
  { value: "oldest", label: "Plus anciens d'abord" },
] as const

const ITEMS_PER_PAGE = 9
const createdAt = (user: UserResponse) => parseTimestamp(user.created_at)?.getTime() ?? 0

interface UsersPageProps {
  onCreateUser: () => void
  onEditUser: (id: string) => void
}

export function UsersPage({ onCreateUser, onEditUser }: UsersPageProps) {
  const users = useStore((state) => state.users)
  const setUsers = useStore((state) => state.setUsers)
  const updateUser = useStore((state) => state.updateUser)
  const removeUser = useStore((state) => state.removeUser)
  const currentUser = useStore((state) => state.user)
  const canManage = Permissions.manageUsers(currentUser?.role)

  const [isLoading, setIsLoading] = React.useState(users.length === 0)
  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  const [roleFilter, setRoleFilter] = React.useState("all")
  const [statusFilter, setStatusFilter] = React.useState("all")
  const [sortBy, setSortBy] = React.useState<string>("alpha_asc")
  const [currentPage, setCurrentPage] = React.useState(1)
  const [request, setRequest] = React.useState<{ kind: UserDialogKind; user: UserResponse } | null>(null)
  const [issuedPassword, setIssuedPassword] = React.useState<{ userName: string; password: string } | null>(null)

  React.useEffect(() => {
    if (!canManage) {
      setIsLoading(false)
      return
    }
    let current = true
    const failure = "La liste des utilisateurs n'a pas pu être chargée."
    getUsers()
      .then((res) => {
        if (!current) return
        if (res.success && res.data) setUsers(res.data)
        else toast.error(describeActionError(res, failure))
      })
      .catch(() => { if (current) toast.error(failure) })
      .finally(() => { if (current) setIsLoading(false) })
    return () => { current = false }
  }, [currentUser?.id, canManage, setUsers])

  // Les compteurs d'un filtre tiennent compte de l'autre : « Inactifs (2) » correspond à ce que l'on verra.
  const { roleOptions, statusOptions, totals } = React.useMemo(() => {
    const isAdmin = (u: UserResponse) => u.role === "admin"
    const inStatus = users.filter((u) => statusFilter === "all" || checkIsActive(u) === (statusFilter === "active"))
    const inRole = users.filter((u) => roleFilter === "all" || isAdmin(u) === (roleFilter === "admin"))
    const admins = inStatus.filter(isAdmin).length
    const active = inRole.filter(checkIsActive).length
    const activeTotal = users.filter(checkIsActive).length
    return {
      roleOptions: [
        { value: "all", label: "Tous les rôles", count: inStatus.length },
        { value: "admin", label: "Administrateurs", count: admins },
        { value: "user", label: "Opérateurs", count: inStatus.length - admins },
      ],
      statusOptions: [
        { value: "all", label: "Tous les statuts", count: inRole.length },
        { value: "active", label: "Actifs", count: active },
        { value: "inactive", label: "Inactifs", count: inRole.length - active },
      ],
      totals: { active: activeTotal, inactive: users.length - activeTotal },
    }
  }, [users, roleFilter, statusFilter])

  const filteredUsers = React.useMemo(
    () =>
      users
        .filter(
          (u) =>
            (matchesSearch(debouncedSearch, u.name, u.email, u.username) || matchesPhone(debouncedSearch, u.phone)) &&
            (roleFilter === "all" || (u.role === "admin") === (roleFilter === "admin")) &&
            (statusFilter === "all" || checkIsActive(u) === (statusFilter === "active"))
        )
        .sort((a, b) => {
          if (sortBy === "recent") return createdAt(b) - createdAt(a)
          if (sortBy === "oldest") return createdAt(a) - createdAt(b)
          return sortBy === "alpha_desc" ? compareText(b.name, a.name) : compareText(a.name, b.name)
        }),
    [users, debouncedSearch, roleFilter, statusFilter, sortBy]
  )

  const isFiltered = searchQuery.trim() !== "" || roleFilter !== "all" || statusFilter !== "all"
  const resetFilters = () => {
    setSearchQuery("")
    setRoleFilter("all")
    setStatusFilter("all")
  }

  React.useEffect(() => { setCurrentPage(1) }, [debouncedSearch, roleFilter, statusFilter, sortBy])
  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / ITEMS_PER_PAGE))
  const safePage = Math.min(currentPage, totalPages)
  const paginatedUsers = filteredUsers.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE)

  /** Exécute une action serveur ; en cas d'échec, l'explique et retourne `false`. */
  const run = async (action: () => Promise<{ success: boolean; error?: string; details?: unknown }>, failure: string) => {
    try {
      const res = await action()
      if (!res.success) toast.error(describeActionError(res, failure))
      return res.success
    } catch {
      toast.error(failure)
      return false
    }
  }

  const handleToggleStatus = async (user: UserResponse) => {
    const nextActive = !checkIsActive(user)
    const done = await run(
      () => updateUserService(user.id, { is_active: nextActive }),
      nextActive ? "Le compte n'a pas pu être réactivé." : "Le compte n'a pas pu être désactivé."
    )
    if (done) {
      updateUser(user.id, { is_active: nextActive ? 1 : 0 })
      toast.success(nextActive ? `Compte de ${user.name} réactivé.` : `Compte de ${user.name} désactivé.`)
    }
    return done
  }

  const handleDeleteUser = async (user: UserResponse) => {
    const done = await run(() => deleteUser(user.id), "L'utilisateur n'a pas pu être supprimé.")
    if (done) {
      removeUser(user.id)
      toast.success(`Utilisateur ${user.name} supprimé.`)
    }
    return done
  }

  const handleResetPassword = async (user: UserResponse) => {
    const password = generateTemporaryPassword()
    const done = await run(
      () => updateUserService(user.id, { password, force_password_change: true }),
      "Le mot de passe n'a pas pu être réinitialisé."
    )
    if (done) setIssuedPassword({ userName: user.name, password })
    return done
  }

  return (
    <div className="flex flex-col h-full overflow-hidden gap-4">
      <div className="shrink-0 bg-background z-10 space-y-3">
        {!canManage && (
          <Alert
            variant="default"
            className="bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-900/50"
          >
            <ShieldAlert className="h-4 w-4" />
            <AlertDescription className="font-medium">
              Vous êtes en mode lecture seule (Opérateur). Seul un administrateur peut gérer les comptes.
            </AlertDescription>
          </Alert>
        )}

        <PageHeader
          title="Utilisateurs"
          description={
            `${totals.active} compte${totals.active > 1 ? "s" : ""} actif${totals.active > 1 ? "s" : ""}` +
            (totals.inactive > 0 ? `, ${totals.inactive} inactif${totals.inactive > 1 ? "s" : ""}` : "")
          }
          actions={
            <Button onClick={onCreateUser} disabled={!canManage} className="gap-2 cursor-pointer">
              <Plus className="w-4 h-4" />
              Nouvel utilisateur
            </Button>
          }
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <RoleSummary icon={ShieldCheck} title="Administrateur">
            Accès complet : utilisateurs, paramètres, catalogue, journal d&apos;audit, annulations et suppressions.
          </RoleSummary>
          <RoleSummary icon={UserCheck} title="Opérateur">
            Devis, factures, règlements, avoirs, clients, stock et livre des comptes. Ne modifie que ses propres documents.
          </RoleSummary>
        </div>
      </div>

      <ListPanel
        toolbar={
          <ListToolbar
            searchPlaceholder="Rechercher (nom, e-mail, téléphone)..."
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            isFiltered={isFiltered}
            onReset={resetFilters}
          >
            <FilterSelect label="Filtrer par rôle" value={roleFilter} onValueChange={setRoleFilter} options={roleOptions} className="w-[185px]" />
            <FilterSelect label="Filtrer par statut" value={statusFilter} onValueChange={setStatusFilter} options={statusOptions} className="w-[185px]" />
            <FilterSelect label="Trier la liste" value={sortBy} onValueChange={setSortBy} options={SORT_OPTIONS} icon={ArrowUpDown} className="w-[185px]" />
          </ListToolbar>
        }
        pagination={
          filteredUsers.length > 0
            ? {
                currentPage: safePage,
                totalPages,
                onPageChange: setCurrentPage,
                totalItems: filteredUsers.length,
                itemLabel: ["utilisateur", "utilisateurs"],
              }
            : undefined
        }
      >
        {isLoading ? (
          <div role="status" className="flex flex-col items-center justify-center p-12 text-muted-foreground gap-4 min-h-[300px]">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
            <p className="text-sm font-medium">Chargement des utilisateurs…</p>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="flex-1 min-h-0 overflow-y-auto">
            <ListEmptyState
              icon={Users}
              title="Aucun utilisateur"
              isFiltered={isFiltered}
              description="Aucun compte à afficher."
              onReset={resetFilters}
              createLabel="Nouvel utilisateur"
              onCreate={canManage ? onCreateUser : undefined}
            />
          </div>
        ) : (
          <DataTable>
            <DataTableHead>
              <DataTableRow>
                <DataTableHeaderCell>Utilisateur</DataTableHeaderCell>
                <DataTableHeaderCell>Rôle</DataTableHeaderCell>
                <DataTableHeaderCell>Statut</DataTableHeaderCell>
                <DataTableHeaderCell>Création</DataTableHeaderCell>
                <DataTableHeaderCell>Dernière connexion</DataTableHeaderCell>
                <DataTableHeaderCell align="right" stickyEnd>Actions</DataTableHeaderCell>
              </DataTableRow>
            </DataTableHead>
            <DataTableBody>
              {paginatedUsers.map((u) => (
                <UserTableRow
                  key={u.id}
                  user={u}
                  currentUser={currentUser}
                  isActive={checkIsActive(u)}
                  onEditUser={onEditUser}
                  onRequest={(kind, user) => setRequest({ kind, user })}
                />
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </ListPanel>

      <UserModals
        request={request}
        onClose={() => setRequest(null)}
        isActive={checkIsActive}
        onToggleStatus={handleToggleStatus}
        onDelete={handleDeleteUser}
        onResetPassword={handleResetPassword}
        issuedPassword={issuedPassword}
        onIssuedPasswordClose={() => setIssuedPassword(null)}
      />
    </div>
  )
}

function RoleSummary({ icon: Icon, title, children }: { icon: React.ComponentType<{ className?: string }>; title: string; children: React.ReactNode }) {
  return (
    <div className="py-2.5 px-3.5 rounded-xl bg-card border border-border flex items-start gap-2.5">
      <Icon className="w-4 h-4 mt-0.5 text-primary shrink-0" />
      <div className="text-xs space-y-0.5">
        <p className="font-semibold text-foreground">{title}</p>
        <p className="text-muted-foreground leading-snug">{children}</p>
      </div>
    </div>
  )
}
