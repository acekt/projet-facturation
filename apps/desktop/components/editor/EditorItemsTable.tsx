"use client";

import * as React from "react";
import { Plus, Trash2, Search, ChevronDown, AlertTriangle, PackageCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Badge } from "@workspace/ui/components/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover";
import { formatCurrency } from "@/lib/utils";
import type { DraftItem, Service } from "@/lib/store";
import { ServiceFormDialog, type ServiceFormData } from "@/components/pages/services/ServiceFormDialog";
import { createService } from "@/app/actions/service.actions";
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
}

function ServicePicker({
  item,
  services,
  occupiedServicesMap,
  onSelect,
  onOpenCreate,
  disabled,
}: ServicePickerProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");

  const filteredServices = React.useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return services;
    return services.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.category && s.category.toLowerCase().includes(q))
    );
  }, [services, search]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label="Sélectionner une prestation"
          disabled={disabled}
          title="Catalogue de prestations et produits"
          className="flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-card px-3 py-1 text-left text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          <span className={item.description ? "truncate text-foreground" : "truncate text-muted-foreground"}>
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
              className="w-full text-xs bg-transparent border-0 outline-none text-foreground placeholder:text-muted-foreground py-1"
              autoFocus
            />
          </div>
          <div className="max-h-64 overflow-y-auto divide-y divide-border/40 p-1">
            {filteredServices.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                Aucun service trouvé pour &quot;{search}&quot;.
              </div>
            ) : (
              filteredServices.map((s) => {
                const isTracked = Boolean(s.trackStock);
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
                              Rupture de stock
                            </Badge>
                          ) : qty <= minAlert ? (
                            <Badge className="bg-amber-600 hover:bg-amber-600 text-white text-[10px] py-0 px-1.5 font-medium">
                              Stock faible : {qty}
                            </Badge>
                          ) : (
                            <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white text-[10px] py-0 px-1.5 font-medium">
                              Stock dispo : {qty}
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

interface EditorItemsTableProps {
  items: DraftItem[];
  services: Service[];
  onUpdateItem: (id: string, field: keyof DraftItem, value: string | number) => void;
  onAddItem: () => void;
  onRemoveItem: (id: string) => void;
  isSubmitting?: boolean;
}

export function EditorItemsTable({
  items,
  services,
  onUpdateItem,
  onAddItem,
  onRemoveItem,
  isSubmitting,
}: EditorItemsTableProps) {
  const [isServiceFormOpen, setIsServiceFormOpen] = React.useState(false);
  const [isCreatingService, setIsCreatingService] = React.useState(false);
  const [targetItemId, setTargetItemId] = React.useState<string | null>(null);
  const addService = useStore((s) => s.addService);
  // Mission 09, lot 4 : « Nouveau service » n'est proposé qu'à qui peut gérer le catalogue (lib/permissions.ts).
  const canManageCatalog = Permissions.manageCatalog(useStore((s) => s.user?.role));

  const [serviceFormData, setServiceFormData] = React.useState<ServiceFormData>({
    name: "",
    category: "Prestation de services",
    unitPrice: 0,
    description: "",
  });

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreatingService(true);
    try {
      const res = await createService(serviceFormData);
      if (res.success && res.data) {
        addService(res.data as Service);
        if (targetItemId) {
          onUpdateItem(targetItemId, "serviceId", res.data.id);
          onUpdateItem(targetItemId, "description", res.data.name);
          onUpdateItem(targetItemId, "unitPrice", res.data.unitPrice);
        }
        setIsServiceFormOpen(false);
        toast.success("Service créé et ajouté avec succès");
      } else {
        toast.error(res.error || "Erreur lors de la création du service");
      }
    } catch {
      toast.error("Erreur serveur lors de la création du service");
    } finally {
      setIsCreatingService(false);
    }
  };

  return (
    <Card className="bg-card border-border">
      <CardHeader className="pb-4">
        <div className="flex items-center justify-between">
          <CardTitle className="text-foreground font-semibold text-base">
            Prestations & Produits
          </CardTitle>
          <Button
            variant="ghost"
            size="sm"
            onClick={onAddItem}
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
          <div className="grid grid-cols-12 gap-2 md:gap-4 px-4 py-3 bg-secondary/20 rounded-t-lg text-sm font-semibold text-muted-foreground border-b border-border hidden md:grid">
            <div className="col-span-5">
              Description <span className="text-destructive">*</span>
              <button
                type="button"
                onClick={() => {
                  setTargetItemId(items[0]?.id as string || null);
                  setIsServiceFormOpen(true);
                }}
                className="text-[10px] font-bold text-primary hover:underline ml-2 cursor-pointer"
              >
                + Nouveau
              </button>
            </div>
            <div className="col-span-2 text-right">
              Qté <span className="text-destructive">*</span>
            </div>
            <div className="col-span-2 text-right">
              Prix U. (XAF) <span className="text-destructive">*</span>
            </div>
            <div className="col-span-2 text-right pr-2">Total HT</div>
            <div className="col-span-1" />
          </div>

          {items.map((item, itemIdx) => {
            const matchedService = services.find(
              (s) =>
                (item.serviceId && s.id === item.serviceId) ||
                (item.description && s.name.toLowerCase() === item.description.trim().toLowerCase())
            );
            const isTrackedStock = Boolean(matchedService?.trackStock);
            const availableStock = Number(matchedService?.stockQuantity ?? 0);
            const requestedQty = Number(item.quantity ?? 0);
            const isStockExceeded = isTrackedStock && requestedQty > availableStock;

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
                className={`grid grid-cols-12 gap-2 md:gap-4 items-start p-3 rounded-xl border transition-colors ${
                  isStockExceeded
                    ? "bg-amber-500/5 border-amber-500/40"
                    : "bg-muted/30 border-transparent"
                }`}
              >
                <div className="col-span-12 md:col-span-5 space-y-1.5">
                  <ServicePicker
                    item={item}
                    services={services}
                    occupiedServicesMap={occupiedServicesMap}
                    onSelect={(s, occupiedLine) => {
                      if (occupiedLine) {
                        const existingItem = items[occupiedLine - 1];
                        if (existingItem) {
                          const addQty = Number(item.quantity) || 1;
                          const currentQty = Number(existingItem.quantity) || 1;
                          const targetQty = currentQty + addQty;
                          const sStock = Number(s.stockQuantity ?? 0);
                          const isTrk = Boolean(s.trackStock);

                          let finalQty = targetQty;
                          if (isTrk && targetQty > sStock) {
                            finalQty = Math.max(currentQty, sStock);
                            toast.warning(
                              `Cet article figure déjà sur le document (Ligne ${occupiedLine}) : quantité cumulée plafonnée au stock disponible (${sStock}). Veuillez ajuster sa quantité sur la ligne existante.`
                            );
                          } else {
                            toast.warning(
                              `Cet article figure déjà sur le document : sa quantité a été cumulée sur la Ligne ${occupiedLine} (${finalQty} au total).`
                            );
                          }

                          onUpdateItem(existingItem.id as string, "quantity", finalQty);
                          if (items.length > 1) {
                            onRemoveItem(item.id as string);
                          } else {
                            onUpdateItem(item.id as string, "serviceId", s.id);
                            onUpdateItem(item.id as string, "description", s.name);
                            onUpdateItem(item.id as string, "unitPrice", s.unitPrice);
                          }
                          return;
                        }
                      }

                      onUpdateItem(item.id as string, "serviceId", s.id);
                      onUpdateItem(item.id as string, "description", s.name);
                      onUpdateItem(item.id as string, "unitPrice", s.unitPrice);
                    }}
                    onOpenCreate={
                      canManageCatalog
                        ? () => {
                            setTargetItemId(item.id as string);
                            setIsServiceFormOpen(true);
                          }
                        : undefined
                    }
                    disabled={isSubmitting}
                  />
                  {isTrackedStock && matchedService && (
                    <div className="flex items-center gap-1.5 px-1">
                      {isStockExceeded ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          Stock insuffisant : {requestedQty} demandé(s) / {availableStock} en stock (bloqué en facture ferme, autorisé en devis/brouillon)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          <PackageCheck className="w-3.5 h-3.5 shrink-0" />
                          Stock disponible : {availableStock} unité(s)
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="col-span-4 md:col-span-2">
                  <Input
                    type="number"
                    min="0.01"
                    step="any"
                    value={item.quantity ?? 1}
                    onChange={(e) =>
                      onUpdateItem(item.id as string, "quantity", parseFloat(e.target.value) || 0)
                    }
                    className={`text-right tabular-nums bg-card ${
                      isStockExceeded ? "border-amber-500 focus-visible:ring-amber-500" : ""
                    }`}
                    disabled={isSubmitting}
                  />
                </div>
                <div className="col-span-4 md:col-span-2">
                  <Input
                    type="number"
                    min="0"
                    step="1"
                    value={item.unitPrice ?? 0}
                    onChange={(e) =>
                      onUpdateItem(item.id as string, "unitPrice", Math.round(parseFloat(e.target.value) || 0))
                    }
                    className="text-right tabular-nums bg-card"
                    disabled={isSubmitting}
                  />
                </div>
                <div className="col-span-3 md:col-span-2 text-right pt-2 font-semibold tabular-nums whitespace-nowrap">
                  {formatCurrency(item.total)}
                </div>
                <div className="col-span-1 md:col-span-1 text-right">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onRemoveItem(item.id as string)}
                    className="text-muted-foreground hover:text-destructive cursor-pointer"
                    disabled={items.length === 1 || isSubmitting}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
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
