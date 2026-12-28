"use client"

import * as React from "react"
import { ArrowUpDown, DownloadCloud, Layers, Plus, ShieldAlert, Tag } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { useStore, type Service } from "@/lib/store"
import { useShallow } from "zustand/react/shallow"
import { toast } from "sonner"
import { formatCurrency } from "@/lib/utils"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { createService, updateService as updateServiceAction, deleteService } from "@/app/actions/service.actions"
import { PageHeader } from "@/components/features/common/PageHeader"
import { FilterSelect, ListPanel, ListToolbar } from "@/components/features/common/ListPanel"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import {
  EMPTY_SERVICE_FORM,
  ServiceFormDialog,
  toServiceCreatePayload,
  toServiceUpdatePayload,
  type ServiceFormData,
} from "./services/ServiceFormDialog"
import { ServiceDeleteDialog } from "./services/ServiceDeleteDialog"
import { ServiceDetailsDialog } from "./services/ServiceDetailsDialog"
import { ServiceViews, getServiceStockLabel, isTrackedService } from "./services/ServiceViews"
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal"
import { useCommandFilter } from "@/lib/command-navigation"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { useRevealCreated } from "@/hooks/use-reveal-created"
import { Permissions } from "@/lib/permissions"
import { compareText, matchesSearch } from "@/lib/utils/text"
import { describeActionError, fieldErrorsOf, type FieldErrors } from "@/lib/utils/action-error"

type ServiceTypeFilter = "all" | "physical" | "intellectual"
type ServiceSortOption = "alpha_asc" | "alpha_desc" | "price_desc" | "price_asc"

const SORT_OPTIONS = [
  { value: "alpha_asc", label: "Alphabétique (A-Z)" },
  { value: "alpha_desc", label: "Alphabétique (Z-A)" },
  { value: "price_desc", label: "Prix décroissant" },
  { value: "price_asc", label: "Prix croissant" },
]

const categoryOf = (service: Service) => (service.category || "").trim() || "Non classé"

