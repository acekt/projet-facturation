"use client"

import * as React from "react"
import { Plus, DownloadCloud, ShieldAlert, Tag, ArrowUpDown, RotateCcw, Layers, Search } from "lucide-react"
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
import { useStore, type Service } from "@/lib/store"
import { useShallow } from "zustand/react/shallow"
import { toast } from "sonner"
import { formatCurrency, cn } from "@/lib/utils"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { Pagination } from "@workspace/ui/components/pagination-custom"
import { createService, updateService as updateServiceAction, deleteService } from "@/app/actions/service.actions"
import { PageHeader } from "@/components/features/common/PageHeader"
import { SearchBar } from "@workspace/ui/components/search-bar"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { ServiceFormDialog, type ServiceFormData } from "./services/ServiceFormDialog"
import { ServiceDeleteDialog } from "./services/ServiceDeleteDialog"
import { ServiceDetailsDialog } from "./services/ServiceDetailsDialog"
import { ServiceViews } from "./services/ServiceViews"
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal"
import { useCommandFilter } from "@/lib/command-navigation"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { useRevealCreated } from "@/hooks/use-reveal-created"
import { Permissions } from "@/lib/permissions"

type ServiceTypeFilter = "all" | "physical" | "intellectual"
type ServiceSortOption = "default" | "alpha_asc" | "alpha_desc" | "price_desc" | "price_asc"

