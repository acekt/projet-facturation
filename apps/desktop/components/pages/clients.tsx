"use client"

import * as React from "react"
import { ArrowDownWideNarrow, ClockAlert, Download, HandCoins, Plus, UserCheck, UserX, Users } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { FilterCards, type FilterCardOption } from "@workspace/ui/components/filter-cards"
import { useStore, type Client } from "@/lib/store"
import { useShallow } from "zustand/react/shallow"
import { toast } from "sonner"
import { formatNumberOnly, getLocalTodayIso } from "@/lib/utils"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { createClient, updateClient as updateClientAction, deleteClient } from "@/app/actions/client.actions"
import { PageHeader } from "@/components/features/common/PageHeader"
import { PageLoading } from "@/components/features/common/PageLoading"
import { FilterSelect, ListPanel, ListToolbar } from "@/components/features/common/ListPanel"
import { ClientFormDialog, EMPTY_CLIENT_FORM, toClientPayload, type ClientFormData } from "./clients/ClientFormDialog"
import { ClientDeleteDialog } from "./clients/ClientDeleteDialog"
import { ClientPreview } from "./clients/ClientPreview"
import { ClientSheet } from "./clients/ClientSheet"
import { ClientViews } from "./clients/ClientViews"
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal"
import { useDocumentFilters } from "@/lib/hooks/useDocumentFilters"
import { useListPage } from "@/lib/hooks/useListPage"
import { Permissions } from "@/lib/permissions"
import { EMPTY_CLIENT_BALANCE, buildClientBalances } from "@/lib/utils/client-balance"
import { buildClientFile, clientsHeadline, isInactiveClient } from "@/lib/utils/client-file"
import { compareText, matchesPhone, matchesSearch } from "@/lib/utils/text"
import { describeActionError, fieldErrorsOf, type FieldErrors } from "@/lib/utils/action-error"

