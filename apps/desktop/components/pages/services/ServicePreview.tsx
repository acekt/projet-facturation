"use client";

import * as React from "react";
import { FileX2, Info, PackageSearch, Pencil, ReceiptText, type LucideIcon } from "lucide-react";
import { Illustration } from "@workspace/ui/components/illustration";
import type { Tone } from "@workspace/ui/components/icon-tile";
import { PreviewPanel } from "@/components/features/common/PreviewPanel";
import { STOCK_LOOK, StockGauge } from "@/components/features/common/StockLevel";
import type { Service, User } from "@/lib/store";
import { formatNumberOnly } from "@/lib/utils";
import { formatDayInWords } from "@/lib/utils/date-time";
import { plural } from "@/lib/utils/french";
import { Permissions } from "@/lib/permissions";
import type { ServiceUsage } from "@/lib/utils/service-usage";
import { getStockLevel, getStockThreshold, type StockItemLike } from "@/lib/utils/stock-item";
import { categoryOf, isTrackedService } from "./ServiceIcon";
import { ServiceActionsMenu, getServiceStockLabel, openInStock, type ServiceHandlers } from "./ServiceViews";

/** L'article ou la prestation, sur la scène de l'aperçu. Carte blanche dans les deux thèmes, comme les documents. */
function ServiceCard({ service }: { service: Service }) {
  const description = service.description?.trim();
  return (
    <div key={service.id} className="flex w-full animate-in flex-col items-center duration-200 fade-in-0">
      <Illustration
        name={isTrackedService(service) ? "carton" : "outils"}
        className="relative z-10 -mb-7 h-[clamp(--spacing(21),16vh,--spacing(42))] w-auto drop-shadow-[0_16px_16px_rgba(3,10,40,.5)]"
      />
      <div className="w-full rounded-3xl bg-white px-5 pt-10 pb-5 text-center text-[#0b1a47] shadow-[0_2px_4px_rgba(3,10,40,.25),0_30px_50px_-14px_rgba(3,10,40,.75)]">
        <p className="line-clamp-2 text-lg leading-tight font-bold tracking-[-0.015em]" title={service.name}>{service.name}</p>
        <p className="truncate pt-1 text-sm font-medium text-[#1450f5]">{categoryOf(service)}</p>
        <p className="line-clamp-3 pt-2 text-sm text-pretty text-[#55648f]" title={description || undefined}>{description || "Aucune description."}</p>
      </div>
    </div>
  );
}

/** Ce que le niveau de stock change pour une facture. Un article en rupture bloque l'émission. */
export function stockNote(item: StockItemLike): { text: string; tone: Tone; icon: LucideIcon } {
  const level = getStockLevel(item);
  const { tone, icon } = STOCK_LOOK[level];
  const threshold = formatNumberOnly(getStockThreshold(item));
  if (level === "out_of_stock") return { text: "En rupture\u00a0: une facture qui en contient ne peut pas être émise.", tone, icon };
  if (level === "low_stock") return { text: `Seuil d'alerte de ${threshold} atteint, pensez à réapprovisionner.`, tone, icon };
  return { text: `Réserve au-dessus du seuil d'alerte de ${threshold}.`, tone, icon };
}

function usageNote(usage: ServiceUsage | undefined, todayIso: string): { text: string; tone: Tone; icon: LucideIcon } {
  if (!usage) return { text: "Pas encore facturé.", tone: "neutre", icon: FileX2 };
  const day = formatDayInWords(usage.lastOn, todayIso, "long", "");
  const last = !day ? "" : usage.invoiceCount > 1 ? `, la dernière le ${day}` : `, le ${day}`;
  return { text: `Sur ${formatNumberOnly(usage.invoiceCount)} facture${plural(usage.invoiceCount)}${last}.`, tone: "royal", icon: ReceiptText };
}

interface ServicePreviewProps extends ServiceHandlers {
  service: Service;
  usage?: ServiceUsage;
  user: User | null;
  todayIso: string;
}

/** Aperçu du service choisi dans la liste. */
export const ServicePreview = React.forwardRef<HTMLElement, ServicePreviewProps>(function ServicePreview(
  { service, usage, user, todayIso, ...handlers },
  ref
) {
  const tracked = isTrackedService(service);
  const unit = service.unit?.trim();
  const primary =
    tracked && getStockLevel(service) !== "in_stock"
      ? { label: "Ouvrir dans le stock", icon: PackageSearch, onClick: () => openInStock(service) }
      : Permissions.manageCatalog(user?.role)
        ? { label: "Modifier", icon: Pencil, onClick: () => handlers.onEdit(service) }
        : { label: "Voir les détails", icon: Info, onClick: () => handlers.onViewDetails(service) };
  return (
    <PreviewPanel
      ref={ref}
      label="Aperçu du service"
      stage={<ServiceCard service={service} />}
      stageClassName="items-center px-6 py-5"
      title="Prix unitaire"
      subtitle={unit ? `par ${unit.toLowerCase()}` : "hors taxes"}
      amount={formatNumberOnly(service.unitPrice)}
      amountLabel="FCFA HT"
      note={tracked ? stockNote(service) : usageNote(usage, todayIso)}
      primary={primary}
      actions={<ServiceActionsMenu service={service} user={user} look="outline" {...handlers} />}
    >
      {tracked && (
        <div className="pt-3.5">
          <p className="flex items-baseline justify-between gap-3 pb-2.5 text-sm tabular-nums">
            <span className="font-semibold">{getServiceStockLabel(service)} en stock</span>
            <span className="text-muted-foreground">Seuil {formatNumberOnly(getStockThreshold(service))}</span>
          </p>
          <StockGauge item={service} />
        </div>
      )}
    </PreviewPanel>
  );
});
