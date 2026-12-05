"use client"

import { getUsers, updateUser as updateUserService, deleteUser } from "@/app/actions/user.actions"
import * as React from "react"
import {
  UserPlus,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  ArrowUpDown,
} from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { PageHeader } from "@/components/features/common/PageHeader"
import { UserModals } from "./users/UserModals"
import { UserTableRow } from "./users/UserTableRow"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@workspace/ui/components/select"
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
} from "@workspace/ui/components/table"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { toast } from "sonner"
import { useStore } from "@/lib/store"
import { cn } from "@/lib/utils"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { Pagination } from "@workspace/ui/components/pagination-custom"
import { UserResponse } from "@/lib/types/api"
import { Permissions } from "@/lib/permissions"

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

  const [isLoading, setIsLoading] = React.useState(() => {
    if (typeof useStore.getState === "function") {
      const state = useStore.getState()
      return Array.isArray(state?.users) ? state.users.length === 0 : false
    }
    return false
  })
  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  const [roleFilter, setRoleFilter] = React.useState("all")
  const [statusFilter, setStatusFilter] = React.useState("all")
  const [sortBy, setSortBy] = React.useState<"default" | "alpha_asc" | "alpha_desc" | "recent" | "oldest">("default")
  const [currentPage, setCurrentPage] = React.useState(1)
  const itemsPerPage = 9

  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [isStatusModalOpen, setIsStatusModalOpen] = React.useState(false)
  const [isDeleteModalOpen, setIsDeleteModalOpen] = React.useState(false)
  const [isResetModalOpen, setIsResetModalOpen] = React.useState(false)
  const [isPasswordDisplayOpen, setIsPasswordDisplayOpen] = React.useState(false)

  const [selectedUser, setSelectedUser] = React.useState<UserResponse | null>(null)
  const [tempPassword, setTempPassword] = React.useState("")
  const [deleteConfirmName, setDeleteConfirmName] = React.useState("")

  const fetchUsers = React.useCallback(
    async (signal: AbortSignal) => {
      try {
        const res = await getUsers()
        if (!res.success) {
          if (res.error === "Forbidden") {
            toast.error("Accès non autorisé ou session expirée pour les utilisateurs")
          } else {
            toast.error(res.error || "Erreur lors du chargement des utilisateurs")
          }
          return
        }
        if (res.data) setUsers(res.data)
      } catch (err) {
        if (signal.aborted) return
        console.error("[UsersPage] Fetch error:", err)
        toast.error(`Erreur chargement utilisateurs : ${err instanceof Error ? err.message : "Inconnue"}`)
      } finally {
        setIsLoading(false)
      }
    },
    [setUsers]
  )

  React.useEffect(() => {
    const controller = new AbortController()
    if (!Permissions.manageUsers(currentUser?.role)) {
      setIsLoading(false)
    } else {
      void fetchUsers(controller.signal)
    }

    return () => {
      controller.abort()
    }
  }, [currentUser?.id, currentUser?.role, fetchUsers])

  const userCounts = React.useMemo(() => {
    let total = 0
    let admins = 0
    let operators = 0
    let active = 0
    let inactive = 0

    for (const u of users) {
      total++
      if (u.role === "admin") admins++
      else operators++
      if (checkIsActive(u)) active++
      else inactive++
    }
    return { total, admins, operators, active, inactive }
  }, [users])

  const filteredUsers = React.useMemo(() => {
    const q = debouncedSearch.toLowerCase().trim()
    const filtered = users.filter((u) => {
      const matchesSearch =
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.username || "").toLowerCase().includes(q) ||
        (u.phone || "").toLowerCase().includes(q)
      const matchesRole = roleFilter === "all" || u.role === roleFilter
      const isActive = checkIsActive(u)
      const matchesStatus = statusFilter === "all" || (statusFilter === "active" ? isActive : !isActive)
      return matchesSearch && matchesRole && matchesStatus
    })

    if (sortBy === "default") return filtered

    return [...filtered].sort((a, b) => {
      if (sortBy === "alpha_asc") {
        return (a.name || "").localeCompare(b.name || "", "fr", { sensitivity: "base" })
      }
      if (sortBy === "alpha_desc") {
        return (b.name || "").localeCompare(a.name || "", "fr", { sensitivity: "base" })
      }
      const tA = new Date((a as any).createdAt || (a as any).created_at || 0).getTime()
      const tB = new Date((b as any).createdAt || (b as any).created_at || 0).getTime()
      return sortBy === "oldest" ? tA - tB : tB - tA
    })
  }, [users, debouncedSearch, roleFilter, statusFilter, sortBy])

  const totalPages = Math.ceil(filteredUsers.length / itemsPerPage) || 1
  const safePage = Math.min(currentPage, Math.max(1, totalPages))
  const paginatedUsers = filteredUsers.slice(
    (safePage - 1) * itemsPerPage,
    safePage * itemsPerPage
  )

  React.useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(Math.max(1, totalPages));
    }
  }, [currentPage, totalPages])

  React.useEffect(() => {
    setCurrentPage(1)
  }, [searchQuery, roleFilter, statusFilter, sortBy])

  const generatePassword = () => {
    const charset = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*"
    let retVal = ""
    for (let i = 0, n = charset.length; i < 12; ++i) {
      retVal += charset.charAt(Math.floor(Math.random() * n))
    }
    return retVal
  }

  const handleToggleStatus = async () => {
    if (!selectedUser || isSubmitting) return
    setIsSubmitting(true)
    try {
      const currentActive = checkIsActive(selectedUser)
      const newStatus = !currentActive
      const res = await updateUserService(selectedUser.id, {
        name: selectedUser.name,
        email: selectedUser.email,
        role: selectedUser.role,
        is_active: newStatus,
      })
      if (res.success) {
        toast.success(!newStatus ? "Compte désactivé" : "Compte réactivé")
        const updatedUsers = await getUsers()
        if (updatedUsers.success && updatedUsers.data) {
          const user = updatedUsers.data.find((u) => u.id === selectedUser.id)
          if (user) updateUser(selectedUser.id, user)
        }
        setIsStatusModalOpen(false)
      } else {
        toast.error(res.error || "Erreur")
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur réseau")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDeleteUser = async () => {
    if (!selectedUser || isSubmitting) return
    if (deleteConfirmName !== selectedUser.name) {
      toast.error("Le nom saisi ne correspond pas")
      return
    }
    setIsSubmitting(true)
    try {
      const res = await deleteUser(selectedUser.id)
      if (res.success) {
        toast.success("Utilisateur supprimé")
        removeUser(selectedUser.id)
        setIsDeleteModalOpen(false)
        setDeleteConfirmName("")
      } else {
        toast.error(res.error || "Erreur")
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur réseau")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleResetPassword = async () => {
    if (!selectedUser || isSubmitting) return
    const pw = generatePassword()
    setIsSubmitting(true)
    try {
      const res = await updateUserService(selectedUser.id, { password: pw } as any)
      if (res.success) {
        setTempPassword(pw)
        setIsResetModalOpen(false)
        setIsPasswordDisplayOpen(true)
      } else {
        toast.error(res.error || "Erreur")
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur réseau")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="flex flex-col h-full overflow-hidden gap-4">
      <div className="shrink-0 bg-background z-10 space-y-3">
        {!Permissions.manageUsers(currentUser?.role) && (
          <Alert
            variant="default"
            className="bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-900/50"
          >
            <ShieldAlert className="h-4 w-4" />
            <AlertDescription className="font-medium">
              Vous êtes en mode lecture seule (Opérateur). Seul un Administrateur peut modifier ces paramètres.
            </AlertDescription>
          </Alert>
        )}

        <PageHeader
          title="Gestion des Utilisateurs"
          description={`${users.filter((u) => checkIsActive(u)).length} actif(s) — ${users.filter((u) => !checkIsActive(u)).length} inactif(s)`}
          actions={
            <Button
              onClick={onCreateUser}
              disabled={!Permissions.manageUsers(currentUser?.role)}
              variant="primary-shadow"
              className="gap-2 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Ajouter un utilisateur
            </Button>
          }
        />

        {/* Encart synthétique des prérogatives RBAC */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div className="py-2.5 px-3.5 rounded-xl bg-amber-500/5 border border-amber-500/20 flex items-start gap-2.5">
            <div className="w-6 h-6 rounded-lg bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5" />
            </div>
            <div className="text-xs space-y-0.5">
              <p className="font-bold text-foreground">Administrateur (Direction / Gérant)</p>
              <p className="text-muted-foreground leading-snug text-[11px]">
                Accès intégral : Gestion des utilisateurs, Journal d&apos;audit, Paramètres fiscaux/SMTP, Catalogue de services, Suppression de documents et d&apos;écritures comptables.
              </p>
            </div>
          </div>
          <div className="py-2.5 px-3.5 rounded-xl bg-indigo-500/5 border border-indigo-500/20 flex items-start gap-2.5">
            <div className="w-6 h-6 rounded-lg bg-indigo-500/15 text-indigo-600 flex items-center justify-center shrink-0 mt-0.5">
              <UserCheck className="w-3.5 h-3.5" />
            </div>
            <div className="text-xs space-y-0.5">
              <p className="font-bold text-foreground">Opérateur (Commercial / Caissier)</p>
              <p className="text-muted-foreground leading-snug text-[11px]">
                Opérations courantes : Création et suivi des Devis, Factures, Règlements, Avoirs, Clients et mouvements de Stock. Sans droit de suppression comptable ni accès à l&apos;Administration.
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col overflow-hidden pb-1">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 w-full">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Rechercher par nom, email, identifiant ou téléphone..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 bg-slate-50/70 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700 focus:bg-white dark:focus:bg-slate-900 text-foreground h-10 rounded-xl"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Select value={roleFilter} onValueChange={setRoleFilter}>
                  <SelectTrigger className="min-w-[165px] w-full sm:w-[170px] h-10 rounded-xl bg-card border-border text-xs font-medium">
                    <SelectValue placeholder="Rôle" />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    <SelectItem value="all">Tous les rôles ({userCounts.total})</SelectItem>
                    <SelectItem value="admin">Administrateurs ({userCounts.admins})</SelectItem>
                    <SelectItem value="user">Opérateurs ({userCounts.operators})</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="min-w-[165px] w-full sm:w-[170px] h-10 rounded-xl bg-card border-border text-xs font-medium">
                    <SelectValue placeholder="Statut" />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    <SelectItem value="all">Tous les statuts ({userCounts.total})</SelectItem>
                    <SelectItem value="active">Actifs ({userCounts.active})</SelectItem>
                    <SelectItem value="inactive">Inactifs ({userCounts.inactive})</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={sortBy} onValueChange={(v) => setSortBy(v as any)}>
                  <SelectTrigger
                    aria-label="Trier les utilisateurs"
                    className="min-w-[185px] w-full sm:w-[195px] h-10 rounded-xl bg-card border-border text-xs font-medium"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <SelectValue placeholder="Trier par..." />
                    </div>
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    <SelectItem value="default" className="text-xs font-medium">Ordre par défaut</SelectItem>
                    <SelectItem value="alpha_asc" className="text-xs">Alphabétique (A-Z)</SelectItem>
                    <SelectItem value="alpha_desc" className="text-xs">Alphabétique (Z-A)</SelectItem>
                    <SelectItem value="recent" className="text-xs">Plus récents d&apos;abord</SelectItem>
                    <SelectItem value="oldest" className="text-xs">Plus anciens d&apos;abord</SelectItem>
                  </SelectContent>
                </Select>
                {(searchQuery || roleFilter !== "all" || statusFilter !== "all" || sortBy !== "default") && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setSearchQuery("")
                      setRoleFilter("all")
                      setStatusFilter("all")
                      setSortBy("default")
                    }}
                    className="text-muted-foreground h-10 px-2.5 text-xs rounded-xl cursor-pointer"
                  >
                    Réinitialiser
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {isLoading ? (
              <div className="flex flex-col items-center justify-center p-12 text-muted-foreground space-y-4 min-h-[300px]">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
                <p className="text-sm font-medium">Chargement des utilisateurs...</p>
              </div>
            ) : (
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="px-4">Utilisateur</TableHead>
                    <TableHead className="px-4">Rôle</TableHead>
                    <TableHead className="px-4">Statut</TableHead>
                    <TableHead className="px-4">Création</TableHead>
                    <TableHead className="px-4">Dernière connexion</TableHead>
                    <TableHead className="px-4 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-border/50">
                  {paginatedUsers.map((u) => (
                    <UserTableRow
                      key={u.id}
                      user={u}
                      currentUser={currentUser}
                      isActive={checkIsActive(u)}
                      onEditUser={onEditUser}
                      onOpenResetModal={(user) => {
                        setSelectedUser(user)
                        setIsResetModalOpen(true)
                      }}
                      onOpenStatusModal={(user) => {
                        setSelectedUser(user)
                        setIsStatusModalOpen(true)
                      }}
                      onOpenDeleteModal={(user) => {
                        setSelectedUser(user)
                        setIsDeleteModalOpen(true)
                      }}
                    />
                  ))}
                </TableBody>
              </Table>
            )}
          </div>

          <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 shrink-0 flex items-center justify-between">
            <Pagination currentPage={safePage} totalPages={totalPages} onPageChange={setCurrentPage} />
          </div>
        </div>
      </div>

      <UserModals
        selectedUser={selectedUser}
        currentUser={currentUser}
        isSubmitting={isSubmitting}
        isStatusModalOpen={isStatusModalOpen}
        setIsStatusModalOpen={setIsStatusModalOpen}
        handleToggleStatus={handleToggleStatus}
        isDeleteModalOpen={isDeleteModalOpen}
        setIsDeleteModalOpen={setIsDeleteModalOpen}
        deleteConfirmName={deleteConfirmName}
        setDeleteConfirmName={setDeleteConfirmName}
        handleDeleteUser={handleDeleteUser}
        isResetModalOpen={isResetModalOpen}
        setIsResetModalOpen={setIsResetModalOpen}
        handleResetPassword={handleResetPassword}
        isPasswordDisplayOpen={isPasswordDisplayOpen}
        setIsPasswordDisplayOpen={setIsPasswordDisplayOpen}
        tempPassword={tempPassword}
        checkIsActive={checkIsActive}
      />
    </div>
  )
}
