"use client"

import * as React from "react"
import { ArrowDownWideNarrow, Briefcase, Download, LayoutGrid, Lock, PackageCheck, PackageX, Plus, TriangleAlert } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { FilterCards, type FilterCardOption } from "@workspace/ui/components/filter-cards"
import { StatusPill } from "@workspace/ui/components/status-badge"
import { useStore, type Service } from "@/lib/store"
import { useShallow } from "zustand/react/shallow"
import { toast } from "sonner"
import { formatCurrency, getLocalTodayIso } from "@/lib/utils"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { createService, updateService as updateServiceAction, deleteService } from "@/app/actions/service.actions"
import { PageHeader } from "@/components/features/common/PageHeader"
import { PageLoading } from "@/components/features/common/PageLoading"
import { ActiveFilterTags, ListFilter, type ListFilterGroup } from "@/components/features/common/ListFilter"
import { FilterSelect, ListPanel, ListToolbar } from "@/components/features/common/ListPanel"
import {
  EMPTY_SERVICE_FORM,
  ServiceFormDialog,
  toServiceCreatePayload,
  toServiceUpdatePayload,
  type ServiceFormData,
} from "./services/ServiceFormDialog"
import { ServiceDeleteDialog } from "./services/ServiceDeleteDialog"
import { ServiceDetailsDialog } from "./services/ServiceDetailsDialog"
import { ServicePreview } from "./services/ServicePreview"
import { ServiceViews, categoryOf, getServiceStockLabel, isTrackedService } from "./services/ServiceViews"
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal"
import { useDocumentFilters } from "@/lib/hooks/useDocumentFilters"
import { useListPage } from "@/lib/hooks/useListPage"
import { Permissions } from "@/lib/permissions"
import { servicesHeadline } from "@/lib/utils/list-headlines"
import { buildServiceUsage } from "@/lib/utils/service-usage"
import { getStockLevel } from "@/lib/utils/stock-item"
import { compareText, matchesSearch } from "@/lib/utils/text"
import { describeActionError, fieldErrorsOf, type FieldErrors } from "@/lib/utils/action-error"

const SORT_OPTIONS = [
  { value: "alpha_asc", label: "De A à Z" },
  { value: "alpha_desc", label: "De Z à A" },
  { value: "price_desc", label: "Prix décroissant" },
  { value: "price_asc", label: "Prix croissant" },
]

/** Cartes de la page : la nature du service, puis les articles qui demandent une action. */
function matchesKind(service: Service, filter: string): boolean {
  const tracked = isTrackedService(service)
  switch (filter) {
    case "intellectual":
      return !tracked
    case "physical":
      return tracked
    case "low_stock":
    case "out_of_stock":
      return tracked && getStockLevel(service) === filter
    default:
      return true
  }
}

