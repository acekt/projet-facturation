"use client"

import * as React from "react"
import { ArrowDownWideNarrow, Plus, ShieldAlert, Users } from "lucide-react"
import { toast } from "sonner"
import { getUsers, updateUser as updateUserService, deleteUser } from "@/app/actions/user.actions"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { Button } from "@workspace/ui/components/button"
import { ActiveFilterTags, ListFilter, type ListFilterGroup } from "@/components/features/common/ListFilter"
import { FilterSelect, ListEmptyState, ListPanel, ListToolbar } from "@/components/features/common/ListPanel"
import { PageHeader } from "@/components/features/common/PageHeader"
import { PageLoading } from "@/components/features/common/PageLoading"
import { RolesPopover } from "./users/RoleRights"
import { UserModals, type UserDialogKind } from "./users/UserModals"
import { UserPreview } from "./users/UserPreview"
import { UserViews } from "./users/UserViews"
import { useStore } from "@/lib/store"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { useListPage } from "@/lib/hooks/useListPage"
import { Permissions } from "@/lib/permissions"
import type { UserResponse } from "@/lib/types/api"
import { getLocalTodayIso } from "@/lib/utils"
import { describeActionError } from "@/lib/utils/action-error"
import { parseTimestamp } from "@/lib/utils/date-time"
import { ofName } from "@/lib/utils/french"
import { generateTemporaryPassword } from "@/lib/utils/password"
import { compareText, matchesPhone, matchesSearch } from "@/lib/utils/text"
import { buildUserActivity, isUserActive, usersHeadline } from "@/lib/utils/user-activity"

const SORT_OPTIONS = [
  { value: "alpha_asc", label: "De A à Z" },
  { value: "alpha_desc", label: "De Z à A" },
  { value: "recent", label: "Plus récents d'abord" },
  { value: "oldest", label: "Plus anciens d'abord" },
] as const

const createdAt = (user: UserResponse) => parseTimestamp(user.created_at)?.getTime() ?? 0

interface UsersPageProps {
  onCreateUser: () => void
  onEditUser: (id: string) => void
}

