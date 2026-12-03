"use client"

import * as React from "react"
import { Plus, DownloadCloud, Filter, ArrowUpDown, RotateCcw, Search } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { ViewFormatSelector } from "@workspace/ui/components/view-format-selector"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { useStore, type Client } from "@/lib/store"
import { useShallow } from "zustand/react/shallow"
import { toast } from "sonner"
import { formatCurrency, cn } from "@/lib/utils"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { Pagination } from "@workspace/ui/components/pagination-custom"
import { createClient, updateClient as updateClientAction, deleteClient } from "@/app/actions/client.actions"
import { PageHeader } from "@/components/features/common/PageHeader"
import { SearchBar } from "@workspace/ui/components/search-bar"
import { ClientFormDialog, type ClientFormData } from "./clients/ClientFormDialog"
import { ClientDeleteDialog } from "./clients/ClientDeleteDialog"
import { ClientDetailsDialog } from "./clients/ClientDetailsDialog"
import { ClientViews } from "./clients/ClientViews"
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal"
import { useCommandFilter } from "@/lib/command-navigation"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { useRevealCreated } from "@/hooks/use-reveal-created"

const INITIAL_CLIENT_FORM: ClientFormData = {
  name: "",
  email: "",
  phone: "",
  address: "",
  nif: "",
  rccm: "",
  status: "active",
}

const PHONE_REGEX = /^(\+?[0-9\s-]{6,25})$/
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validateClientInput(data: ClientFormData): string | null {
  if (!data.name.trim()) {
    return "Le nom complet ou la raison sociale est requis."
  }
  if (!data.phone || !data.phone.trim()) {
    return "Le numéro de téléphone est requis."
  }
  if (!PHONE_REGEX.test(data.phone.trim())) {
    return "Format de téléphone invalide (ex: +241 01 02 03 04 ou 074000000)."
  }
  if (data.email && data.email.trim() !== "" && !EMAIL_REGEX.test(data.email.trim())) {
    return "L'adresse email est invalide."
  }
  return null
}

