"use client";

import * as React from "react";
import { Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { PopoverHeading } from "@workspace/ui/components/popover-parts";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@workspace/ui/components/select";
import { NumberField } from "@/components/features/common/NumberField";
import { formatNumberOnly } from "@/lib/utils";
import { formatStockQuantity, getStockItemName, getStockQuantity, stockUnitSuffix } from "@/lib/utils/stock-item";
import { COUNT_REASON, type StockItem } from "./stock-movements";
import { useRecordMovement } from "./useRecordMovement";

const OTHER = "Autre motif";

/** Un motif n'est proposé que dans le sens où il a un sens : une livraison n'enlève rien au stock. */
const REASONS: ReadonlyArray<{ label: string; when: (delta: number) => boolean }> = [
  { label: COUNT_REASON, when: () => true },
  { label: "Livraison fournisseur", when: (delta) => delta >= 0 },
  { label: "Retour d'un client", when: (delta) => delta >= 0 },
  { label: "Casse ou perte", when: (delta) => delta <= 0 },
  { label: "Usage interne", when: (delta) => delta <= 0 },
  { label: OTHER, when: () => true },
];

/** « Ajuster » : on écrit la quantité réelle, l'application enregistre la différence avec son motif et son auteur. */
export function AdjustStockPopover({ item, trigger, onRecorded }: { item: StockItem; trigger: React.ReactElement; onRecorded: () => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      {/* À côté de la carte : la quantité que l'on corrige reste visible. */}
      <PopoverContent side="right" align="end" className="w-[290px]" aria-label={`Ajuster le stock : ${getStockItemName(item)}`}>
        <AdjustForm item={item} onDone={() => { setOpen(false); onRecorded(); }} />
      </PopoverContent>
    </Popover>
  );
}

function AdjustForm({ item, onDone }: { item: StockItem; onDone: () => void }) {
  const fieldId = React.useId();
  const name = getStockItemName(item);
  const current = getStockQuantity(item);
  const [quantity, setQuantity] = React.useState(current);
  const [reason, setReason] = React.useState(COUNT_REASON);
  const [detail, setDetail] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const { record, isSaving } = useRecordMovement();

  const delta = quantity - current;
  const reasons = REASONS.filter((option) => option.when(delta));
  const chosen = reasons.some((option) => option.label === reason) ? reason : COUNT_REASON;
  const change = (next: number) => {
    setQuantity(Math.max(0, next));
    setError(null);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const result = await record(item.id, delta, chosen === OTHER ? detail.trim() || OTHER : chosen);
    if (!result) return;
    if ("error" in result) {
      setError(result.error);
      return;
    }
    toast.success(`${name}\u00a0: ${formatStockQuantity(result.newStock, item.unit)} en stock.`);
    onDone();
  };

  return (
    <form onSubmit={submit} noValidate>
      <PopoverHeading title="Ajuster le stock" hint="Le mouvement est signé à votre nom." />
      <div className="mt-1.5 flex h-[52px] items-center rounded-xl bg-surface-sunken px-1 shadow-[inset_0_0_0_1px_var(--border)] focus-within:shadow-[inset_0_0_0_2px_var(--ring)]">
        <Button type="button" variant="ghost" size="icon" className="text-primary" disabled={quantity <= 0 || isSaving} onClick={() => change(quantity - 1)}>
          <Minus />
          <span className="sr-only">Retirer 1</span>
        </Button>
        <NumberField
          aria-label="Nouvelle quantité"
          aria-describedby={`${fieldId}-ecart`}
          value={quantity}
          onValueChange={change}
          disabled={isSaving}
          className="h-full min-w-0 flex-1 border-transparent bg-transparent px-1 text-center text-[22px] font-bold tabular-nums shadow-none hover:border-transparent focus-visible:border-transparent focus-visible:shadow-none focus-visible:ring-0 focus-visible:outline-none"
        />
        <Button type="button" variant="ghost" size="icon" className="text-primary" disabled={isSaving} onClick={() => change(quantity + 1)}>
          <Plus />
          <span className="sr-only">Ajouter 1</span>
        </Button>
      </div>
      <p id={`${fieldId}-ecart`} aria-live="polite" className="pt-1.5 text-center text-sm text-muted-foreground tabular-nums">
        {delta === 0 ? "Quantité actuelle" : `${formatNumberOnly(Math.abs(delta))} de ${delta > 0 ? "plus" : "moins"} que les ${formatNumberOnly(current)} attendus`}
      </p>

      <Label htmlFor={`${fieldId}-motif`} className="pt-2.5 pb-1.5">Motif</Label>
      <Select value={chosen} onValueChange={setReason} disabled={isSaving}>
        <SelectTrigger id={`${fieldId}-motif`} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {reasons.map((option) => (
            <SelectItem key={option.label} value={option.label}>{option.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {chosen === OTHER && (
        <Input
          aria-label="Précisez le motif"
          placeholder="Précisez le motif"
          value={detail}
          onChange={(event) => setDetail(event.target.value)}
          maxLength={500}
          disabled={isSaving}
          className="mt-2"
        />
      )}
      {error && <p role="alert" className="pt-2 text-sm text-pretty text-destructive">{error}</p>}
      <Button type="submit" className="mt-3.5 w-full" disabled={delta === 0 || isSaving}>
        {isSaving ? "Enregistrement…" : `Enregistrer ${formatNumberOnly(quantity)} ${stockUnitSuffix(item.unit)}`}
      </Button>
    </form>
  );
}