export function UsersPage({ onCreateUser, onEditUser }: UsersPageProps) {
  const users = useStore((state) => state.users)
  const invoices = useStore((state) => state.invoices)
  const quotes = useStore((state) => state.quotes)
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

  const year = getLocalTodayIso().slice(0, 4)
  const activity = React.useMemo(() => buildUserActivity(invoices, quotes, year), [invoices, quotes, year])

  // Les compteurs d'un filtre tiennent compte de l'autre : « Désactivés 2 » correspond à ce que l'on verra.
  const { filterGroups, headline } = React.useMemo(() => {
    const isAdmin = (u: UserResponse) => u.role === "admin"
    const inStatus = users.filter((u) => statusFilter === "all" || isUserActive(u) === (statusFilter === "active"))
    const inRole = users.filter((u) => roleFilter === "all" || isAdmin(u) === (roleFilter === "admin"))
    const admins = inStatus.filter(isAdmin).length
    const active = inRole.filter(isUserActive).length
    const activeUsers = users.filter(isUserActive)
    const groups: ListFilterGroup[] = [
      {
        label: "Rôle",
        value: roleFilter,
        neutral: "all",
        options: [
          { value: "all", label: "Tous", count: inStatus.length },
          { value: "admin", label: "Administrateurs", count: admins },
          { value: "user", label: "Opérateurs", count: inStatus.length - admins },
        ],
        onValueChange: setRoleFilter,
      },
      {
        label: "Accès",
        value: statusFilter,
        neutral: "all",
        options: [
          { value: "all", label: "Tous", count: inRole.length },
          { value: "active", label: "Actifs", count: active },
          { value: "inactive", label: "Désactivés", count: inRole.length - active },
        ],
        onValueChange: setStatusFilter,
      },
    ]
    return {
      filterGroups: groups,
      headline: usersHeadline({ active: activeUsers.length, admins: activeUsers.filter(isAdmin).length, inactive: users.length - activeUsers.length }),
    }
  }, [users, roleFilter, statusFilter])

  const filteredUsers = React.useMemo(
    () =>
      users
        .filter(
          (u) =>
            (matchesSearch(debouncedSearch, u.name, u.email, u.username) || matchesPhone(debouncedSearch, u.phone)) &&
            (roleFilter === "all" || (u.role === "admin") === (roleFilter === "admin")) &&
            (statusFilter === "all" || isUserActive(u) === (statusFilter === "active"))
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

  const { bodyRef, visible, chosen, choose, previewRef, isPreviewShown, pagination } = useListPage(
    filteredUsers,
    "table",
    [debouncedSearch, roleFilter, statusFilter, sortBy].join("|")
  )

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
    const nextActive = !isUserActive(user)
    const done = await run(
      () => updateUserService(user.id, { is_active: nextActive }),
      nextActive ? "Le compte n'a pas pu être réactivé." : "Le compte n'a pas pu être désactivé."
    )
    if (done) {
      updateUser(user.id, { is_active: nextActive ? 1 : 0 })
      toast.success(`Compte ${ofName(user.name)} ${nextActive ? "réactivé" : "désactivé"}.`)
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
    if (done) {
      updateUser(user.id, { force_password_change: 1 })
      setIssuedPassword({ userName: user.name, password })
    }
    return done
  }

  if (isLoading) return <PageLoading label="Chargement des utilisateurs…" />

  const handlers = { onEditUser, onRequest: (kind: UserDialogKind, user: UserResponse) => setRequest({ kind, user }) }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <PageHeader
        className="shrink-0"
        title="Utilisateurs"
        illustration="badge"
        description={headline}
        actions={
          <>
            <RolesPopover />
            <Button onClick={onCreateUser} disabled={!canManage}>
              <Plus /> Nouvel utilisateur
            </Button>
          </>
        }
      />

      {!canManage && (
        <Alert variant="warning" className="shrink-0">
          <ShieldAlert />
          <AlertDescription>Vous êtes en mode lecture seule (Opérateur). Seul un administrateur peut gérer les comptes.</AlertDescription>
        </Alert>
      )}

      <ListPanel
        bodyRef={bodyRef}
        toolbar={
          <ListToolbar
            searchPlaceholder="Nom, e-mail ou téléphone"
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            isFiltered={isFiltered}
            onReset={resetFilters}
            tags={<ActiveFilterTags groups={filterGroups} />}
          >
            <ListFilter groups={filterGroups} />
            <FilterSelect label="Trier la liste" icon={ArrowDownWideNarrow} value={sortBy} onValueChange={setSortBy} options={SORT_OPTIONS} />
          </ListToolbar>
        }
        pagination={filteredUsers.length > 0 ? { ...pagination, itemLabel: ["utilisateur", "utilisateurs"] } : undefined}
        aside={
          canManage && chosen ? (
            <UserPreview ref={previewRef} user={chosen} activity={activity.get(chosen.id)} year={year} currentUser={currentUser} {...handlers} />
          ) : undefined
        }
      >
        {filteredUsers.length === 0 ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ListEmptyState
              icon={Users}
              illustration="badge"
              title="Aucun utilisateur"
              isFiltered={isFiltered}
              description="Aucun compte à afficher."
              onReset={resetFilters}
              createLabel="Nouvel utilisateur"
              onCreate={canManage ? onCreateUser : undefined}
            />
          </div>
        ) : (
          <UserViews
            users={visible}
            currentUser={currentUser}
            selectedId={isPreviewShown ? chosen?.id : undefined}
            onOpen={canManage ? (user) => (isPreviewShown ? choose(user.id) : onEditUser(user.id)) : undefined}
            {...handlers}
          />
        )}
      </ListPanel>

      <UserModals
        request={request}
        onClose={() => setRequest(null)}
        isActive={isUserActive}
        onToggleStatus={handleToggleStatus}
        onDelete={handleDeleteUser}
        onResetPassword={handleResetPassword}
        issuedPassword={issuedPassword}
        onIssuedPasswordClose={() => setIssuedPassword(null)}
      />
    </div>
  )
}
