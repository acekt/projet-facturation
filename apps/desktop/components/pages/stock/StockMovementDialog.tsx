"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { FieldRow, focusFirstInvalid } from "@/components/features/common/FieldRow";
import { NumberField } from "@/components/features/common/NumberField";
import { SearchPicker } from "@/components/features/common/SearchPicker";
import { SegmentedControl } from "@/components/features/common/SegmentedControl";
import { ServiceIcon } from "@/components/pages/services/ServiceIcon";
import { formatStockQuantity, getStockItemName, getStockQuantity } from "@/lib/utils/stock-item";
import { matchesSearch } from "@/lib/utils/text";
import type { StockItem } from "./stock-movements";
import { useRecordMovement } from "./useRecordMovement";

export interface MovementRequest {
  /** Absent : l'article se choisit dans la fenêtre. */
  itemId?: string;
}

interface StockMovementDialogProps {
  request: MovementRequest | null;
  onOpenChange: (open: boolean) => void;
  items: StockItem[];
  onRecorded: () => void;
}

const matchesItem = (item: StockItem, query: string) => matchesSearch(query, getStockItemName(item), item.name, item.category);

/** Entrée ou sortie d'un article, avec son motif. Le mouvement est enregistré au nom de la personne connectée. */
export function StockMovementDialog({ request, onOpenChange, items, onRecorded }: StockMovementDialogProps) {
  const [direction, setDirection] = React.useState<"in" | "out">("in");
  const [itemId, setItemId] = React.useState<string | null>(null);
  const [quantity, setQuantity] = React.useState(1);
  const [notes, setNotes] = React.useState("");
  const [attempted, setAttempted] = React.useState(false);
  const { record, isSaving } = useRecordMovement();
  const isOpen = request !== null;

  React.useEffect(() => {
    if (!request) return;
    setDirection("in");
    setItemId(request.itemId ?? null);
    setQuantity(1);
    setNotes("");
    setAttempted(false);
  }, [request]);

  // L'article suit la liste : une vente faite entre-temps met à jour la quantité disponible affichée.
  const item = items.find((candidate) => candidate.id === itemId) ?? null;
  const isEntry = direction === "in";
  const available = item ? getStockQuantity(item) : 0;
  const nextStock = available + (isEntry ? quantity : -quantity);
  const exceedsStock = Boolean(item) && !isEntry && quantity > available;
  const itemError = attempted && !item ? "Choisissez l'article concerné." : null;
  const quantityError = exceedsStock
    ? `Il ne reste que ${formatStockQuantity(available, item?.unit)} en stock.`
    : attempted && quantity < 1
      ? "Indiquez une quantité d'au moins 1."
      : null;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAttempted(true);
    if (!item || quantity < 1 || exceedsStock) {
      focusFirstInvalid(event.currentTarget);
      return;
    }
    const result = await record(item.id, isEntry ? quantity : -quantity, notes);
    if (!result) return;
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success(`${isEntry ? "Entrée" : "Sortie"} enregistrée\u00a0: ${getStockItemName(item)}, ${formatStockQuantity(result.newStock, item.unit)} en stock.`);
    onRecorded();
    onOpenChange(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => (open || !isSaving) && onOpenChange(open)}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{isEntry ? "Entrée de stock" : "Sortie de stock"}</DialogTitle>
          <DialogDescription>Le mouvement est enregistré à votre nom.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <SegmentedControl
            label="Sens du mouvement"
            options={[
              { value: "in", label: "Entrée" },
              { value: "out", label: "Sortie" },
            ]}
            value={direction}
            onChange={setDirection}
            className="[&>button]:flex-1"
          />
          <FieldRow id="stock-item" label="Article" required error={itemError}>
            {(aria) => (
              <SearchPicker
                label="Rechercher un article"
                items={items}
                keyOf={(candidate) => candidate.id}
                matches={matchesItem}
                onSelect={(candidate) => setItemId(candidate.id)}
                empty={(query) => (query ? `Aucun article trouvé pour «\u00a0${query}\u00a0».` : "Aucun article suivi en stock.")}
                renderItem={(candidate) => (
                  <>
                    <ServiceIcon service={candidate} className="size-8 rounded-lg" />
                    <span className="min-w-0 flex-1 truncate">{getStockItemName(candidate)}</span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">{formatStockQuantity(getStockQuantity(candidate), candidate.unit)}</span>
                  </>
                )}
                trigger={
                  <Button type="button" variant="outline" {...aria} disabled={isSaving} className="w-full justify-start px-3.5 font-medium aria-invalid:border-destructive">
                    {item ? <ServiceIcon service={item} className="size-7 rounded-md" /> : null}
                    <span className={item ? "min-w-0 flex-1 truncate text-left" : "min-w-0 flex-1 truncate text-left text-muted-foreground"}>
                      {item ? getStockItemName(item) : "Choisir un article"}
                    </span>
                    <ChevronDown className="text-muted-foreground" />
                  </Button>
                }
              />
            )}
          </FieldRow>
          <FieldRow
            id="stock-quantity"
            label={isEntry ? "Quantité à ajouter" : "Quantité à retirer"}
            required
            error={quantityError}
            hint={quantityError || !item ? undefined : `En stock\u00a0: ${formatStockQuantity(available, item.unit)}. Après\u00a0: ${formatStockQuantity(nextStock, item.unit)}.`}
          >
            {(aria) => <NumberField {...aria} value={quantity} onValueChange={setQuantity} emptyWhenZero className="tabular-nums" disabled={isSaving} />}
          </FieldRow>
          <FieldRow id="stock-notes" label="Motif" optional>
            {(aria) => (
              <Input
                {...aria}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder={isEntry ? "Livraison fournisseur, retour client" : "Casse, usage interne"}
                maxLength={500}
                disabled={isSaving}
              />
            )}
          </FieldRow>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
              Annuler
            </Button>
            <Button type="submit" disabled={isSaving || exceedsStock}>
              {isSaving ? "Enregistrement…" : isEntry ? "Enregistrer l'entrée" : "Enregistrer la sortie"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
