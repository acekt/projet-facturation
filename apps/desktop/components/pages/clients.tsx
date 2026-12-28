"use client"

import * as React from "react"
import { ArrowUpDown, DownloadCloud, Plus } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { useStore, type Client } from "@/lib/store"
import { useShallow } from "zustand/react/shallow"
import { toast } from "sonner"
import { formatCurrency } from "@/lib/utils"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { createClient, updateClient as updateClientAction, deleteClient } from "@/app/actions/client.actions"
import { PageHeader } from "@/components/features/common/PageHeader"
import { FilterSelect, ListPanel, ListToolbar } from "@/components/features/common/ListPanel"
import { ClientFormDialog, EMPTY_CLIENT_FORM, toClientPayload, type ClientFormData } from "./clients/ClientFormDialog"
import { ClientDeleteDialog } from "./clients/ClientDeleteDialog"
import { ClientDetailsDialog } from "./clients/ClientDetailsDialog"
import { ClientViews, isInactiveClient } from "./clients/ClientViews"
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal"
import { useCommandFilter } from "@/lib/command-navigation"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { useRevealCreated } from "@/hooks/use-reveal-created"
import { Permissions } from "@/lib/permissions"
import { buildClientBalances } from "@/lib/utils/client-balance"
import { compareText, matchesPhone, matchesSearch } from "@/lib/utils/text"
import { describeActionError, fieldErrorsOf, type FieldErrors } from "@/lib/utils/action-error"

type ClientSortOption = "alpha_asc" | "alpha_desc" | "recent" | "oldest"

const SORT_OPTIONS = [
  { value: "alpha_asc", label: "Alphabétique (A-Z)" },
  { value: "alpha_desc", label: "Alphabétique (Z-A)" },
  { value: "recent", label: "Plus récents d'abord" },
  { value: "oldest", label: "Plus anciens d'abord" },
]