export function ClientsPage() {
  const {
    clients,
    addClient,
    removeClient,
    updateClient,
    invoices,
    payments,
    creditNotes,
    user,
    viewFormat,
    isDataLoaded,
  } = useStore(
    useShallow((state) => ({
      clients: state.clients,
      addClient: state.addClient,
      removeClient: state.removeClient,
      updateClient: state.updateClient,
      invoices: state.invoices,
      payments: state.payments,
      creditNotes: state.creditNotes,
      user: state.user,
      viewFormat: state.viewFormat,
      isDataLoaded: state.isDataLoaded,
    }))
  )

  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  useCommandFilter("clients", setSearchQuery)
  const [statusFilter, setStatusFilter] = React.useState<"all" | "active" | "inactive">("all")
  const [sortBy, setSortBy] = React.useState<"default" | "alpha_asc" | "alpha_desc" | "recent" | "oldest">("default")
  const [currentPage, setCurrentPage] = React.useState(1)
  const currentFormat = viewFormat.clients || "table"
  const itemsPerPage = 9

  const [isAddDialogOpen, setIsAddDialogOpen] = React.useState(false)
  const [isEditDialogOpen, setIsEditDialogOpen] = React.useState(false)
  const [editingClient, setEditingClient] = React.useState<Client | null>(null)
  const [selectedClient, setSelectedClient] = React.useState<Client | null>(null)
  const [isDetailsDialogOpen, setIsDetailsDialogOpen] = React.useState(false)
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)
  const [successModalOpen, setSuccessModalOpen] = React.useState(false)
  const [clientToDeleteId, setClientToDeleteId] = React.useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [successModalData, setSuccessModalData] = React.useState<import("@/lib/store").Client | null>(null)

  const [newClient, setNewClient] = React.useState<ClientFormData>(INITIAL_CLIENT_FORM)
  const [editFormData, setEditFormData] = React.useState<ClientFormData>(INITIAL_CLIENT_FORM)

  const clientCounts = React.useMemo(() => {
    let active = 0
    let inactive = 0
    for (const c of clients) {
      if (c.deletedAt) continue
      if (c.status === "inactive") inactive++
      else active++
    }
    return { total: active + inactive, active, inactive }
  }, [clients])

  const filteredClients = React.useMemo(() => {
    const q = debouncedSearch.toLowerCase().trim()
    const filtered = clients.filter((client) => {
      if (client.deletedAt) return false
      const isInactive = client.status === "inactive"
      if (statusFilter === "active" && isInactive) return false
      if (statusFilter === "inactive" && !isInactive) return false
      if (!q) return true
      return (
        client.name.toLowerCase().includes(q) ||
        (client.email || "").toLowerCase().includes(q) ||
        (client.phone || "").toLowerCase().includes(q) ||
        (client.nif || "").toLowerCase().includes(q) ||
        (client.rccm || "").toLowerCase().includes(q) ||
        (client.address || "").toLowerCase().includes(q)
      )
    })

    if (sortBy === "default") return filtered

    return [...filtered].sort((a, b) => {
      if (sortBy === "alpha_asc") {
        return (a.name || "").localeCompare(b.name || "", "fr", { sensitivity: "base" })
      }
      if (sortBy === "alpha_desc") {
        return (b.name || "").localeCompare(a.name || "", "fr", { sensitivity: "base" })
      }
      const tA = new Date(a.createdAt || 0).getTime()
      const tB = new Date(b.createdAt || 0).getTime()
      return sortBy === "oldest" ? tA - tB : tB - tA
    })
  }, [clients, debouncedSearch, statusFilter, sortBy])

  const totalPages = Math.ceil(filteredClients.length / itemsPerPage) || 1
  const safePage = Math.min(currentPage, Math.max(1, totalPages))
  const paginatedClients = filteredClients.slice(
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
  }, [searchQuery])

  // M08-024 : après création, afficher la page qui contient le nouveau client.
  const revealCreated = useRevealCreated(filteredClients, itemsPerPage, setCurrentPage, debouncedSearch === searchQuery)

  const handleOpenEdit = (client: Client) => {
    const rawStatus = String(client.status || "").trim().toLowerCase()
    const normalizedStatus: "active" | "inactive" =
      rawStatus === "inactive" || rawStatus === "inactif" || (client as any).isActive === false
        ? "inactive"
        : "active"

    setEditingClient(client)
    setEditFormData({
      name: client.name || "",
      email: client.email || "",
      phone: client.phone || "",
      address: client.address || "",
      nif: client.nif || "",
      rccm: client.rccm || "",
      status: normalizedStatus,
    })
    setIsEditDialogOpen(true)
  }

  const handleOpenDetails = (client: Client) => {
    setSelectedClient(client)
    setIsDetailsDialogOpen(true)
  }

  const handleAddClient = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return

    const validationError = validateClientInput(newClient)
    if (validationError) {
      toast.error(validationError)
      return
    }

    const clientToCreate: import("@/lib/types/api").ClientCreateRequest = {
      name: newClient.name.trim(),
      email: newClient.email && newClient.email.trim() !== "" ? newClient.email.trim() : null,
      phone: newClient.phone.trim(),
      address: newClient.address?.trim() || null,
      nif: newClient.nif?.trim() || null,
      rccm: newClient.rccm?.trim() || null,
      status: (newClient.status as "active" | "inactive") || "active",
    }

    setIsSubmitting(true)
    try {
      const response = await createClient(clientToCreate)
      if (!response.success) {
        throw new Error(response.error)
      }

      addClient(response.data)
      // M08-024 : lever ce qui masquerait le nouveau client, puis afficher sa page.
      if (searchQuery.trim() !== "") setSearchQuery("")
      const createdStatus = response.data.status === "inactive" ? "inactive" : "active"
      if (statusFilter !== "all" && statusFilter !== createdStatus) setStatusFilter("all")
      revealCreated(response.data.id)
      setIsAddDialogOpen(false)
      setNewClient(INITIAL_CLIENT_FORM)
      setSuccessModalData(response.data)
      setSuccessModalOpen(true)
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Erreur inconnue"
      toast.error(`Échec de l'ajout : ${msg}`)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleEditClient = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingClient || isSubmitting) return

    const validationError = validateClientInput(editFormData)
    if (validationError) {
      toast.error(validationError)
      return
    }

    const originalClient = clients.find((c) => c.id === editingClient.id)
    const clientToSave: Client = {
      ...editingClient,
      name: editFormData.name.trim(),
      email: editFormData.email && editFormData.email.trim() !== "" ? editFormData.email.trim() : null,
      phone: editFormData.phone.trim(),
      address: editFormData.address?.trim() || null,
      nif: editFormData.nif?.trim() || null,
      rccm: editFormData.rccm?.trim() || null,
      status: editFormData.status || "active",
    }

    setIsSubmitting(true)
    try {
      const response = await updateClientAction(clientToSave.id, clientToSave)
      if (!response.success) {
        throw new Error(response.error)
      }

      updateClient(clientToSave.id, response.data)
      if (selectedClient?.id === clientToSave.id) {
        setSelectedClient(response.data)
      }
      setIsEditDialogOpen(false)
      setEditingClient(null)
      toast.success("Client mis à jour avec succès")
    } catch (error) {
      if (originalClient) updateClient(clientToSave.id, originalClient)
      const msg = error instanceof Error ? error.message : "Erreur inconnue"
      toast.error(`Échec de la modification : ${msg}`)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (isSubmitting) return

    const clientToRestore = clients.find((c) => c.id === id)
    removeClient(id)
    toast.success("Client supprimé avec succès")
    setClientToDeleteId(null)

    setIsSubmitting(true)
    try {
      const response = await deleteClient(id)
      if (!response.success) {
        throw new Error(response.error)
      }
    } catch (error) {
      if (clientToRestore) addClient(clientToRestore)
      const msg = error instanceof Error ? error.message : "Erreur inconnue"
      toast.error(`Échec de la suppression : ${msg}. Restauration effectuée.`)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleToggleStatus = async (client: Client) => {
    if (isSubmitting) return
    const nextStatus = client.status === "inactive" ? "active" : "inactive"
    const updatedClient: Client = { ...client, status: nextStatus }
    updateClient(client.id, updatedClient)

    try {
      const response = await updateClientAction(client.id, updatedClient)
      if (!response.success) {
        throw new Error(response.error)
      }
      updateClient(client.id, response.data)
      toast.success(
        nextStatus === "inactive"
          ? `Client « ${client.name} » passé en statut Inactif.`
          : `Client « ${client.name} » réactivé avec succès.`
      )
    } catch (error) {
      updateClient(client.id, client)
      const msg = error instanceof Error ? error.message : "Erreur inconnue"
      toast.error(`Échec du changement de statut : ${msg}`)
    }
  }

  return (
    <>
      {!isDataLoaded ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-muted-foreground font-medium">Chargement des clients...</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col h-full overflow-hidden gap-4">
          <div className="shrink-0 bg-background z-10">
            <PageHeader
              title="Clients"
              description="Gérez votre base de clients et leurs coordonnées"
              actions={
                <>
                  <Button
                    variant="outline"
                    onClick={() => setIsExportModalOpen(true)}
                    className="gap-2 hidden sm:flex cursor-pointer"
                  >
                    <DownloadCloud className="w-4 h-4" /> Export Excel
                  </Button>
                  <Button
                    variant="primary-shadow"
                    className="gap-2 cursor-pointer"
                    onClick={() => {
                      setNewClient(INITIAL_CLIENT_FORM)
                      setIsAddDialogOpen(true)
                    }}
                  >
                    <Plus className="w-4 h-4" />
                    Nouveau client
                  </Button>
                </>
              }
            />
          </div>

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden pb-1">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col flex-1 min-h-0 overflow-hidden">
              <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
                <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 w-full">
                  <div className="relative flex-1 min-w-[240px]">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      placeholder="Rechercher par raison sociale, NIF, RCCM, téléphone..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9 bg-slate-50/70 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700 focus:bg-white dark:focus:bg-slate-900 text-foreground h-10 rounded-xl"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <Select
                      value={statusFilter}
                      onValueChange={(value) => {
                        setStatusFilter(value as "all" | "active" | "inactive")
                        setCurrentPage(1)
                      }}
                    >
                      <SelectTrigger
                        aria-label="Filtrer par statut"
                        className="w-full sm:w-[175px] h-10 rounded-xl bg-card border-border text-xs font-medium"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Filter className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          <SelectValue placeholder="Tous les statuts" />
                        </div>
                      </SelectTrigger>
                      <SelectContent className="bg-card border-border">
                        <SelectItem value="all" className="text-xs font-medium">
                          Tous ({clientCounts.total})
                        </SelectItem>
                        <SelectItem value="active" className="text-xs">
                          Actifs ({clientCounts.active})
                        </SelectItem>
                        <SelectItem value="inactive" className="text-xs">
                          Inactifs ({clientCounts.inactive})
                        </SelectItem>
                      </SelectContent>
                    </Select>

                    <Select
                      value={sortBy}
                      onValueChange={(value) => {
                        setSortBy(value as "default" | "alpha_asc" | "alpha_desc" | "recent" | "oldest")
                        setCurrentPage(1)
                      }}
                    >
                      <SelectTrigger
                        aria-label="Trier les clients"
                        className="w-full sm:w-[170px] h-10 rounded-xl bg-card border-border text-xs font-medium"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          <SelectValue placeholder="Trier par..." />
                        </div>
                      </SelectTrigger>
                      <SelectContent className="bg-card border-border">
                        <SelectItem value="default" className="text-xs font-medium">
                          Ordre par défaut
                        </SelectItem>
                        <SelectItem value="alpha_asc" className="text-xs">
                          Alphabétique (A-Z)
                        </SelectItem>
                        <SelectItem value="alpha_desc" className="text-xs">
                          Alphabétique (Z-A)
                        </SelectItem>
                        <SelectItem value="recent" className="text-xs">
                          Plus récents d&apos;abord
                        </SelectItem>
                        <SelectItem value="oldest" className="text-xs">
                          Plus anciens d&apos;abord
                        </SelectItem>
                      </SelectContent>
                    </Select>

                    {(searchQuery || statusFilter !== "all" || sortBy !== "default") && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSearchQuery("")
                          setStatusFilter("all")
                          setSortBy("default")
                          setCurrentPage(1)
                        }}
                        className="h-10 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1.5 cursor-pointer rounded-xl"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Réinitialiser
                      </Button>
                    )}

                    <div className="text-xs text-muted-foreground whitespace-nowrap font-medium hidden lg:block">
                      {filteredClients.length} client(s)
                    </div>

                    <ViewFormatSelector
                      currentFormat={viewFormat.clients || "table"}
                      onFormatChange={(format) => useStore.getState().setViewFormat("clients", format)}
                    />
                  </div>
                </div>
              </div>

              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <ClientViews
                  clients={paginatedClients}
                  viewFormat={viewFormat.clients || "table"}
                  invoices={invoices}
                  user={user}
                  searchQuery={searchQuery}
                  onViewDetails={handleOpenDetails}
                  onEdit={handleOpenEdit}
                  onToggleStatus={handleToggleStatus}
                  onDelete={(id) => setClientToDeleteId(id)}
                  onOpenAdd={() => {
                    setNewClient(INITIAL_CLIENT_FORM)
                    setIsAddDialogOpen(true)
                  }}
                />
              </div>

              <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 shrink-0 flex items-center justify-between">
                <Pagination
                  currentPage={safePage}
                  totalPages={totalPages}
                  onPageChange={setCurrentPage}
                />
              </div>
            </div>
          </div>

          <ClientFormDialog
            mode="add"
            isOpen={isAddDialogOpen}
            onOpenChange={setIsAddDialogOpen}
            data={newClient}
            onChange={setNewClient}
            onSubmit={handleAddClient}
            isSubmitting={isSubmitting}
          />

          <ClientFormDialog
            key={editingClient?.id || "edit-client"}
            mode="edit"
            isOpen={isEditDialogOpen}
            onOpenChange={(open) => {
              setIsEditDialogOpen(open)
              if (!open) setEditingClient(null)
            }}
            data={editFormData}
            onChange={setEditFormData}
            onSubmit={handleEditClient}
            isSubmitting={isSubmitting}
          />

          <ClientDeleteDialog
            clientId={clientToDeleteId}
            onOpenChange={(open) => !open && setClientToDeleteId(null)}
            onConfirm={handleDelete}
            isSubmitting={isSubmitting}
          />

          <ClientDetailsDialog
            isOpen={isDetailsDialogOpen}
            onOpenChange={setIsDetailsDialogOpen}
            client={selectedClient}
            invoices={invoices}
            payments={payments}
            creditNotes={creditNotes}
            user={user}
            onEdit={(client) => {
              setIsDetailsDialogOpen(false)
              handleOpenEdit(client)
            }}
          />

          <CreationSuccessModal
            isOpen={successModalOpen}
            onOpenChange={setSuccessModalOpen}
            title="Client créé avec succès"
            subtitle={`La fiche de ${successModalData?.name || "ce client"} a été enregistrée avec succès.`}
            details={[
              { label: "Nom du client", value: successModalData?.name || "—" },
              { label: "Email", value: successModalData?.email || "—" },
              { label: "Téléphone", value: successModalData?.phone || "—" },
            ]}
            onClose={() => {
              setSuccessModalOpen(false)
              setSuccessModalData(null)
            }}
          />

          <DataExportModal
            open={isExportModalOpen}
            onOpenChange={setIsExportModalOpen}
            defaultScope="clients"
            initialEntity="clients"
          />
        </div>
      )}
    </>
  )
}
