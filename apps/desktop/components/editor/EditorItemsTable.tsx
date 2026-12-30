"use client";

import * as React from "react";
import { ChevronDown, PackageSearch, Plus, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { PopoverChoice } from "@workspace/ui/components/popover-parts";
import { createService } from "@/app/actions/service.actions";
import { NumberField } from "@/components/features/common/NumberField";
import { QuantityField } from "@/components/features/common/QuantityField";
import { SearchPicker } from "@/components/features/common/SearchPicker";
import { STOCK_LOOK } from "@/components/features/common/StockLevel";
import {
  EMPTY_SERVICE_FORM,
  ServiceFormDialog,
  toServiceCreatePayload,
  type ServiceFormData,
} from "@/components/pages/services/ServiceFormDialog";
import { categoryOf, isTrackedService, ServiceIcon } from "@/components/pages/services/ServiceIcon";
import { Permissions } from "@/lib/permissions";
import { useStore, type DraftItem, type Service } from "@/lib/store";
import { cn, formatCurrency, formatNumberOnly } from "@/lib/utils";
import { describeActionError, fieldErrorsOf } from "@/lib/utils/action-error";
import { findItemService, type DraftLineProblem } from "@/lib/utils/document-draft";
import { plural } from "@/lib/utils/french";
import { formatStockQuantity, getStockLevel, getStockQuantity, stockUnitSuffix } from "@/lib/utils/stock-item";
import { compareText, matchesSearch } from "@/lib/utils/text";

/** Colonnes communes à l'en-tête et aux lignes. Sous 560 px, la désignation passe au-dessus des chiffres. */
const LINE_GRID =
  "grid grid-cols-[--spacing(30.5)_--spacing(24)_minmax(0,1fr)_--spacing(9)] items-center gap-x-3 @min-[500px]/lignes:grid-cols-[minmax(0,1fr)_--spacing(30.5)_--spacing(24)_--spacing(26)_--spacing(9)]";

const matchesService = (service: Service, query: string) => matchesSearch(query, service.name, service.category, service.stockItemName);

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
  isSubmitting = false,
  problems,
  documentType = "facture",
}: EditorItemsTableProps) {
  const [isServiceFormOpen, setIsServiceFormOpen] = React.useState(false);
  const [isCreatingService, setIsCreatingService] = React.useState(false);
  const [serviceFormData, setServiceFormData] = React.useState<ServiceFormData>(EMPTY_SERVICE_FORM);
  /** Ligne qui recevra le service créé ; `null` : une nouvelle ligne. */
  const [targetItemId, setTargetItemId] = React.useState<string | null>(null);
  const addService = useStore((s) => s.addService);
  const refreshStockData = useStore((s) => s.refreshStockData);
  // Mission 09, lot 4 : « Nouveau service » n'est proposé qu'à qui peut gérer le catalogue (lib/permissions.ts).
  const canManageCatalog = Permissions.manageCatalog(useStore((s) => s.user?.role));

  const listRef = React.useRef<HTMLOListElement>(null);
  /** Ligne dont la quantité est à saisir une fois l'article choisi. */
  const nextLineRef = React.useRef(0);
  const focusQuantity = () => listRef.current?.children[nextLineRef.current]?.querySelector<HTMLElement>("[data-quantity]");

  const catalog = React.useMemo(() => [...services].sort((a, b) => compareText(a.name, b.name)), [services]);
  const lineServices = items.map((item) => findItemService(services, item));
  /** Ligne (à partir de 1) qui porte déjà cet article, hors de la ligne donnée. */
  const lineOf = (service: Service, exceptIndex = -1) => lineServices.findIndex((other, index) => index !== exceptIndex && other?.id === service.id) + 1;

  const applyService = (itemId: string, service: Service) => {
    onUpdateItem(itemId, "serviceId", service.id);
    onUpdateItem(itemId, "description", service.name);
    onUpdateItem(itemId, "unitPrice", service.unitPrice);
  };

  /** L'article figure déjà plus haut : sa quantité augmente, on n'écrit pas deux fois la même ligne. */
  const mergeInto = (line: number, service: Service, added: number) => {
    const existing = items[line - 1];
    const quantity = (Number(existing.quantity) || 0) + added;
    onUpdateItem(String(existing.id), "quantity", quantity);
    toast.info(`«\u00a0${service.name}\u00a0» figure déjà à la ligne ${line}\u00a0: sa quantité passe à ${quantity.toLocaleString("fr-FR")}.`);
  };

  const chooseForNewLine = (service: Service) => {
    const line = lineOf(service);
    nextLineRef.current = line ? line - 1 : items.length;
    if (line) mergeInto(line, service, 1);
    else onAddItem(service);
  };

  const chooseForLine = (index: number, service: Service) => {
    const item = items[index];
    const line = lineOf(service, index);
    nextLineRef.current = index;
    if (!line) return applyService(String(item.id), service);
    // La ligne porte déjà un autre article : on ne la supprime pas, on ne touche à rien.
    if (item.description?.trim()) {
      toast.warning(`«\u00a0${service.name}\u00a0» figure déjà à la ligne ${line}. Modifiez sa quantité sur cette ligne.`);
      return;
    }
    mergeInto(line, service, Number(item.quantity) || 1);
    onRemoveItem(String(item.id));
    nextLineRef.current = line - 1 - (index < line - 1 ? 1 : 0);
  };

  const openServiceForm = (itemId: string | null, name: string) => {
    // La recherche sans résultat devient le nom proposé.
    setServiceFormData({ ...EMPTY_SERVICE_FORM, name: catalog.some((service) => matchesService(service, name)) ? "" : name });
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

  /** Bulle de recherche dans le catalogue, pour une ligne (`index`) ou pour en ajouter une. */
  const catalogPicker = (index: number | null, trigger: React.ReactElement) => (
    <SearchPicker
      label="Rechercher une prestation ou un produit"
      items={catalog}
      keyOf={(service) => service.id}
      matches={matchesService}
      onSelect={(service) => (index === null ? chooseForNewLine(service) : chooseForLine(index, service))}
      focusAfterSelect={focusQuantity}
      empty={(query) => (query ? `Aucun service trouvé pour «\u00a0${query}\u00a0».` : "Aucun service dans le catalogue.")}
      renderItem={(service) => <ServiceChoice service={service} line={lineOf(service, index ?? -1)} />}
      footer={
        canManageCatalog
          ? (close, query) => (
              <PopoverChoice
                icon={Plus}
                title="Nouveau service"
                hint="Il s'ajoute au catalogue et à ce document"
                onClick={() => {
                  close();
                  openServiceForm(index === null ? null : String(items[index].id), query);
                }}
              />
            )
          : undefined
      }
      className="w-110"
      trigger={trigger}
    />
  );

  const hasEmptyLine = items.some((item) => !item.description?.trim());

  return (
    <section aria-labelledby="document-lines" className="@container/lignes">
      <h2 id="document-lines" className="sr-only">Lignes du document</h2>
      <div aria-hidden="true" className={cn(LINE_GRID, "hidden border-b border-border pb-2 text-xs font-semibold text-muted-foreground @min-[500px]/lignes:grid")}>
        <span>Article ou service</span>
        <span>Quantité</span>
        <span className="pr-2.5 text-right">Prix unitaire</span>
        <span className="text-right">Montant HT</span>
      </div>

      <ol ref={listRef} className="divide-y divide-border">
        {items.map((item, index) => {
          const line = index + 1;
          const service = lineServices[index];
          const isTracked = Boolean(service && isTrackedService(service));
          const available = service ? getStockQuantity(service) : 0;
          const requested = Number(item.quantity) || 0;
          const isShort = isTracked && requested > available;
          const problem = problems?.find((p) => p.itemId === String(item.id));
          const problemId = `document-line-${item.id}-error`;
          const invalid = (field: DraftLineProblem["field"]) =>
            problem?.field === field ? { "aria-invalid": true as const, "aria-describedby": problemId } : {};
          const isEmpty = !item.description?.trim();

          return (
            <li key={item.id} className="py-2.5">
              <div className={LINE_GRID}>
                <div className={cn("col-span-3 min-w-0 @min-[500px]/lignes:col-span-1", isEmpty && "@min-[500px]/lignes:col-span-4")}>
                  {catalogPicker(
                    index,
                    <button
                      type="button"
                      role="combobox"
                      aria-label="Sélectionner une prestation"
                      disabled={isSubmitting}
                      {...invalid("service")}
                      className={cn(
                        "group relative flex w-full items-center gap-3 rounded-lg text-left transition-colors focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-ring enabled:cursor-pointer",
                        isEmpty
                          ? "min-h-11 border border-dashed border-input px-4 text-sm text-muted-foreground enabled:hover:border-primary enabled:hover:bg-surface-hover aria-invalid:border-destructive"
                          : "-ml-2.5 min-h-(--commande) py-1 pl-2.5 enabled:hover:bg-surface-hover aria-invalid:ring-2 aria-invalid:ring-destructive"
                      )}
                    >
                      {isEmpty ? (
                        <>
                          <PackageSearch aria-hidden="true" className="size-4.5 shrink-0 text-primary" />
                          <span className="min-w-0 flex-1 truncate">Sélectionner une prestation</span>
                        </>
                      ) : (
                        <span className="min-w-0 flex-1" title={item.description}>
                          <span className="line-clamp-2 text-sm leading-snug font-semibold text-pretty text-foreground">{item.description}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {!service ? "Hors catalogue" : isTracked ? `${available.toLocaleString("fr-FR")} ${stockUnitSuffix(service.unit)}` : "Service"}
                          </span>
                        </span>
                      )}
                      {isEmpty ? (
                        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                      ) : (
                        // Par-dessus la fin du nom, au survol seulement : le nom garde toute la largeur de sa colonne.
                        <span aria-hidden="true" className="absolute inset-y-1 right-0 flex w-8 items-center justify-center rounded-r-lg bg-surface-hover opacity-0 group-focus-visible:opacity-100 group-enabled:group-hover:opacity-100">
                          <ChevronDown className="size-4 text-muted-foreground" />
                        </span>
                      )}
                    </button>
                  )}
                </div>
                {!isEmpty && (
                  <>
                    <QuantityField
                      line={line}
                      value={requested}
                      decimals={!isTracked}
                      disabled={isSubmitting}
                      onChange={(value) => onUpdateItem(String(item.id), "quantity", value)}
                      className="row-start-2 @min-[500px]/lignes:row-start-auto"
                      {...invalid("quantity")}
                    />
                    <NumberField
                      aria-label={`Prix unitaire en FCFA, ligne ${line}`}
                      value={item.unitPrice}
                      onValueChange={(value) => onUpdateItem(String(item.id), "unitPrice", value)}
                      className="row-start-2 border-border px-2.5 text-right tabular-nums @min-[500px]/lignes:row-start-auto"
                      disabled={isSubmitting}
                      {...invalid("unitPrice")}
                    />
                    <span className="col-span-2 row-start-2 text-right font-bold whitespace-nowrap tabular-nums @min-[500px]/lignes:col-span-1 @min-[500px]/lignes:row-start-auto">
                      {formatNumberOnly(item.total)}
                    </span>
                  </>
                )}
                {!isSubmitting && (!isEmpty || items.length > 1) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onRemoveItem(String(item.id))}
                    aria-label={`Supprimer la ligne ${line}`}
                    title="Supprimer la ligne"
                    className="col-start-4 row-start-1 text-muted-foreground hover:bg-corail-soft hover:text-corail-ink @min-[500px]/lignes:col-start-5"
                  >
                    <X />
                  </Button>
                )}
              </div>
              {problem && (
                <p id={problemId} role="alert" className="pt-1.5 text-sm font-medium text-destructive">
                  {problem.message}
                </p>
              )}
              {isShort && service && (
                <p className={cn("flex items-start gap-2 pt-1.5 text-sm font-medium", documentType === "devis" ? "text-ambre-ink" : "text-corail-ink")}>
                  <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  <span>
                    {`Stock insuffisant\u00a0: ${requested.toLocaleString("fr-FR")} demandé${plural(requested)}, ${formatStockQuantity(available, service.unit)} en stock. `}
                    {documentType === "devis" ? "Réapprovisionnement nécessaire avant facturation." : "Émission impossible\u00a0; le brouillon reste possible."}
                  </span>
                </p>
              )}
            </li>
          );
        })}
      </ol>

      {!hasEmptyLine && !isSubmitting && (
        <div className="pt-3">
          {catalogPicker(
            null,
            <Button type="button" variant="soft">
              <Plus /> Ajouter un article
            </Button>
          )}
        </div>
      )}

      <ServiceFormDialog
        isEdit={false}
        isOpen={isServiceFormOpen}
        onOpenChange={setIsServiceFormOpen}
        formData={serviceFormData}
        onChange={setServiceFormData}
        onSubmit={handleCreateService}
        isSubmitting={isCreatingService}
      />
    </section>
  );
}

/** Un article du catalogue : son nom, ce qu'il en reste, son prix. */
function ServiceChoice({ service, line }: { service: Service; line: number }) {
  const level = isTrackedService(service) ? getStockLevel(service) : null;
  const quantity = formatStockQuantity(getStockQuantity(service), service.unit);
  return (
    <>
      <ServiceIcon service={service} className="size-9 rounded-md" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 leading-snug font-semibold">{service.name}</span>
        <span
          className={cn(
            "block truncate text-xs",
            line ? "font-semibold text-violet-ink" : level === "low_stock" ? "text-ambre-ink" : level === "out_of_stock" ? "text-corail-ink" : "text-muted-foreground"
          )}
        >
          {line
            ? `Déjà à la ligne ${line}`
            : level === null
              ? categoryOf(service)
              : level === "out_of_stock"
                ? STOCK_LOOK.out_of_stock.label
                : `${STOCK_LOOK[level].label}\u00a0: ${quantity}`}
        </span>
      </span>
      <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(service.unitPrice)}</span>
    </>
  );
}