const INITIAL_SERVICE_FORM: ServiceFormData = {
  name: "",
  description: "",
  category: "Prestation de services",
  unitPrice: 0,
  trackStock: 0,
  stockItemName: "",
  stockQuantity: 0,
  minStockAlert: 5,
  unit: "Unité",
}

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

  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  useCommandFilter("services", setSearchQuery)
  const [typeFilter, setTypeFilter] = React.useState<ServiceTypeFilter>("all")
  const [categoryFilter, setCategoryFilter] = React.useState<string>("all")
  const [sortBy, setSortBy] = React.useState<ServiceSortOption>("default")
  const [currentPage, setCurrentPage] = React.useState(1)
  const currentFormat = viewFormat.services || "table"
  const itemsPerPage = 9

  const [isDialogOpen, setIsDialogOpen] = React.useState(false)
  const [editingService, setEditingService] = React.useState<Service | null>(null)
  const [serviceToDeleteId, setServiceToDeleteId] = React.useState<string | null>(null)
  const [selectedService, setSelectedService] = React.useState<Service | null>(null)
  const [isDetailsDialogOpen, setIsDetailsDialogOpen] = React.useState(false)
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const submitLockRef = React.useRef(false)
  const [successModalData, setSuccessModalData] = React.useState<import("@/lib/store").Service | null>(null)
  const [successModalOpen, setSuccessModalOpen] = React.useState(false)
  const [formData, setFormData] = React.useState<ServiceFormData>(INITIAL_SERVICE_FORM)

  const serviceCounts = React.useMemo(() => {
    let total = 0
    let physical = 0
    let intellectual = 0
    const allCategoriesMap = new Map<string, number>()
    const physicalCategoriesMap = new Map<string, number>()
    const intellectualCategoriesMap = new Map<string, number>()

    for (const s of services) {
      if ((s as any).deletedAt) continue
      total++
      const isPhysical = Number(s.trackStock) === 1
      if (isPhysical) physical++
      else intellectual++

      const cat = (s.category || "Non classé").trim()
      allCategoriesMap.set(cat, (allCategoriesMap.get(cat) || 0) + 1)
      if (isPhysical) {
        physicalCategoriesMap.set(cat, (physicalCategoriesMap.get(cat) || 0) + 1)
      } else {
        intellectualCategoriesMap.set(cat, (intellectualCategoriesMap.get(cat) || 0) + 1)
      }
    }

    const sortedCategoryNames = Array.from(allCategoriesMap.keys()).sort((a, b) =>
      a.localeCompare(b, "fr", { sensitivity: "base" })
    )

    return {
      total,
      physical,
      intellectual,
      sortedCategoryNames,
      allCategoriesMap,
      physicalCategoriesMap,
      intellectualCategoriesMap,
    }
  }, [services])

  const typeMatchedCount =
    typeFilter === "physical"
      ? serviceCounts.physical
      : typeFilter === "intellectual"
      ? serviceCounts.intellectual
      : serviceCounts.total

  const availableCategories = React.useMemo(() => {
    const activeMap =
      typeFilter === "physical"
        ? serviceCounts.physicalCategoriesMap
        : typeFilter === "intellectual"
        ? serviceCounts.intellectualCategoriesMap
        : serviceCounts.allCategoriesMap

    return serviceCounts.sortedCategoryNames.map((catName) => [
      catName,
      activeMap.get(catName) || 0,
    ] as const)
  }, [serviceCounts, typeFilter])

  const filteredServices = React.useMemo(() => {
    const q = debouncedSearch.toLowerCase().trim()
    const filtered = services.filter((s) => {
      if ((s as any).deletedAt) return false
      if (typeFilter === "physical" && Number(s.trackStock) !== 1) return false
      if (typeFilter === "intellectual" && Number(s.trackStock) === 1) return false
      if (categoryFilter !== "all" && (s.category || "Non classé").trim() !== categoryFilter) {
        return false
      }
      if (!q) return true
      return (
        s.name.toLowerCase().includes(q) ||
        (s.category ?? "").toLowerCase().includes(q) ||
        (s.description ?? "").toLowerCase().includes(q) ||
        (s.stockItemName ?? "").toLowerCase().includes(q)
      )
    })

    if (sortBy === "default") return filtered

    return [...filtered].sort((a, b) => {
      if (sortBy === "price_desc") return (Number(b.unitPrice) || 0) - (Number(a.unitPrice) || 0)
      if (sortBy === "price_asc") return (Number(a.unitPrice) || 0) - (Number(b.unitPrice) || 0)
      if (sortBy === "alpha_desc") {
        return (b.name || "").localeCompare(a.name || "", "fr", { sensitivity: "base" })
      }
      return (a.name || "").localeCompare(b.name || "", "fr", { sensitivity: "base" })
    })
  }, [services, debouncedSearch, typeFilter, categoryFilter, sortBy])

  const totalPages = Math.ceil(filteredServices.length / itemsPerPage) || 1
  const safePage = Math.min(currentPage, Math.max(1, totalPages))
  const paginatedServices = filteredServices.slice(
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

  // M08-024 : après création, afficher la page qui contient le nouveau service.
  const revealCreated = useRevealCreated(filteredServices, itemsPerPage, setCurrentPage, debouncedSearch === searchQuery)

  const handleOpenCreate = () => {
    setEditingService(null)
    setFormData(INITIAL_SERVICE_FORM)
    setIsDialogOpen(true)
  }

  const handleOpenEdit = (service: Service) => {
    setEditingService(service)
    setFormData({
      name: service.name || "",
      description: service.description || "",
      category: (service.category && service.category.trim()) || "Prestation de services",
      unitPrice: Number.isFinite(Number(service.unitPrice)) ? Math.round(Number(service.unitPrice)) : 0,
      trackStock: Boolean(service.trackStock) ? 1 : 0,
      stockItemName: service.stockItemName || "",
      stockQuantity: Number.isFinite(Number(service.stockQuantity)) ? Number(service.stockQuantity) : 0,
      minStockAlert: Number.isFinite(Number(service.minStockAlert)) ? Number(service.minStockAlert) : 5,
      unit: (service.unit && service.unit.trim()) || "Unité",
    })
    setIsDialogOpen(true)
  }

  const handleOpenDetails = (service: Service) => {
    setSelectedService(service)
    setIsDetailsDialogOpen(true)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmitting || submitLockRef.current) return

    if (!formData.name.trim()) {
      toast.error("Le nom du service est requis.")
      return
    }

    const price = Math.round(Number(formData.unitPrice))
    if (!Number.isFinite(price) || price < 0) {
      toast.error("Le prix unitaire doit être un nombre positif ou nul.")
      return
    }

    const validatedData = { ...formData, unitPrice: price }
    submitLockRef.current = true

    if (editingService) {
      const originalService = services.find((s) => s.id === editingService.id)

      setIsSubmitting(true)
      try {
        const response = await updateServiceAction(editingService.id, validatedData)
        if (!response.success) {
          if (response.error === "Forbidden") {
            toast.error("Action refusée : Ce service est protégé ou vous manquez de droits.")
            return
          }
          throw new Error(response.error)
        }

        const normalizedUpdated: Service = {
          ...(response.data as any),
          trackStock: Boolean(response.data.trackStock) ? 1 : 0,
        }
        updateService(editingService.id, normalizedUpdated)
        if (selectedService?.id === editingService.id) {
          setSelectedService(normalizedUpdated)
        }
        void useStore.getState?.()?.refreshStockData?.(true)
        setIsDialogOpen(false)
        setEditingService(null)
        toast.success("Service mis à jour")
      } catch (error) {
        if (originalService) updateService(editingService.id, originalService)
        const msg = error instanceof Error ? error.message : "Erreur inconnue"
        toast.error(`Échec de la modification : ${msg}`)
      } finally {
        setIsSubmitting(false)
        submitLockRef.current = false
      }
    } else {
      const tempId = crypto.randomUUID()
      const serviceToCreate: Service = {
        id: tempId,
        name: validatedData.name.trim(),
        description: validatedData.description?.trim() || "",
        category: validatedData.category,
        unitPrice: validatedData.unitPrice,
        trackStock: validatedData.trackStock || 0,
        stockItemName: validatedData.stockItemName?.trim() || null,
        stockQuantity: validatedData.stockQuantity || 0,
        minStockAlert: validatedData.minStockAlert || 5,
        unit: validatedData.unit || "Unité",
      }

      setIsSubmitting(true)
      try {
        const response = await createService(serviceToCreate)
        if (!response.success) {
          if (response.error === "Forbidden") {
            toast.error("Action refusée : Ce service est protégé ou vous manquez de droits.")
            return
          }
          throw new Error(response.error)
        }

        addService(response.data as Service)
        void useStore.getState?.()?.refreshStockData?.(true)
        // M08-024 : lever ce qui masquerait le nouveau service, puis afficher sa page.
        const created = response.data as Service
        const createdIsPhysical = Number(created.trackStock) === 1
        if (searchQuery.trim() !== "") setSearchQuery("")
        if ((typeFilter === "physical" && !createdIsPhysical) || (typeFilter === "intellectual" && createdIsPhysical)) {
          setTypeFilter("all")
        }
        if (categoryFilter !== "all" && (created.category || "Non classé").trim() !== categoryFilter) {
          setCategoryFilter("all")
        }
        revealCreated(created.id)
        setIsDialogOpen(false)
        setFormData(INITIAL_SERVICE_FORM)
        setSuccessModalData(response.data as Service)
        setSuccessModalOpen(true)
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Erreur inconnue"
        toast.error(`Échec de l'ajout : ${msg}`)
      } finally {
        setIsSubmitting(false)
        submitLockRef.current = false
      }
    }
  }

  const handleDelete = async (id: string) => {
    if (isSubmitting) return

    const serviceToRestore = services.find((s) => s.id === id)
    removeService(id)
    toast.success("Service supprimé")
    setServiceToDeleteId(null)

    setIsSubmitting(true)
    try {
      const response = await deleteService(id)
      if (!response.success) {
        if (response.error === "Forbidden") {
          if (serviceToRestore) addService(serviceToRestore)
          toast.error("Action refusée : Ce service est protégé ou vous manquez de droits.")
          return
        }
        throw new Error(response.error)
      }
      void useStore.getState?.()?.refreshStockData?.(true)
    } catch (error) {
      if (serviceToRestore) addService(serviceToRestore)
      const msg = error instanceof Error ? error.message : "Erreur inconnue"
      toast.error(`Échec de la suppression : ${msg}. Restauration effectuée.`)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      {!isDataLoaded ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-muted-foreground font-medium">Chargement des services...</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col h-full overflow-hidden gap-4">
          <div className="shrink-0 bg-background z-10 space-y-3">
            {!Permissions.manageCatalog(user?.role) && (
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
              title="Catalogue de Services"
              description="Gérez les prestations et tarifs standards de votre entreprise"
              actions={
                <>
                  <Button
                    variant="outline"
                    onClick={() => setIsExportModalOpen(true)}
                    className="gap-2 hidden sm:flex cursor-pointer"
                  >
                    <DownloadCloud className="w-4 h-4" /> Export Excel
                  </Button>
                  {Permissions.manageCatalog(user?.role) && (
                    <Button variant="primary-shadow" className="gap-2 cursor-pointer" onClick={handleOpenCreate}>
                      <Plus className="w-4 h-4" />
                      Nouveau service
                    </Button>
                  )}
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
                      placeholder="Rechercher un service, équipement, catégorie..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9 bg-slate-50/70 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700 focus:bg-white dark:focus:bg-slate-900 text-foreground h-10 rounded-xl"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <Select
                      value={typeFilter}
                      onValueChange={(value) => {
                        setTypeFilter(value as ServiceTypeFilter)
                        setCurrentPage(1)
                      }}
                    >
                      <SelectTrigger
                        aria-label="Filtrer par nature"
                        className="w-full sm:w-[210px] h-10 rounded-xl bg-card border-border text-xs font-medium"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Layers className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          <SelectValue placeholder="Tous les types" />
                        </div>
                      </SelectTrigger>
                      <SelectContent className="bg-card border-border">
                        <SelectItem value="all" className="text-xs font-medium">
                          Tous les types ({serviceCounts.total})
                        </SelectItem>
                        <SelectItem value="physical" className="text-xs">
                          Équipements en stock ({serviceCounts.physical})
                        </SelectItem>
                        <SelectItem value="intellectual" className="text-xs">
                          Prestations &amp; Forfaits ({serviceCounts.intellectual})
                        </SelectItem>
                      </SelectContent>
                    </Select>

                    <Select
                      value={categoryFilter}
                      onValueChange={(value) => {
                        setCategoryFilter(value)
                        setCurrentPage(1)
                      }}
                    >
                      <SelectTrigger
                        aria-label="Filtrer par catégorie"
                        className="w-full sm:w-[220px] h-10 rounded-xl bg-card border-border text-xs font-medium"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Tag className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          <SelectValue placeholder="Toutes les catégories" />
                        </div>
                      </SelectTrigger>
                      <SelectContent className="bg-card border-border max-h-[280px]">
                        <SelectItem value="all" className="text-xs font-medium">
                          Toutes les catégories ({typeMatchedCount})
                        </SelectItem>
                        {availableCategories.map(([catName, count]) => (
                          <SelectItem key={catName} value={catName} className="text-xs">
                            {catName} ({count})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select
                      value={sortBy}
                      onValueChange={(value) => {
                        setSortBy(value as ServiceSortOption)
                        setCurrentPage(1)
                      }}
                    >
                      <SelectTrigger
                        aria-label="Trier les services"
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
                        <SelectItem value="price_desc" className="text-xs">
                          Prix décroissant
                        </SelectItem>
                        <SelectItem value="price_asc" className="text-xs">
                          Prix croissant
                        </SelectItem>
                      </SelectContent>
                    </Select>

                    {(searchQuery || typeFilter !== "all" || categoryFilter !== "all" || sortBy !== "default") && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSearchQuery("")
                          setTypeFilter("all")
                          setCategoryFilter("all")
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
                      {filteredServices.length} service(s)
                    </div>

                    <ViewFormatSelector
                      currentFormat={viewFormat.services || "table"}
                      onFormatChange={(format) => useStore.getState().setViewFormat("services", format)}
                    />
                  </div>
                </div>
              </div>

              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <ServiceViews
                  services={paginatedServices}
                  viewFormat={viewFormat.services || "table"}
                  user={user}
                  searchQuery={searchQuery}
                  onViewDetails={handleOpenDetails}
                  onEdit={handleOpenEdit}
                  onDelete={(id) => setServiceToDeleteId(id)}
                  onOpenCreate={handleOpenCreate}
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

          <ServiceFormDialog
            key={isDialogOpen ? (editingService?.id || "new-service") : "closed-service"}
            isOpen={isDialogOpen}
            onOpenChange={(open) => {
              setIsDialogOpen(open)
              if (!open) setEditingService(null)
            }}
            isEdit={editingService !== null}
            formData={formData}
            onChange={setFormData}
            onSubmit={handleSubmit}
            isSubmitting={isSubmitting}
          />

          <ServiceDeleteDialog
            serviceId={serviceToDeleteId}
            onOpenChange={(open) => !open && setServiceToDeleteId(null)}
            onConfirm={handleDelete}
            isSubmitting={isSubmitting}
          />

          <ServiceDetailsDialog
            isOpen={isDetailsDialogOpen}
            onOpenChange={setIsDetailsDialogOpen}
            service={selectedService}
            user={user}
            onEdit={(service) => {
              setIsDetailsDialogOpen(false)
              handleOpenEdit(service)
            }}
          />

          <CreationSuccessModal
            isOpen={successModalOpen}
            onOpenChange={setSuccessModalOpen}
            title="Service ajouté avec succès"
            subtitle={`La prestation ${successModalData?.name || "ce service"} a été enregistrée au catalogue.`}
            details={[
              { label: "Désignation", value: successModalData?.name || "—" },
              { label: "Catégorie", value: successModalData?.category || "—" },
              { label: "Tarif Standard", value: formatCurrency(successModalData?.unitPrice || 0), isAmount: true },
              {
                label: "Suivi de stock",
                value: successModalData?.trackStock
                  ? `Actif (${successModalData.stockQuantity || 0} ${successModalData.unit || "unités"})`
                  : "Désactivé",
              },
            ]}
            onClose={() => {
              setSuccessModalOpen(false)
              setSuccessModalData(null)
            }}
          />

          <DataExportModal
            open={isExportModalOpen}
            onOpenChange={setIsExportModalOpen}
            defaultScope="services"
            initialEntity="services"
          />
        </div>
      )}
    </>
  )
}