export function ServicesPage() {
  const {
    services,
    addService,
    removeService,
    updateService,
    user,
    viewFormat,
    isDataLoaded,
  } = useStore(
    useShallow((state) => ({
      services: state.services,
      addService: state.addService,
      removeService: state.removeService,
      updateService: state.updateService,
      user: state.user,
      viewFormat: state.viewFormat,
      isDataLoaded: state.isDataLoaded,
    }))
  )

  const canManage = Permissions.manageCatalog(user?.role)
  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  const [typeFilter, setTypeFilter] = React.useState<ServiceTypeFilter>("all")
  const [categoryFilter, setCategoryFilter] = React.useState<string>("all")
  const [sortBy, setSortBy] = React.useState<ServiceSortOption>("alpha_asc")
  const [currentPage, setCurrentPage] = React.useState(1)
  const itemsPerPage = 9

  const [isDialogOpen, setIsDialogOpen] = React.useState(false)
  const [editingService, setEditingService] = React.useState<Service | null>(null)
  const [serviceToDelete, setServiceToDelete] = React.useState<Service | null>(null)
  const [selectedServiceId, setSelectedServiceId] = React.useState<string | null>(null)
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const submitLockRef = React.useRef(false)
  const [createdService, setCreatedService] = React.useState<Service | null>(null)
  const [formData, setFormData] = React.useState<ServiceFormData>(EMPTY_SERVICE_FORM)

  const resetFilters = React.useCallback(() => {
    setSearchQuery("")
    setTypeFilter("all")
    setCategoryFilter("all")
    setCurrentPage(1)
  }, [])
  const handleOpenCreate = () => {
    setEditingService(null)
    setFormData(EMPTY_SERVICE_FORM)
    setIsDialogOpen(true)
  }
  useCommandFilter("services", {
    setSearchQuery,
    resetFilters,
    onCreate: () => canManage && handleOpenCreate(),
  })
  const isFiltered = searchQuery.trim() !== "" || typeFilter !== "all" || categoryFilter !== "all"
  // La fiche suit la liste : après une modification ou une synchronisation, elle montre les valeurs à jour.
  const selectedService = selectedServiceId ? services.find((s) => s.id === selectedServiceId) ?? null : null

  // Chaque liste déroulante compte ce que son choix afficherait, l'autre filtre restant en place.
  const { typeOptions, categoryOptions } = React.useMemo(() => {
    const active = services.filter((s) => !s.deletedAt)
    const inCategory = active.filter((s) => categoryFilter === "all" || categoryOf(s) === categoryFilter)
    const physical = inCategory.filter(isTrackedService).length
    const inType = active.filter((s) => typeFilter === "all" || (typeFilter === "physical") === isTrackedService(s))
    const byCategory = new Map<string, number>()
    for (const s of inType) byCategory.set(categoryOf(s), (byCategory.get(categoryOf(s)) || 0) + 1)
    if (categoryFilter !== "all" && !byCategory.has(categoryFilter)) byCategory.set(categoryFilter, 0)
    return {
      typeOptions: [
        { value: "all", label: "Tous les types", count: inCategory.length },
        { value: "physical", label: "Articles en stock", count: physical },
        { value: "intellectual", label: "Prestations", count: inCategory.length - physical },
      ],
      categoryOptions: [
        { value: "all", label: "Toutes les catégories", count: inType.length },
        ...Array.from(byCategory.entries())
          .sort(([a], [b]) => compareText(a, b))
          .map(([name, count]) => ({ value: name, label: name, count })),
      ],
    }
  }, [services, typeFilter, categoryFilter])

  const filteredServices = React.useMemo(() => {
    const filtered = services.filter((s) => {
      if (s.deletedAt) return false
      if (typeFilter !== "all" && (typeFilter === "physical") !== isTrackedService(s)) return false
      if (categoryFilter !== "all" && categoryOf(s) !== categoryFilter) return false
      return matchesSearch(debouncedSearch, s.name, s.category, s.description, s.stockItemName)
    })
    return filtered.sort((a, b) => {
      if (sortBy === "price_desc") return (Number(b.unitPrice) || 0) - (Number(a.unitPrice) || 0)
      if (sortBy === "price_asc") return (Number(a.unitPrice) || 0) - (Number(b.unitPrice) || 0)
      return sortBy === "alpha_desc" ? compareText(b.name, a.name) : compareText(a.name, b.name)
    })
  }, [services, debouncedSearch, typeFilter, categoryFilter, sortBy])

  const totalPages = Math.ceil(filteredServices.length / itemsPerPage) || 1
  const safePage = Math.min(currentPage, totalPages)
  const paginatedServices = filteredServices.slice((safePage - 1) * itemsPerPage, safePage * itemsPerPage)

  React.useEffect(() => {
    setCurrentPage(1)
  }, [searchQuery])

  // M08-024 : après création, afficher la page qui contient le nouveau service.
  const revealCreated = useRevealCreated(filteredServices, itemsPerPage, setCurrentPage, debouncedSearch === searchQuery)

  const handleOpenEdit = (service: Service) => {
    setEditingService(service)
    setFormData({
      name: service.name || "",
      description: service.description || "",
      category: (service.category || "").trim(),
      unitPrice: Math.round(Number(service.unitPrice) || 0),
      trackStock: isTrackedService(service) ? 1 : 0,
      stockItemName: service.stockItemName || "",
      stockQuantity: Number(service.stockQuantity) || 0,
      minStockAlert: Number.isFinite(Number(service.minStockAlert ?? 5)) ? Number(service.minStockAlert ?? 5) : 5,
      unit: (service.unit || "").trim() || "Unité",
    })
    setIsDialogOpen(true)
  }

  /** Une seule écriture à la fois : un double clic ne crée pas deux services. */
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

  const refreshStock = () => void useStore.getState?.()?.refreshStockData?.(true)

  const handleSubmit = async () => {
    let rejected: FieldErrors = {}
    if (editingService) {
      const failure = "Les modifications n'ont pas pu être enregistrées."
      await runLocked(failure, async () => {
        const response = await updateServiceAction(editingService.id, toServiceUpdatePayload(formData))
        if (!response.success) {
          rejected = fieldErrorsOf(response)
          toast.error(describeActionError(response, failure))
          return false
        }
        updateService(editingService.id, response.data as Service)
        refreshStock()
        setIsDialogOpen(false)
        toast.success(`Service « ${response.data.name} » mis à jour.`)
        return true
      })
      return rejected
    }

    const failure = "Le service n'a pas pu être ajouté."
    await runLocked(failure, async () => {
      const response = await createService(toServiceCreatePayload(formData))
      if (!response.success) {
        rejected = fieldErrorsOf(response)
        toast.error(describeActionError(response, failure))
        return false
      }
      const created = response.data as Service
      addService(created)
      refreshStock()
      // M08-024 : lever ce qui masquerait le nouveau service, puis afficher sa page.
      if (searchQuery.trim() !== "") setSearchQuery("")
      if (typeFilter !== "all" && (typeFilter === "physical") !== isTrackedService(created)) setTypeFilter("all")
      if (categoryFilter !== "all" && categoryOf(created) !== categoryFilter) setCategoryFilter("all")
      revealCreated(created.id)
      setIsDialogOpen(false)
      setCreatedService(created)
      return true
    })
    return rejected
  }

  const handleDelete = (id: string): Promise<boolean> => {
    const failure = "Le service n'a pas pu être supprimé."
    return runLocked(failure, async () => {
      const name = services.find((s) => s.id === id)?.name
      const response = await deleteService(id)
      if (!response.success) {
        toast.error(describeActionError(response, failure))
        return false
      }
      removeService(id)
      refreshStock()
      toast.success(name ? `Service « ${name} » supprimé.` : "Service supprimé.")
      return true
    })
  }

  if (!isDataLoaded) {
    return (
      <div className="flex flex-col items-center justify-center py-20 min-h-[400px]" role="status">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mb-4"></div>
        <p className="text-muted-foreground font-medium">Chargement des services…</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full overflow-hidden gap-4">
      <div className="shrink-0 bg-background z-10 space-y-3">
        <PageHeader
          title="Services"
          description="Gérez les prestations et les articles proposés dans vos devis et factures"
          actions={
            <>
              <Button variant="outline" onClick={() => setIsExportModalOpen(true)} className="gap-2 hidden sm:flex cursor-pointer">
                <DownloadCloud className="w-4 h-4" /> Export Excel
              </Button>
              {canManage && (
                <Button className="gap-2 cursor-pointer" onClick={handleOpenCreate}>
                  <Plus className="w-4 h-4" />
                  Nouveau service
                </Button>
              )}
            </>
          }
        />
        {!canManage && (
          <Alert className="bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-900/50">
            <ShieldAlert className="h-4 w-4" />
            <AlertDescription className="font-medium text-current">
              Consultation seule : seul un administrateur peut ajouter, modifier ou supprimer un service.
            </AlertDescription>
          </Alert>
        )}
      </div>

      <ListPanel
        toolbar={
          <ListToolbar
            searchPlaceholder="Rechercher (désignation, article, catégorie)..."
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            viewFormatKey="services"
            isFiltered={isFiltered}
            onReset={resetFilters}
          >
            <FilterSelect
              label="Filtrer par nature"
              icon={Layers}
              className="w-[185px]"
              value={typeFilter}
              onValueChange={(value) => {
                setTypeFilter(value as ServiceTypeFilter)
                setCurrentPage(1)
              }}
              options={typeOptions}
            />
            <FilterSelect
              label="Filtrer par catégorie"
              icon={Tag}
              className="w-[220px]"
              value={categoryFilter}
              onValueChange={(value) => {
                setCategoryFilter(value)
                setCurrentPage(1)
              }}
              options={categoryOptions}
            />
            <FilterSelect
              label="Trier les services"
              icon={ArrowUpDown}
              className="w-[185px]"
              value={sortBy}
              onValueChange={(value) => {
                setSortBy(value as ServiceSortOption)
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
          totalItems: filteredServices.length,
          itemLabel: ["service", "services"],
        }}
      >
        <ServiceViews
          services={paginatedServices}
          viewFormat={viewFormat.services || "table"}
          user={user}
          isFiltered={isFiltered}
          onResetFilters={resetFilters}
          onViewDetails={(service) => setSelectedServiceId(service.id)}
          onEdit={handleOpenEdit}
          onDelete={setServiceToDelete}
          onOpenCreate={handleOpenCreate}
        />
      </ListPanel>

      <ServiceFormDialog
        isOpen={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        isEdit={editingService !== null}
        formData={formData}
        onChange={setFormData}
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
      />

      <ServiceDeleteDialog
        service={serviceToDelete}
        onOpenChange={(open) => !open && setServiceToDelete(null)}
        onConfirm={handleDelete}
      />

      <ServiceDetailsDialog
        isOpen={selectedService !== null}
        onOpenChange={(open) => !open && setSelectedServiceId(null)}
        service={selectedService}
        user={user}
        onEdit={handleOpenEdit}
      />

      <CreationSuccessModal
        isOpen={createdService !== null}
        onOpenChange={(open) => !open && setCreatedService(null)}
        title="Service ajouté"
        subtitle={`${createdService?.name || "Le service"} peut maintenant être choisi dans vos devis et factures.`}
        details={[
          { label: "Désignation", value: createdService?.name || "—" },
          { label: "Catégorie", value: createdService?.category || "—" },
          { label: "Stock", value: createdService ? getServiceStockLabel(createdService) ?? "Sans suivi" : "—" },
          { label: "Prix unitaire HT", value: formatCurrency(createdService?.unitPrice || 0), isAmount: true },
        ]}
        onClose={() => setCreatedService(null)}
      />

      <DataExportModal
        open={isExportModalOpen}
        onOpenChange={setIsExportModalOpen}
        defaultScope="services"
      />
    </div>
  )
}
