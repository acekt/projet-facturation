"use client";

import * as React from "react";
import { Plus, Trash2, Search, ChevronDown, AlertTriangle, PackageCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card";
import { Button } from "@workspace/ui/components/button";
import { Badge } from "@workspace/ui/components/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover";
import { formatCurrency } from "@/lib/utils";
import type { DraftItem, Service } from "@/lib/store";
import {
  EMPTY_SERVICE_FORM,
  ServiceFormDialog,
  toServiceCreatePayload,
  type ServiceFormData,
} from "@/components/pages/services/ServiceFormDialog";
import { getServiceStockLabel, isTrackedService } from "@/components/pages/services/ServiceViews";
import { NumberField } from "@/components/features/common/NumberField";
import { createService } from "@/app/actions/service.actions";
import { findItemService, type DraftLineProblem } from "@/lib/utils/document-draft";
import { describeActionError, fieldErrorsOf } from "@/lib/utils/action-error";
import { compareText, matchesSearch } from "@/lib/utils/text";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { Permissions } from "@/lib/permissions";

interface ServicePickerProps {
  item: DraftItem;
  services: Service[];
  occupiedServicesMap: Map<string, number>;
  onSelect: (service: Service, occupiedLine?: number) => void;
  /** Absent : création d'article non proposée (catalogue réservé à l'administrateur, mission 09, lot 4). */
  onOpenCreate?: () => void;
  disabled?: boolean;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
}

function ServicePicker({
  item,
  services,
  occupiedServicesMap,
  onSelect,
  onOpenCreate,
  disabled,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedby,
}: ServicePickerProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");

  const filteredServices = React.useMemo(
    () =>
      services
        .filter((s) => matchesSearch(search, s.name, s.category, s.stockItemName))
        .sort((a, b) => compareText(a.name, b.name)),
    [services, search]
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label="Sélectionner une prestation"
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedby}
          disabled={disabled}
          title={item.description || "Catalogue de prestations et produits"}
          className="flex min-h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-card px-3 py-1 text-left text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:border-destructive aria-invalid:ring-destructive/20 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          <span className={item.description ? "line-clamp-2 text-foreground" : "truncate text-muted-foreground"}>
            {item.description || "Sélectionner une prestation..."}
          </span>
          <ChevronDown className="w-4 h-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[380px] p-0 bg-card border-border shadow-xl z-50" align="start">
          <div className="p-2 border-b border-border flex items-center gap-2 bg-muted/20">
            <Search className="w-4 h-4 text-muted-foreground shrink-0 ml-1" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une prestation ou un produit..."
              aria-label="Rechercher une prestation ou un produit"
              className="w-full text-xs bg-transparent border-0 outline-none text-foreground placeholder:text-muted-foreground py-1"
              autoFocus
            />
          </div>
          <div className="max-h-64 overflow-y-auto divide-y divide-border/40 p-1">
            {filteredServices.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                {search.trim() ? `Aucun service trouvé pour « ${search.trim()} ».` : "Aucun service dans le catalogue."}
              </div>
            ) : (
              filteredServices.map((s) => {
                const isTracked = isTrackedService(s);
                const qty = Number(s.stockQuantity ?? 0);
                const minAlert = Number(s.minStockAlert ?? 5);

                const occupiedLine =
                  occupiedServicesMap.get(s.id.toLowerCase()) ||
                  (s.name ? occupiedServicesMap.get(s.name.trim().toLowerCase()) : undefined);

                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      onSelect(s, occupiedLine);
                      setOpen(false);
                      setSearch("");
                    }}
                    className={`w-full text-left p-2.5 rounded-md transition-colors space-y-1.5 cursor-pointer block ${
                      occupiedLine
                        ? "bg-amber-500/5 hover:bg-amber-500/10 border-l-2 border-amber-500"
                        : "hover:bg-muted/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-semibold text-sm truncate ${occupiedLine ? "text-amber-900 dark:text-amber-200" : "text-foreground"}`}>
                        {s.name}
                      </span>
                      {occupiedLine ? (
                        <Badge variant="outline" className="text-[10px] shrink-0 font-medium bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-400/40">
                          Déjà sélectionné (Ligne {occupiedLine})
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] shrink-0 font-medium">
                          {s.category || "Prestation"}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div>
                        {isTracked ? (
                          qty <= 0 ? (
                            <Badge variant="destructive" className="text-[10px] py-0 px-1.5 font-medium">
                              En rupture
                            </Badge>
                          ) : qty <= minAlert ? (
                            <Badge className="bg-amber-600 hover:bg-amber-600 text-white text-[10px] py-0 px-1.5 font-medium">
                              Stock faible : {getServiceStockLabel(s)}
                            </Badge>
                          ) : (
                            <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white text-[10px] py-0 px-1.5 font-medium">
                              En stock : {getServiceStockLabel(s)}
                            </Badge>
                          )
                        ) : (
                          <span className="text-[11px] text-muted-foreground">
                            Prestation sans stock
                          </span>
                        )}
                      </div>
                      <span className="font-bold text-foreground tabular-nums">
                        {formatCurrency(s.unitPrice)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
          {onOpenCreate && (
          <div className="p-2 border-t border-border bg-muted/20">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setOpen(false);
                onOpenCreate();
              }}
              className="w-full justify-start text-xs font-semibold text-primary hover:text-primary hover:bg-primary/10 gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nouveau service</span>
            </Button>
          </div>
          )}
        </PopoverContent>
      </Popover>
  );
}

/** Largeurs fixes, communes à l'en-tête et aux lignes : en douzièmes, un montant de 7 chiffres débordait sur la corbeille. */
const LINE_GRID = "grid grid-cols-12 gap-2 md:gap-3 md:grid-cols-[minmax(0,1fr)_76px_108px_124px_32px]";

interface EditorItemsTableProps {
  items: DraftItem[];
  services: Service[];
  onUpdateItem: (id: string, field: keyof DraftItem, value: string | number) => void;
  /** Ajoute une ligne, vide ou préremplie avec l'article donné. */
  onAddItem: (service?: Service) => void;
  onRemoveItem: (id: string) => void;
  isSubmitting?: boolean;
  /** Problèmes affichés sur les lignes concernées après un enregistrement refusé. */
  problems?: readonly DraftLineProblem[];
  /** Un devis peut dépasser le stock disponible ; une facture émise, non. */
  documentType?: "facture" | "devis";
}

export function EditorItemsTable({
  items,
  services,
  onUpdateItem,
  onAddItem,
  onRemoveItem,
  isSubmitting,
  problems,
  documentType = "facture",
}: EditorItemsTableProps) {
  const [isServiceFormOpen, setIsServiceFormOpen] = React.useState(false);
  const [isCreatingService, setIsCreatingService] = React.useState(false);
  const [targetItemId, setTargetItemId] = React.useState<string | null>(null);
  const addService = useStore((s) => s.addService);
  const refreshStockData = useStore((s) => s.refreshStockData);
  // Mission 09, lot 4 : « Nouveau service » n'est proposé qu'à qui peut gérer le catalogue (lib/permissions.ts).
  const canManageCatalog = Permissions.manageCatalog(useStore((s) => s.user?.role));

  const [serviceFormData, setServiceFormData] = React.useState<ServiceFormData>(EMPTY_SERVICE_FORM);

  const applyService = (itemId: string, service: Service) => {
    onUpdateItem(itemId, "serviceId", service.id);
    onUpdateItem(itemId, "description", service.name);
    onUpdateItem(itemId, "unitPrice", service.unitPrice);
  };

  const openServiceForm = (itemId: string | null) => {
    setServiceFormData(EMPTY_SERVICE_FORM);
    setTargetItemId(itemId);
    setIsServiceFormOpen(true);
  };

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreatingService) return;
    const failure = "Le service n'a pas pu être ajouté.";
    setIsCreatingService(true);
    try {
      const res = await createService(toServiceCreatePayload(serviceFormData));
      if (res.success && res.data) {
        const created = res.data as Service;
        addService(created);
        if (isTrackedService(created)) void refreshStockData(true);
        if (targetItemId) applyService(targetItemId, created);
        else onAddItem(created);
        setIsServiceFormOpen(false);
        toast.success("Service ajouté au catalogue et au document.");
      } else {
        toast.error(describeActionError(res, failure));
        return fieldErrorsOf(res);
      }
    } catch {
      toast.error(failure);
    } finally {
      setIsCreatingService(false);
    }
  };

  /** Choix d'un article déjà présent sur une autre ligne. */
  const selectDuplicate = (item: DraftItem, service: Service, occupiedLine: number) => {
    const existing = items[occupiedLine - 1];
    if (!existing) return;
    // La ligne porte déjà un autre article : on ne la supprime pas, on ne touche à rien.
    if (item.description?.trim()) {
      toast.warning(`« ${service.name} » figure déjà à la ligne ${occupiedLine}. Modifiez sa quantité sur cette ligne.`);
      return;
    }
    const quantity = (Number(existing.quantity) || 0) + (Number(item.quantity) || 1);
    onUpdateItem(existing.id as string, "quantity", quantity);
    if (items.length > 1) onRemoveItem(item.id as string);
    toast.info(`« ${service.name} » figure déjà à la ligne ${occupiedLine} : sa quantité passe à ${quantity}.`);
  };

  return (
    <Card className="bg-card border-border gap-4">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-foreground font-semibold text-base">
            Lignes du document
          </CardTitle>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onAddItem()}
            className="text-primary hover:text-primary hover:bg-primary/10 cursor-pointer"
            disabled={isSubmitting}
          >
            <Plus className="w-4 h-4 mr-1" />
            Ajouter une ligne
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          <div className={`${LINE_GRID} px-3 py-2.5 bg-secondary/20 rounded-t-lg text-xs font-semibold text-muted-foreground border-b border-border hidden md:grid whitespace-nowrap`}>
            <div>
              Désignation <span className="text-destructive">*</span>
              {canManageCatalog && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => openServiceForm((items.find((it) => !it.description?.trim())?.id as string) || null)}
                  className="text-xs font-semibold text-primary hover:underline ml-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  + Nouveau service
                </button>
              )}
            </div>
            <div className="text-right">
              Quantité <span className="text-destructive">*</span>
            </div>
            <div className="text-right">
              Prix unit. HT <span className="text-destructive">*</span>
            </div>
            <div className="text-right">Total HT</div>
            <div />
          </div>

          {items.map((item, itemIdx) => {
            const line = itemIdx + 1;
            const matchedService = findItemService(services, item);
            const isTrackedStock = Boolean(matchedService && isTrackedService(matchedService));
            const availableStock = Number(matchedService?.stockQuantity ?? 0);
            const requestedQty = Number(item.quantity ?? 0);
            const isStockExceeded = isTrackedStock && requestedQty > availableStock;
            const problem = problems?.find((p) => p.itemId === String(item.id));
            const problemId = `document-line-${item.id}-error`;
            const invalidProps = (field: DraftLineProblem["field"]) =>
              problem?.field === field ? { "aria-invalid": true as const, "aria-describedby": problemId } : {};

            const occupiedServicesMap = new Map<string, number>();
            items.forEach((it, idx) => {
              if (it.id === item.id) return;
              const lineNum = idx + 1;
              if (it.serviceId) occupiedServicesMap.set(String(it.serviceId).toLowerCase(), lineNum);
              if (it.description?.trim()) occupiedServicesMap.set(it.description.trim().toLowerCase(), lineNum);
            });

            return (
              <div
                key={item.id}
                className={`${LINE_GRID} items-start p-3 rounded-xl border transition-colors ${
                  problem
                    ? "bg-destructive/5 border-destructive/40"
                    : isStockExceeded
                      ? "bg-amber-500/5 border-amber-500/40"
                      : "bg-muted/30 border-transparent"
                }`}
              >
                <div className="col-span-12 md:col-span-1 min-w-0">
                  <ServicePicker
                    item={item}
                    services={services}
                    occupiedServicesMap={occupiedServicesMap}
                    onSelect={(s, occupiedLine) => {
                      if (occupiedLine) selectDuplicate(item, s, occupiedLine);
                      else applyService(item.id as string, s);
                    }}
                    onOpenCreate={canManageCatalog ? () => openServiceForm(item.id as string) : undefined}
                    disabled={isSubmitting}
                    {...invalidProps("service")}
                  />
                </div>
                <div className="col-span-4 md:col-span-1">
                  <NumberField
                    aria-label={`Quantité, ligne ${line}`}
                    value={item.quantity}
                    decimals={!isTrackedStock}
                    onValueChange={(value) => onUpdateItem(item.id as string, "quantity", value)}
                    className={`text-right tabular-nums bg-card ${
                      isStockExceeded ? "border-amber-500 focus-visible:ring-amber-500" : ""
                    }`}
                    disabled={isSubmitting}
                    {...invalidProps("quantity")}
                  />
                </div>
                <div className="col-span-4 md:col-span-1">
                  <NumberField
                    aria-label={`Prix unitaire en FCFA, ligne ${line}`}
                    value={item.unitPrice}
                    onValueChange={(value) => onUpdateItem(item.id as string, "unitPrice", value)}
                    className="text-right tabular-nums bg-card"
                    disabled={isSubmitting}
                    {...invalidProps("unitPrice")}
                  />
                </div>
                <div className="col-span-3 md:col-span-1 text-right pt-2 text-sm font-semibold tabular-nums whitespace-nowrap">
                  {formatCurrency(item.total)}
                </div>
                <div className="col-span-1 md:col-span-1 text-right">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onRemoveItem(item.id as string)}
                    className="text-muted-foreground hover:text-destructive cursor-pointer"
                    aria-label={`Supprimer la ligne ${line}`}
                    disabled={items.length === 1 || isSubmitting}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
                {(problem || (isTrackedStock && matchedService)) && (
                  <div className="col-span-full space-y-1">
                    {problem && (
                      <p id={problemId} role="alert" className="px-1 text-xs text-destructive">
                        {problem.message}
                      </p>
                    )}
                    {isTrackedStock && matchedService && (
                      <div className="flex items-center gap-1.5 px-1">
                        {isStockExceeded ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            {`Stock insuffisant : ${requestedQty} demandé${requestedQty > 1 ? "s" : ""}, ${getServiceStockLabel(matchedService)} en stock. `}
                            {documentType === "devis"
                              ? "Réapprovisionnement nécessaire avant facturation."
                              : "Émission impossible ; le brouillon reste possible."}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                            <PackageCheck className="w-3.5 h-3.5 shrink-0" />
                            En stock : {getServiceStockLabel(matchedService)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
      <ServiceFormDialog
        isEdit={false}
        isOpen={isServiceFormOpen}
        onOpenChange={setIsServiceFormOpen}
        formData={serviceFormData}
        onChange={setServiceFormData}
        onSubmit={handleCreateService}
        isSubmitting={isCreatingService}
      />
    </Card>
  );
}
