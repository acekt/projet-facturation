"use client";

import * as React from "react";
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
import { recordStockMovement } from "@/app/actions/stock.actions";
import { FieldRow, focusFirstInvalid } from "@/components/features/common/FieldRow";
import { NumberField } from "@/components/features/common/NumberField";
import { describeActionError } from "@/lib/utils/action-error";
import { formatStockQuantity } from "@/lib/utils/stock-item";

interface StockMovementDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  serviceId: string | null;
  serviceName: string;
  type: "INVENTORY_IN" | "INVENTORY_OUT" | null;
  availableStock: number;
  unit?: string | null;
  onSuccess: () => void;
}

export function StockMovementDialog({
  isOpen,
  onOpenChange,
  serviceId,
  serviceName,
  type,
  availableStock,
  unit,
  onSuccess,
}: StockMovementDialogProps) {
  const [quantity, setQuantity] = React.useState(1);
  const [notes, setNotes] = React.useState("");
  const [attempted, setAttempted] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const lockRef = React.useRef(false);

  const isEntry = type === "INVENTORY_IN";
  const nextStock = availableStock + (isEntry ? quantity : -quantity);
  const exceedsStock = !isEntry && quantity > availableStock;
  const error = exceedsStock
    ? `Il ne reste que ${formatStockQuantity(availableStock, unit)} en stock.`
    : attempted && quantity < 1
      ? "Indiquez une quantité d'au moins 1."
      : null;

  React.useEffect(() => {
    if (!isOpen) return;
    setQuantity(1);
    setNotes("");
    setAttempted(false);
  }, [isOpen, serviceId, type]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!serviceId || !type || lockRef.current) return;
    setAttempted(true);
    if (quantity < 1 || exceedsStock) {
      focusFirstInvalid(e.currentTarget);
      return;
    }

    const failure = "Le mouvement de stock n'a pas pu être enregistré.";
    lockRef.current = true;
    setIsSubmitting(true);
    try {
      const res = await recordStockMovement({ serviceId, type, quantity, notes: notes.trim() || undefined });
      if (!res.success) {
        toast.error(describeActionError(res, failure));
        return;
      }
      toast.success(`${isEntry ? "Entrée" : "Sortie"} enregistrée : ${serviceName}, ${formatStockQuantity(nextStock, unit)} en stock.`);
      onSuccess();
      onOpenChange(false);
    } catch {
      toast.error(failure);
    } finally {
      lockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (open || !isSubmitting) onOpenChange(open); }}>
      <DialogContent className="bg-card border-border sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-foreground">{isEntry ? "Entrée de stock" : "Sortie de stock"}</DialogTitle>
          <DialogDescription>
            {serviceName}. Le mouvement est enregistré à votre nom.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <FieldRow
            id="stock-quantity"
            label={isEntry ? "Quantité à ajouter" : "Quantité à retirer"}
            required
            error={error}
            hint={
              error
                ? undefined
                : `En stock : ${formatStockQuantity(availableStock, unit)}. Après : ${formatStockQuantity(nextStock, unit)}.`
            }
          >
            {(aria) => (
              <NumberField
                {...aria}
                value={quantity}
                onValueChange={setQuantity}
                emptyWhenZero
                autoFocus
                className="bg-secondary/50 border-border tabular-nums"
                disabled={isSubmitting}
              />
            )}
          </FieldRow>
          <FieldRow id="stock-notes" label="Motif" optional>
            {(aria) => (
              <Input
                {...aria}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={isEntry ? "Livraison fournisseur, inventaire…" : "Casse, usage interne, inventaire…"}
                maxLength={500}
                className="bg-secondary/50 border-border"
                disabled={isSubmitting}
              />
            )}
          </FieldRow>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting} className="cursor-pointer">
              Annuler
            </Button>
            <Button type="submit" disabled={isSubmitting || exceedsStock} className="cursor-pointer">
              {isSubmitting ? "Enregistrement…" : isEntry ? "Enregistrer l'entrée" : "Enregistrer la sortie"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