const SORT_OPTIONS = [
  { value: "alpha_asc", label: "De A à Z" },
  { value: "alpha_desc", label: "De Z à A" },
  { value: "due_desc", label: "Reste à payer" },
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
    quotes,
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
      quotes: state.quotes,
      creditNotes: state.creditNotes,
      user: state.user,
      viewFormat: state.viewFormat,
      isDataLoaded: state.isDataLoaded,
    }))
  )

  const canCreate = Permissions.manageClients(user?.role)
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

  const openCreate = () => {
    setNewClient(EMPTY_CLIENT_FORM)
    setIsAddDialogOpen(true)
  }
  const filters = useDocumentFilters("clients", {
    onCreate: () => canCreate && openCreate(),
    onRequest: () => setSelectedClientId(null),
    defaultSort: "alpha_asc",
  })
  const { searchQuery, debouncedSearch, statusFilter, setStatusFilter, sortBy } = filters
  const view = viewFormat.clients || "table"
  const todayIso = getLocalTodayIso()

  const balances = React.useMemo(() => buildClientBalances(invoices, creditNotes), [invoices, creditNotes])
  // La fiche suit la liste : après une modification ou une synchronisation, elle montre les valeurs à jour.
  const selectedClient = selectedClientId ? clients.find((c) => c.id === selectedClientId && !c.deletedAt) ?? null : null
  const documents = React.useMemo(() => ({ invoices, quotes, creditNotes }), [invoices, quotes, creditNotes])

  const matchesStatus = React.useCallback(
    (client: Client, filter: string) => {
      const balance = balances.get(client.id) ?? EMPTY_CLIENT_BALANCE
      if (filter === "due") return balance.remaining > 0
      if (filter === "overdue") return balance.overdue > 0
      if (filter === "active") return !isInactiveClient(client)
      if (filter === "inactive") return isInactiveClient(client)
      return true
    },
    [balances]
  )

  const { cards, headline } = React.useMemo(() => {
    const live = clients.filter((client) => !client.deletedAt)
    const of = (filter: string) => live.filter((client) => matchesStatus(client, filter))
    const sum = (list: Client[], key: "remaining" | "overdue") => list.reduce((total, client) => total + (balances.get(client.id)?.[key] ?? 0), 0)
    const due = of("due")
    const overdue = of("overdue")
    const amount = sum(due, "remaining")
    const options: FilterCardOption[] = [
      { value: "all", label: "Tous", count: live.length, hint: "au total", icon: Users, tone: "nuit" },
      { value: "due", label: "À recevoir", count: due.length, hint: amount > 0 ? formatNumberOnly(amount) : "rien d'attendu", icon: HandCoins, tone: "royal" },
      { value: "overdue", label: "En retard", count: overdue.length, hint: overdue.length > 0 ? formatNumberOnly(sum(overdue, "overdue")) : "aucun retard", icon: ClockAlert, tone: "corail" },
      { value: "active", label: "Actifs", count: of("active").length, hint: "à facturer", icon: UserCheck, tone: "turquoise" },
      { value: "inactive", label: "Inactifs", count: of("inactive").length, hint: "plus facturés", icon: UserX, tone: "neutre" },
    ]
    return { cards: options, headline: clientsHeadline({ total: live.length, due: due.length, overdue: overdue.length, amount }) }
  }, [clients, balances, matchesStatus])
  const activeStatus = cards.some((card) => card.value === statusFilter) ? statusFilter : "all"

  const filteredClients = React.useMemo(() => {
    const filtered = clients.filter(
      (client) =>
        !client.deletedAt &&
        matchesStatus(client, activeStatus) &&
        (matchesSearch(debouncedSearch, client.name, client.email, client.phone, client.nif, client.rccm, client.address) ||
          matchesPhone(debouncedSearch, client.phone))
    )
    return filtered.sort((a, b) => {
      if (sortBy === "alpha_desc") return compareText(b.name, a.name)
      if (sortBy === "due_desc") return (balances.get(b.id)?.remaining ?? 0) - (balances.get(a.id)?.remaining ?? 0) || compareText(a.name, b.name)
      if (sortBy === "alpha_asc") return compareText(a.name, b.name)
      const tA = new Date(a.createdAt || 0).getTime()
      const tB = new Date(b.createdAt || 0).getTime()
      return sortBy === "oldest" ? tA - tB : tB - tA
    })
  }, [clients, balances, debouncedSearch, activeStatus, matchesStatus, sortBy])

  // M08-024 : après création, `reveal` affiche la page qui contient le nouveau client et le choisit.
  const { bodyRef, visible, chosen, choose, reveal, previewRef, isPreviewShown, pagination } = useListPage(
    filteredClients,
    view,
    filters.resetKey,
    debouncedSearch === searchQuery
  )
  const shown = selectedClient ?? (view === "table" ? chosen : undefined)
  const file = React.useMemo(() => (shown ? buildClientFile(shown, documents, todayIso) : null), [shown, documents, todayIso])

  const openSheet = (client: Client) => {
    choose(client.id)
    setSelectedClientId(client.id)
  }
  /** Retour à la liste, sur la ligne du client quitté. */
  const closeSheet = () => {
    const id = selectedClientId
    setSelectedClientId(null)
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-entity-id="${id}"] [data-slot="row-open"]`)?.focus())
  }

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
      if (searchQuery.trim() !== "") filters.setSearchQuery("")
      if (!matchesStatus(response.data, activeStatus)) setStatusFilter("all")
      reveal(response.data.id)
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
      toast.success(`Client «\u00a0${response.data.name}\u00a0» mis à jour.`)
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
      toast.success(name ? `Client «\u00a0${name}\u00a0» supprimé.` : "Client supprimé.")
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
          ? `Client «\u00a0${client.name}\u00a0» désactivé\u00a0: il ne peut plus être facturé.`
          : `Client «\u00a0${client.name}\u00a0» réactivé.`
      )
      return true
    })
  }

  if (!isDataLoaded) return <PageLoading label="Chargement des clients…" />

  const handlers = { onEdit: handleOpenEdit, onToggleStatus: handleToggleStatus, onDelete: setClientToDelete }

  return (
    <>
      {selectedClient && file ? (
        <ClientSheet
          client={selectedClient}
          balance={balances.get(selectedClient.id) ?? EMPTY_CLIENT_BALANCE}
          file={file}
          creditNotes={creditNotes}
          user={user}
          todayIso={todayIso}
          onBack={closeSheet}
          {...handlers}
        />
      ) : (
        <div className="flex h-full min-h-0 flex-col gap-4">
          <PageHeader
            className="shrink-0"
            title="Clients"
            illustration="boutique"
            description={headline}
            actions={
              <>
                <Button variant="outline" onClick={() => setIsExportModalOpen(true)}>
                  <Download /> Exporter
                </Button>
                {canCreate && (
                  <Button onClick={openCreate}>
                    <Plus /> Nouveau client
                  </Button>
                )}
              </>
            }
          />

          <FilterCards label="État des clients" options={cards} value={activeStatus} onValueChange={setStatusFilter} />

          <ListPanel
            bodyRef={bodyRef}
            toolbar={
              <ListToolbar
                searchPlaceholder="Nom, téléphone, e-mail ou NIF"
                searchValue={searchQuery}
                onSearchChange={filters.setSearchQuery}
                viewFormatKey="clients"
                isFiltered={filters.isFiltered}
                onReset={filters.resetFilters}
              >
                <FilterSelect label="Trier les clients" icon={ArrowDownWideNarrow} value={sortBy} onValueChange={filters.setSortBy} options={SORT_OPTIONS} />
              </ListToolbar>
            }
            pagination={{ ...pagination, itemLabel: ["client", "clients"] }}
            aside={
              view === "table" && chosen && file ? (
                <ClientPreview
                  ref={previewRef}
                  client={chosen}
                  balance={balances.get(chosen.id) ?? EMPTY_CLIENT_BALANCE}
                  file={file}
                  user={user}
                  todayIso={todayIso}
                  onViewDetails={openSheet}
                  {...handlers}
                />
              ) : undefined
            }
          >
            <ClientViews
              clients={visible}
              viewFormat={view}
              balances={balances}
              user={user}
              isFiltered={filters.isFiltered}
              onResetFilters={filters.resetFilters}
              selectedId={isPreviewShown ? chosen?.id : undefined}
              onOpen={(client) => (isPreviewShown ? choose(client.id) : openSheet(client))}
              onViewDetails={openSheet}
              onOpenAdd={openCreate}
              {...handlers}
            />
          </ListPanel>
        </div>
      )}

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
    </>
  )
}