export function ServicesPage() {
  const {
    services,
    addService,
    removeService,
    updateService,
    invoices,
    creditNotes,
    user,
    viewFormat,
    isDataLoaded,
  } = useStore(
    useShallow((state) => ({
      services: state.services,
      addService: state.addService,
      removeService: state.removeService,
      updateService: state.updateService,
      invoices: state.invoices,
      creditNotes: state.creditNotes,
      user: state.user,
      viewFormat: state.viewFormat,
      isDataLoaded: state.isDataLoaded,
    }))
  )

  const canManage = Permissions.manageCatalog(user?.role)
  const [category, setCategory] = React.useState("all")

  const [isDialogOpen, setIsDialogOpen] = React.useState(false)
  const [editingService, setEditingService] = React.useState<Service | null>(null)
  const [serviceToDelete, setServiceToDelete] = React.useState<Service | null>(null)
  const [selectedServiceId, setSelectedServiceId] = React.useState<string | null>(null)
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const submitLockRef = React.useRef(false)
  const [createdService, setCreatedService] = React.useState<Service | null>(null)
  const [formData, setFormData] = React.useState<ServiceFormData>(EMPTY_SERVICE_FORM)

  const handleOpenCreate = () => {
    setEditingService(null)
    setFormData(EMPTY_SERVICE_FORM)
    setIsDialogOpen(true)
  }
  const filters = useDocumentFilters("services", {
    onCreate: () => canManage && handleOpenCreate(),
    onRequest: () => setCategory("all"),
    defaultSort: "alpha_asc",
  })
  const { searchQuery, debouncedSearch, statusFilter, setStatusFilter, sortBy } = filters
  const resetFilters = () => {
    filters.resetFilters()
    setCategory("all")
  }
  const isFiltered = filters.isFiltered || category !== "all"
  const view = viewFormat.services || "table"
  const todayIso = getLocalTodayIso()

  // La fiche suit la liste : après une modification ou une synchronisation, elle montre les valeurs à jour.
  const selectedService = selectedServiceId ? services.find((s) => s.id === selectedServiceId) ?? null : null
  const usage = React.useMemo(() => buildServiceUsage(invoices, creditNotes), [invoices, creditNotes])

  // Les cartes et la bulle « Filtrer » comptent chacune ce que leur choix afficherait, l'autre filtre restant en place.
  const { cards, categoryOptions, headline } = React.useMemo(() => {
    const live = services.filter((s) => !s.deletedAt)
    const inCategory = live.filter((s) => category === "all" || categoryOf(s) === category)
    const count = (filter: string) => inCategory.filter((s) => matchesKind(s, filter)).length
    const low = count("low_stock")
    const out = count("out_of_stock")
    const options: FilterCardOption[] = [
      { value: "all", label: "Tous", count: inCategory.length, hint: "au catalogue", icon: LayoutGrid, tone: "nuit" },
      { value: "intellectual", label: "Prestations", count: count("intellectual"), hint: "sans suivi", icon: Briefcase, tone: "violet" },
      { value: "physical", label: "Articles", count: count("physical"), hint: "suivis en stock", icon: PackageCheck, tone: "royal" },
      { value: "low_stock", label: "Stock faible", count: low, hint: low > 0 ? "seuil atteint" : "aucune alerte", icon: TriangleAlert, tone: "ambre" },
      { value: "out_of_stock", label: "En rupture", count: out, hint: out > 0 ? "non facturable" : "aucune rupture", icon: PackageX, tone: "corail" },
    ]
    const byCategory = new Map<string, number>()
    for (const s of live) if (matchesKind(s, statusFilter)) byCategory.set(categoryOf(s), (byCategory.get(categoryOf(s)) || 0) + 1)
    if (category !== "all" && !byCategory.has(category)) byCategory.set(category, 0)
    const articles = live.filter(isTrackedService)
    return {
      cards: options,
      categoryOptions: Array.from(byCategory, ([name, total]) => ({ value: name, label: name, count: total })).sort((a, b) => compareText(a.label, b.label)),
      headline: servicesHeadline({
        total: live.length,
        articles: articles.length,
        toRestock: articles.filter((s) => getStockLevel(s) !== "in_stock").length,
      }),
    }
  }, [services, category, statusFilter])
  const activeStatus = cards.some((card) => card.value === statusFilter) ? statusFilter : "all"
  const filterGroups: ListFilterGroup[] = [
    { label: "Catégorie", value: category, neutral: "all", options: categoryOptions, onValueChange: setCategory },
  ]

  const filteredServices = React.useMemo(() => {
    const filtered = services.filter(
      (s) =>
        !s.deletedAt &&
        matchesKind(s, activeStatus) &&
        (category === "all" || categoryOf(s) === category) &&
        matchesSearch(debouncedSearch, s.name, s.category, s.description, s.stockItemName)
    )
    return filtered.sort((a, b) => {
      if (sortBy === "price_desc") return (Number(b.unitPrice) || 0) - (Number(a.unitPrice) || 0) || compareText(a.name, b.name)
      if (sortBy === "price_asc") return (Number(a.unitPrice) || 0) - (Number(b.unitPrice) || 0) || compareText(a.name, b.name)
      return sortBy === "alpha_desc" ? compareText(b.name, a.name) : compareText(a.name, b.name)
    })
  }, [services, debouncedSearch, activeStatus, category, sortBy])

  // M08-024 : après création, `reveal` affiche la page qui contient le nouveau service et le choisit.
  const { bodyRef, visible, chosen, choose, reveal, previewRef, isPreviewShown, pagination } = useListPage(
    filteredServices,
    view,
    `${filters.resetKey}|${category}`,
    debouncedSearch === searchQuery
  )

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
        toast.success(`Service «\u00a0${response.data.name}\u00a0» mis à jour.`)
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
      if (searchQuery.trim() !== "") filters.setSearchQuery("")
      if (!matchesKind(created, activeStatus)) setStatusFilter("all")
      if (category !== "all" && categoryOf(created) !== category) setCategory("all")
      reveal(created.id)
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
      toast.success(name ? `Service «\u00a0${name}\u00a0» supprimé.` : "Service supprimé.")
      return true
    })
  }

  if (!isDataLoaded) return <PageLoading label="Chargement des services…" />

  const handlers = {
    onViewDetails: (service: Service) => setSelectedServiceId(service.id),
    onEdit: handleOpenEdit,
    onDelete: setServiceToDelete,
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <PageHeader
        className="shrink-0"
        title="Services"
        illustration="outils"
        description={headline}
        badge={
          canManage ? undefined : (
            <span title="Seul un administrateur peut ajouter, modifier ou supprimer un service.">
              <StatusPill tone="neutre" icon={Lock}>
                Consultation seule
                <span className="sr-only">&nbsp;: seul un administrateur peut ajouter, modifier ou supprimer un service.</span>
              </StatusPill>
            </span>
          )
        }
        actions={
          <>
            <Button variant="outline" onClick={() => setIsExportModalOpen(true)}>
              <Download /> Exporter
            </Button>
            {canManage && (
              <Button onClick={handleOpenCreate}>
                <Plus /> Nouveau service
              </Button>
            )}
          </>
        }
      />

      <FilterCards label="Nature des services" options={cards} value={activeStatus} onValueChange={setStatusFilter} />

      <ListPanel
        bodyRef={bodyRef}
        toolbar={
          <ListToolbar
            searchPlaceholder="Désignation, article ou catégorie"
            searchValue={searchQuery}
            onSearchChange={filters.setSearchQuery}
            viewFormatKey="services"
            isFiltered={isFiltered}
            onReset={resetFilters}
            tags={<ActiveFilterTags groups={filterGroups} />}
          >
            <ListFilter groups={filterGroups} />
            <FilterSelect label="Trier les services" icon={ArrowDownWideNarrow} value={sortBy} onValueChange={filters.setSortBy} options={SORT_OPTIONS} />
          </ListToolbar>
        }
        pagination={{ ...pagination, itemLabel: ["service", "services"] }}
        aside={
          view === "table" && chosen ? (
            <ServicePreview ref={previewRef} service={chosen} usage={usage.get(chosen.id)} user={user} todayIso={todayIso} {...handlers} />
          ) : undefined
        }
      >
        <ServiceViews
          services={visible}
          viewFormat={view}
          user={user}
          isFiltered={isFiltered}
          onResetFilters={resetFilters}
          selectedId={isPreviewShown ? chosen?.id : undefined}
          onOpen={(service) => (isPreviewShown ? choose(service.id) : handlers.onViewDetails(service))}
          onOpenCreate={handleOpenCreate}
          {...handlers}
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
        usage={selectedService ? usage.get(selectedService.id) : undefined}
        user={user}
        todayIso={todayIso}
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
