"use client";

import * as React from "react";
import { ClipboardCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { IconBubble } from "@workspace/ui/components/icon-tile";
import { Input } from "@workspace/ui/components/input";
import { SearchBar } from "@workspace/ui/components/search-bar";
import { StatusPill } from "@workspace/ui/components/status-badge";
import { DetailsDialog } from "@/components/features/common/DetailsDialog";
import { ServiceIcon } from "@/components/pages/services/ServiceIcon";
import { formatNumberOnly } from "@/lib/utils";
import { plural } from "@/lib/utils/french";
import { formatStockQuantity, getStockItemName, getStockQuantity } from "@/lib/utils/stock-item";
import { compareText, matchesSearch } from "@/lib/utils/text";
import { COUNT_REASON, countDifferences, type StockItem } from "./stock-movements";
import { useRecordMovement } from "./useRecordMovement";

interface StockCountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: StockItem[];
  onRecorded: () => void;
}

const digits = (value: string) => value.replace(/\D/g, "").slice(0, 7);

/**
 * Inventaire : on écrit ce qui a été compté, seuls les écarts sont enregistrés, chacun comme un mouvement signé. Ce qui est
 * saisi reste en place si la fenêtre est refermée avant l'enregistrement.
 */
export function StockCountDialog({ open, onOpenChange, items, onRecorded }: StockCountDialogProps) {
  const [counted, setCounted] = React.useState<Record<string, string>>({});
  const [query, setQuery] = React.useState("");
  const [isApplying, setIsApplying] = React.useState(false);
  const { record } = useRecordMovement();

  const sorted = React.useMemo(() => [...items].sort((a, b) => compareText(getStockItemName(a), getStockItemName(b))), [items]);
  const shown = sorted.filter((item) => matchesSearch(query, getStockItemName(item), item.name, item.category));
  const { checked, differences } = countDifferences(sorted, counted);

  const finish = () => {
    setCounted({});
    setQuery("");
    onOpenChange(false);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isApplying || checked === 0) return;
    if (differences.length === 0) {
      toast.success(`Inventaire terminé\u00a0: ${formatNumberOnly(checked)} article${plural(checked)} compté${plural(checked)}, aucun écart.`);
      finish();
      return;
    }
    setIsApplying(true);
    const refused: string[] = [];
    let firstError = "";
    // Un mouvement à la fois : si l'un est refusé, les autres sont tout de même enregistrés et sa ligne reste à revoir.
    for (const { item, delta } of differences) {
      const result = await record(item.id, delta, `${COUNT_REASON} (inventaire)`);
      if (result && "newStock" in result) continue;
      refused.push(item.id);
      firstError ||= (result && result.error) || "";
    }
    setIsApplying(false);
    onRecorded();
    const done = differences.length - refused.length;
    if (refused.length === 0) {
      toast.success(`Inventaire enregistré\u00a0: ${formatNumberOnly(done)} écart${plural(done)} corrigé${plural(done)} sur ${formatNumberOnly(checked)} article${plural(checked)} compté${plural(checked)}.`);
      finish();
      return;
    }
    setCounted((known) => Object.fromEntries(Object.entries(known).filter(([id]) => refused.includes(id))));
    toast.error(`${formatNumberOnly(refused.length)} écart${plural(refused.length)} non enregistré${plural(refused.length)}. ${firstError}`.trim());
  };

  return (
    <DetailsDialog
      open={open}
      onOpenChange={(next) => (next || !isApplying) && onOpenChange(next)}
      media={<IconBubble icon={ClipboardCheck} tone="violet" className="size-12 [&_svg]:size-[22px]" />}
      title="Inventaire"
      description="Écrivez ce que vous avez compté. Un article laissé vide ne change pas."
      footer={
        <>
          <p className="mr-auto text-sm text-muted-foreground tabular-nums" aria-live="polite">
            {checked === 0
              ? `${formatNumberOnly(items.length)} article${plural(items.length)} à compter`
              : `${formatNumberOnly(checked)} compté${plural(checked)} sur ${formatNumberOnly(items.length)}, ${differences.length === 0 ? "aucun écart" : `${formatNumberOnly(differences.length)} écart${plural(differences.length)}`}`}
          </p>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isApplying}>
            Fermer
          </Button>
          <Button type="submit" form="stock-count" disabled={isApplying || checked === 0}>
            {isApplying ? "Enregistrement…" : differences.length > 0 ? `Enregistrer ${formatNumberOnly(differences.length)} écart${plural(differences.length)}` : "Terminer"}
          </Button>
        </>
      }
    >
      <form id="stock-count" onSubmit={save} noValidate>
        <SearchBar placeholder="Rechercher un article" value={query} onChange={setQuery} />
        <ul className="divide-y divide-border pt-2">
          {shown.map((item) => {
            const name = getStockItemName(item);
            const value = counted[item.id] ?? "";
            const delta = value === "" ? null : Number(value) - getStockQuantity(item);
            return (
              <li key={item.id} className="flex items-center gap-3 py-2.5">
                <ServiceIcon service={item} />
                <div className="min-w-0 flex-1 leading-snug">
                  <p className="truncate text-[15px] font-semibold" title={name}>{name}</p>
                  <p className="truncate text-sm text-muted-foreground tabular-nums">Attendu&nbsp;: {formatStockQuantity(getStockQuantity(item), item.unit)}</p>
                </div>
                {delta !== null && (
                  <StatusPill tone={delta === 0 ? "turquoise" : "ambre"}>
                    {delta === 0 ? "Conforme" : `${delta > 0 ? "+" : "−"}${formatNumberOnly(Math.abs(delta))}`}
                  </StatusPill>
                )}
                <Input
                  aria-label={`Quantité comptée : ${name}`}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="Compté"
                  value={value}
                  onChange={(event) => setCounted((known) => ({ ...known, [item.id]: digits(event.target.value) }))}
                  disabled={isApplying}
                  className="w-[104px] shrink-0 text-right font-semibold tabular-nums"
                />
              </li>
            );
          })}
        </ul>
        {shown.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">{items.length === 0 ? "Aucun article suivi en stock." : `Aucun article trouvé pour «\u00a0${query.trim()}\u00a0».`}</p>
        )}
      </form>
    </DetailsDialog>
  );
}