export function ClientsPage() {
  const {
    clients,
    addClient,
    removeClient,
    updateClient,
    invoices,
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
      creditNotes: state.creditNotes,
      user: state.user,
      viewFormat: state.viewFormat,
      isDataLoaded: state.isDataLoaded,
    }))
  )

  const canCreate = Permissions.manageClients(user?.role)
  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  const [statusFilter, setStatusFilter] = React.useState<"all" | "active" | "inactive">("all")
  const [sortBy, setSortBy] = React.useState<ClientSortOption>("alpha_asc")
  const [currentPage, setCurrentPage] = React.useState(1)
  const itemsPerPage = 9

  const [isAddDialogOpen, setIsAddDialogOpen] = React.useState(false)
  const [isEditDialogOpen, setIsEditDialogOpen] = React.useState(false)
  const [editingClient, setEditingClient] = React.useState<Client | null>(null)
  const [selectedClientId, setSelectedClientId] = React.useState<string | null>(null)
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)
  const [clientToDelete, setClientToDelete] = React.useState<Client | null>(null)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const submitLockRef = React.useRef(false)
  const [createdClient, setCreatedClient] = React.useState<Client | null>(null)

  const [newClient, setNewClient] = React.useState<ClientFormData>(EMPTY_CLIENT_FORM)
  const [editFormData, setEditFormData] = React.useState<ClientFormData>(EMPTY_CLIENT_FORM)

  const resetFilters = React.useCallback(() => {
    setSearchQuery("")
    setStatusFilter("all")
    setCurrentPage(1)
  }, [])
  const openCreate = () => {
    setNewClient(EMPTY_CLIENT_FORM)
    setIsAddDialogOpen(true)
  }
  useCommandFilter("clients", {
    setSearchQuery,
    resetFilters,
    onCreate: () => canCreate && openCreate(),
  })
  const isFiltered = searchQuery.trim() !== "" || statusFilter !== "all"

  const balances = React.useMemo(() => buildClientBalances(invoices, creditNotes), [invoices, creditNotes])
  // La fiche suit la liste : après une modification ou une synchronisation, elle montre les valeurs à jour.
  const selectedClient = selectedClientId ? clients.find((c) => c.id === selectedClientId) ?? null : null

  const clientCounts = React.useMemo(() => {
    let active = 0
    let inactive = 0
    for (const c of clients) {
      if (c.deletedAt) continue
      if (isInactiveClient(c)) inactive++
      else active++
    }
    return { total: active + inactive, active, inactive }
  }, [clients])

  const filteredClients = React.useMemo(() => {
    const filtered = clients.filter((client) => {
      if (client.deletedAt) return false
      if (statusFilter !== "all" && (statusFilter === "inactive") !== isInactiveClient(client)) return false
      return (
        matchesSearch(debouncedSearch, client.name, client.email, client.phone, client.nif, client.rccm, client.address) ||
        matchesPhone(debouncedSearch, client.phone)
      )
    })
    return filtered.sort((a, b) => {
      if (sortBy === "alpha_asc") return compareText(a.name, b.name)
      if (sortBy === "alpha_desc") return compareText(b.name, a.name)
      const tA = new Date(a.createdAt || 0).getTime()
      const tB = new Date(b.createdAt || 0).getTime()
      return sortBy === "oldest" ? tA - tB : tB - tA
    })
  }, [clients, debouncedSearch, statusFilter, sortBy])

  const totalPages = Math.ceil(filteredClients.length / itemsPerPage) || 1
  const safePage = Math.min(currentPage, totalPages)
  const paginatedClients = filteredClients.slice((safePage - 1) * itemsPerPage, safePage * itemsPerPage)

  React.useEffect(() => {
    setCurrentPage(1)
  }, [searchQuery])

  // M08-024 : après création, afficher la page qui contient le nouveau client.
  const revealCreated = useRevealCreated(filteredClients, itemsPerPage, setCurrentPage, debouncedSearch === searchQuery)

  const handleOpenEdit = (client: Client) => {
    setEditingClient(client)
    setEditFormData({
      name: client.name || "",
      email: client.email || "",
      phone: client.phone || "",
      address: client.address || "",
      nif: client.nif || "",
      rccm: client.rccm || "",
      status: isInactiveClient(client) ? "inactive" : "active",
    })
    setIsEditDialogOpen(true)
  }

  /** Une seule écriture à la fois : un double clic ne crée pas deux clients et n'inverse pas deux fois le statut. */
  const runLocked = async (failure: string, work: () => Promise<boolean>): Promise<boolean> => {
    if (submitLockRef.current) return false
    submitLockRef.current = true
    setIsSubmitting(true)
    try {
      return await work()
    } catch {
      toast.error(failure)
      return false
    } finally {
      submitLockRef.current = false
      setIsSubmitting(false)
    }
  }

  const handleAddClient = async () => {
    const failure = "Le client n'a pas pu être ajouté."
    let rejected: FieldErrors = {}
    await runLocked(failure, async () => {
      const response = await createClient(toClientPayload(newClient))
      if (!response.success) {
        rejected = fieldErrorsOf(response)
        toast.error(describeActionError(response, failure))
        return false
      }
      addClient(response.data)
      // M08-024 : lever ce qui masquerait le nouveau client, puis afficher sa page.
      if (searchQuery.trim() !== "") setSearchQuery("")
      if (statusFilter !== "all" && (statusFilter === "inactive") !== isInactiveClient(response.data)) setStatusFilter("all")
      revealCreated(response.data.id)
      setIsAddDialogOpen(false)
      setNewClient(EMPTY_CLIENT_FORM)
      setCreatedClient(response.data)
      return true
    })
    return rejected
  }

  const handleEditClient = async () => {
    if (!editingClient) return
    const failure = "Les modifications n'ont pas pu être enregistrées."
    let rejected: FieldErrors = {}
    await runLocked(failure, async () => {
      const response = await updateClientAction(editingClient.id, toClientPayload(editFormData))
      if (!response.success) {
        rejected = fieldErrorsOf(response)
        toast.error(describeActionError(response, failure))
        return false
      }
      updateClient(editingClient.id, response.data)
      setIsEditDialogOpen(false)
      toast.success(`Client « ${response.data.name} » mis à jour.`)
      return true
    })
    return rejected
  }

  // La réponse du serveur d'abord : avant, la ligne disparaissait et « supprimé avec succès » s'affichait, puis
  // une erreur (factures impayées) la faisait réapparaître.
  const handleDelete = (id: string): Promise<boolean> => {
    const failure = "Le client n'a pas pu être supprimé."
    return runLocked(failure, async () => {
      const name = clients.find((c) => c.id === id)?.name
      const response = await deleteClient(id)
      if (!response.success) {
        toast.error(describeActionError(response, failure))
        return false
      }
      removeClient(id)
      toast.success(name ? `Client « ${name} » supprimé.` : "Client supprimé.")
      return true
    })
  }

  const handleToggleStatus = async (client: Client) => {
    const failure = "Le statut du client n'a pas pu être changé."
    await runLocked(failure, async () => {
      const nextStatus = isInactiveClient(client) ? "active" : "inactive"
      // Seuls le nom (obligatoire) et le statut sont envoyés : une fiche périmée n'écrase pas les coordonnées.
      const response = await updateClientAction(client.id, { name: client.name, status: nextStatus })
      if (!response.success) {
        toast.error(describeActionError(response, failure))
        return false
      }
      updateClient(client.id, response.data)
      toast.success(
        nextStatus === "inactive"
          ? `Client « ${client.name} » désactivé : il ne peut plus être facturé.`
          : `Client « ${client.name} » réactivé.`
      )
      return true
    })
  }

  if (!isDataLoaded) {
    return (
      <div className="flex flex-col items-center justify-center py-20 min-h-[400px]" role="status">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mb-4"></div>
        <p className="text-muted-foreground font-medium">Chargement des clients…</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full overflow-hidden gap-4">
      <div className="shrink-0 bg-background z-10">
        <PageHeader
          title="Clients"
          description="Gérez votre base de clients et leurs coordonnées"
          actions={
            <>
              <Button variant="outline" onClick={() => setIsExportModalOpen(true)} className="gap-2 hidden sm:flex cursor-pointer">
                <DownloadCloud className="w-4 h-4" /> Export Excel
              </Button>
              {canCreate && (
                <Button className="gap-2 cursor-pointer" onClick={openCreate}>
                  <Plus className="w-4 h-4" />
                  Nouveau client
                </Button>
              )}
            </>
          }
        />
      </div>

      <ListPanel
        toolbar={
          <ListToolbar
            searchPlaceholder="Rechercher (nom, téléphone, e-mail, NIF, RCCM, adresse)..."
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            viewFormatKey="clients"
            isFiltered={isFiltered}
            onReset={resetFilters}
          >
            <FilterSelect
              label="Filtrer par statut"
              value={statusFilter}
              onValueChange={(value) => {
                setStatusFilter(value as "all" | "active" | "inactive")
                setCurrentPage(1)
              }}
              options={[
                { value: "all", label: "Tous", count: clientCounts.total },
                { value: "active", label: "Actifs", count: clientCounts.active },
                { value: "inactive", label: "Inactifs", count: clientCounts.inactive },
              ]}
            />
            <FilterSelect
              label="Trier les clients"
              icon={ArrowUpDown}
              className="w-[185px]"
              value={sortBy}
              onValueChange={(value) => {
                setSortBy(value as ClientSortOption)
                setCurrentPage(1)
              }}
              options={SORT_OPTIONS}
            />
          </ListToolbar>
        }
        pagination={{
          currentPage: safePage,
          totalPages,
          onPageChange: setCurrentPage,
          totalItems: filteredClients.length,
          itemLabel: ["client", "clients"],
        }}
      >
        <ClientViews
          clients={paginatedClients}
          viewFormat={viewFormat.clients || "table"}
          balances={balances}
          user={user}
          isFiltered={isFiltered}
          onResetFilters={resetFilters}
          onViewDetails={(client) => setSelectedClientId(client.id)}
          onEdit={handleOpenEdit}
          onToggleStatus={handleToggleStatus}
          onDelete={setClientToDelete}
          onOpenAdd={openCreate}
        />
      </ListPanel>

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
        mode="edit"
        isOpen={isEditDialogOpen}
        onOpenChange={setIsEditDialogOpen}
        data={editFormData}
        onChange={setEditFormData}
        onSubmit={handleEditClient}
        isSubmitting={isSubmitting}
      />

      <ClientDetailsDialog
        isOpen={selectedClient !== null}
        onOpenChange={(open) => !open && setSelectedClientId(null)}
        client={selectedClient}
        balance={selectedClient ? balances.get(selectedClient.id) : undefined}
        user={user}
        onEdit={handleOpenEdit}
      />

      <ClientDeleteDialog
        client={clientToDelete}
        onOpenChange={(open) => !open && setClientToDelete(null)}
        onConfirm={handleDelete}
      />

      <CreationSuccessModal
        isOpen={createdClient !== null}
        onOpenChange={(open) => !open && setCreatedClient(null)}
        title="Client ajouté"
        subtitle={`${createdClient?.name || "Le client"} peut maintenant être choisi dans vos devis et factures.`}
        details={[
          { label: "Nom ou raison sociale", value: createdClient?.name || "—" },
          { label: "Téléphone", value: createdClient?.phone || "—" },
          { label: "E-mail", value: createdClient?.email || "—" },
          { label: "Statut", value: createdClient && isInactiveClient(createdClient) ? "Inactif" : "Actif" },
        ]}
        onClose={() => setCreatedClient(null)}
      />

      <DataExportModal
        open={isExportModalOpen}
        onOpenChange={setIsExportModalOpen}
        defaultScope="clients"
      />
    </div>
  )
}
