"use client";

import * as React from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { DatePicker } from "@workspace/ui/components/date-picker";
import { Button } from "@workspace/ui/components/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@workspace/ui/components/select";
import { getAuditLogs } from "@/app/actions/audit.actions";
import { getLedgerEntriesAction } from "@/app/actions/ledger.actions";
import { getStockCatalog } from "@/app/actions/stock.actions";
import { FieldRow } from "@/components/features/common/FieldRow";
import { useActivityYears } from "@/lib/hooks/useActivityYears";
import { Permissions } from "@/lib/permissions";
import type { LedgerEntry } from "@/lib/repositories/LedgerRepository";
import { useStore } from "@/lib/store";
import { cn, downloadSafeCsv, formatCurrency, getLocalTodayIso } from "@/lib/utils";
import { describeActionError } from "@/lib/utils/action-error";
import { AUDIT_ACTION_FILTERS } from "@/lib/utils/audit-view";
import { INVOICE_STATUS_FILTERS, QUOTE_STATUS_FILTERS } from "@/lib/utils/document-status";
import { downloadStyledExcel } from "@/lib/utils/excel-export";
import {
  buildExportDataset,
  exportBoundsError,
  resolveExportBounds,
  toCsvTable,
  type AuditLogRow,
  type ExportBounds,
  type ExportPeriod,
  type ExportScope as DatasetScope,
  type StockCatalogRow,
} from "@/lib/utils/export-dataset";

/** « credit_notes » et « audit-logs » sont d'anciens noms, encore acceptés. */
export type ExportScope = DatasetScope | "credit_notes" | "audit-logs";
export type ExportFormat = "xlsx" | "csv";

export interface DataExportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultScope?: ExportScope;
  initialEntity?: ExportScope;
  /** Filtres de la page au moment de l'ouverture : l'export part de ce que la personne regarde. */
  initialStatus?: string;
  initialPeriod?: ExportPeriod;
  initialBounds?: ExportBounds;
}

function normalizeScope(scope?: ExportScope): DatasetScope {
  if (!scope) return "invoices";
  if (scope === "credit_notes") return "credit-notes";
  if (scope === "audit-logs") return "audit";
  return scope;
}

const SCOPES: ReadonlyArray<{ value: DatasetScope; label: string }> = [
  { value: "invoices", label: "Factures" },
  { value: "quotes", label: "Devis" },
  { value: "credit-notes", label: "Avoirs" },
  { value: "clients", label: "Clients" },
  { value: "services", label: "Services" },
  { value: "stock", label: "Stock" },
  { value: "ledger", label: "Livre des comptes" },
  { value: "audit", label: "Journal d'audit" },
];

/** Mêmes choix que les filtres des pages. */
const STATUS_FILTERS: Partial<Record<DatasetScope, { label: string; options: ReadonlyArray<{ value: string; label: string }> }>> = {
  invoices: { label: "Statut", options: INVOICE_STATUS_FILTERS },
  quotes: { label: "Statut", options: QUOTE_STATUS_FILTERS },
  "credit-notes": {
    label: "Statut",
    options: [
      { value: "all", label: "Tous" },
      { value: "open", label: "À rembourser" },
      { value: "applied", label: "Déduits ou remboursés" },
      { value: "cancelled", label: "Annulés" },
    ],
  },
  stock: {
    label: "État",
    options: [
      { value: "all", label: "Tous les articles" },
      { value: "in_stock", label: "En stock" },
      { value: "low_stock", label: "Stock faible" },
      { value: "out_of_stock", label: "En rupture" },
    ],
  },
  ledger: {
    label: "Nature",
    options: [
      { value: "ALL", label: "Recettes et dépenses" },
      { value: "IN", label: "Recettes" },
      { value: "OUT", label: "Dépenses" },
    ],
  },
  audit: { label: "Action", options: AUDIT_ACTION_FILTERS },
};

const DATED_SCOPES = new Set<DatasetScope>(["invoices", "quotes", "credit-notes", "ledger", "audit"]);

const defaultStatus = (scope: DatasetScope) => STATUS_FILTERS[scope]?.options[0].value ?? "all";

type RemoteScope = "stock" | "ledger" | "audit";
interface RemoteData {
  stock?: StockCatalogRow[];
  ledger?: LedgerEntry[];
  audit?: AuditLogRow[];
}

const isRemote = (scope: DatasetScope): scope is RemoteScope => scope === "stock" || scope === "ledger" || scope === "audit";

async function fetchRemote(scope: RemoteScope): Promise<RemoteData> {
  const response = scope === "stock" ? await getStockCatalog() : scope === "ledger" ? await getLedgerEntriesAction({}) : await getAuditLogs();
  if (!response.success || !response.data) {
    throw new Error(describeActionError(response, "Les données n'ont pas pu être chargées."));
  }
  return { [scope]: response.data } as RemoteData;
}

const choiceClass = (selected: boolean) =>
  cn(
    "rounded-lg border cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
    selected ? "border-primary bg-primary/10 text-primary font-semibold" : "border-border bg-secondary/30 text-foreground hover:bg-secondary/70"
  );

export function DataExportModal({ open, onOpenChange, ...preset }: DataExportModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Le contenu est démonté à la fermeture : il repart à chaque fois des filtres de la page et de données fraîches. */}
      <DialogContent className="sm:max-w-[580px]">
        <ExportForm {...preset} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ExportForm({
  onClose,
  defaultScope,
  initialEntity,
  initialStatus,
  initialPeriod,
  initialBounds,
}: Omit<DataExportModalProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const invoices = useStore((s) => s.invoices);
  const quotes = useStore((s) => s.quotes);
  const creditNotes = useStore((s) => s.creditNotes);
  const clients = useStore((s) => s.clients);
  const services = useStore((s) => s.services);
  const companyName = useStore((s) => s.settings?.companyName);
  const role = useStore((s) => s.user?.role);
  const activityYears = useActivityYears();

  const firstScope = normalizeScope(initialEntity || defaultScope);
  const [scope, setScope] = React.useState<DatasetScope>(firstScope);
  const [status, setStatus] = React.useState(() =>
    STATUS_FILTERS[firstScope]?.options.some((o) => o.value === initialStatus) ? initialStatus! : defaultStatus(firstScope)
  );
  const [period, setPeriod] = React.useState<ExportPeriod>(initialPeriod ?? "all");
  const [bounds, setBounds] = React.useState<ExportBounds>(initialBounds ?? {});
  const [format, setFormat] = React.useState<ExportFormat>("xlsx");

  // Le stock, le livre et le journal ne sont pas gardés en entier dans l'application : on les lit au moment voulu.
  const [remote, setRemote] = React.useState<RemoteData>({});
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);
  const needsLoad = isRemote(scope) && remote[scope] === undefined;
  React.useEffect(() => {
    if (!isRemote(scope) || !needsLoad) return;
    let active = true;
    fetchRemote(scope)
      .then((data) => active && setRemote((current) => ({ ...current, ...data })))
      .catch((error: unknown) => active && setLoadError(error instanceof Error ? error.message : "Les données n'ont pas pu être chargées."));
    return () => {
      active = false;
    };
  }, [scope, needsLoad, attempt]);

  // Le serveur refuse le journal aux opérateurs : on ne le propose pas.
  const scopes = SCOPES.filter((item) => item.value !== "audit" || Permissions.viewAuditLog(role));
  const statusFilter = STATUS_FILTERS[scope];
  const isDated = DATED_SCOPES.has(scope);
  const boundsError = isDated ? exportBoundsError(period, bounds) : null;
  const years = period.startsWith("year:") && !activityYears.includes(period.slice(5)) ? [...activityYears, period.slice(5)] : activityYears;

  const dataset = React.useMemo(() => {
    if (needsLoad || boundsError) return null;
    return buildExportDataset(
      scope,
      {
        invoices: invoices ?? [],
        quotes: quotes ?? [],
        creditNotes: creditNotes ?? [],
        clients: clients ?? [],
        services: services ?? [],
        stock: remote.stock ?? [],
        ledger: remote.ledger ?? [],
        audit: remote.audit ?? [],
      },
      { status, bounds: isDated ? resolveExportBounds(period, bounds) : null }
    );
  }, [needsLoad, boundsError, scope, invoices, quotes, creditNotes, clients, services, remote, status, isDated, period, bounds]);

  const count = dataset?.rows.length ?? 0;

  const selectScope = (next: DatasetScope) => {
    if (next === scope) return;
    setScope(next);
    setStatus(defaultStatus(next));
    setLoadError(null);
  };

  const handleExport = () => {
    if (!dataset || count === 0) return;
    try {
      if (format === "xlsx") {
        downloadStyledExcel({ ...dataset, companyName: companyName || "Votre entreprise" });
      } else {
        const { headers, rows } = toCsvTable(dataset);
        downloadSafeCsv(`${dataset.filename}_${getLocalTodayIso()}.csv`, headers, rows);
      }
      toast.success(count > 1 ? `${count} lignes exportées` : "1 ligne exportée");
      onClose();
    } catch (error) {
      console.error("[DataExportModal] Export error:", error);
      toast.error("Le fichier n'a pas pu être créé.");
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Exporter des données</DialogTitle>
        <DialogDescription>Choisissez les données, la période et le format du fichier.</DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        <fieldset className="space-y-2 min-w-0">
          <legend className="text-sm font-medium text-muted-foreground mb-2">Données</legend>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {scopes.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={scope === item.value}
                onClick={() => selectScope(item.value)}
                className={cn(choiceClass(scope === item.value), "px-2 py-2.5 text-xs text-center")}
              >
                {item.label}
              </button>
            ))}
          </div>
        </fieldset>

        {(isDated || statusFilter) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isDated && (
              <FieldRow id="export-period" label="Période">
                {(aria) => (
                  <Select value={period} onValueChange={(value) => setPeriod(value as ExportPeriod)}>
                    <SelectTrigger {...aria} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Toutes les dates</SelectItem>
                      <SelectItem value="30d">30 derniers jours</SelectItem>
                      <SelectItem value="quarter">Trimestre en cours</SelectItem>
                      {years.map((year) => (
                        <SelectItem key={year} value={`year:${year}`}>
                          Année {year}
                        </SelectItem>
                      ))}
                      <SelectItem value="custom">Dates précises</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </FieldRow>
            )}
            {statusFilter && (
              <FieldRow id="export-status" label={statusFilter.label}>
                {(aria) => (
                  <Select value={status} onValueChange={setStatus}>
                    <SelectTrigger {...aria} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {statusFilter.options.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FieldRow>
            )}
          </div>
        )}

        {isDated && period === "custom" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FieldRow id="export-start" label="Du">
              {(aria) => <DatePicker {...aria} label="Du" value={bounds.start ?? ""} onChange={(start) => setBounds((b) => ({ ...b, start }))} />}
            </FieldRow>
            <FieldRow id="export-end" label="Au" error={boundsError}>
              {(aria) => <DatePicker {...aria} label="Au" value={bounds.end ?? ""} onChange={(end) => setBounds((b) => ({ ...b, end }))} />}
            </FieldRow>
          </div>
        )}

        <fieldset className="min-w-0">
          <legend className="text-sm font-medium text-muted-foreground mb-2">Format</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                { value: "xlsx", icon: FileSpreadsheet, label: "Excel (.xlsx)", hint: "Mis en forme, avec les totaux" },
                { value: "csv", icon: FileText, label: "CSV (.csv)", hint: "Pour un autre logiciel" },
              ] as const
            ).map(({ value, icon: Icon, label, hint }) => (
              <button
                key={value}
                type="button"
                aria-pressed={format === value}
                onClick={() => setFormat(value)}
                className={cn(choiceClass(format === value), "p-3 flex items-center gap-3 text-left")}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-sm">{label}</span>
                  <span className="block text-xs font-normal text-muted-foreground">{hint}</span>
                </span>
              </button>
            ))}
          </div>
        </fieldset>

        <div role="status" className="min-h-12 px-3 py-2.5 bg-secondary/50 rounded-lg border border-border flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
          {loadError && needsLoad ? (
            <>
              <span className="text-destructive">{loadError}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setLoadError(null);
                  setAttempt((n) => n + 1);
                }}
              >
                Réessayer
              </Button>
            </>
          ) : needsLoad ? (
            <span className="text-muted-foreground">Chargement des données…</span>
          ) : boundsError ? (
            <span className="text-muted-foreground">Complétez les dates pour voir ce qui sera exporté.</span>
          ) : count === 0 ? (
            <span className="text-muted-foreground">Aucune ligne ne correspond à ces critères.</span>
          ) : (
            <>
              <span className="font-medium text-foreground">{count > 1 ? `${count} lignes à exporter` : "1 ligne à exporter"}</span>
              {dataset?.total && (
                <span className="text-muted-foreground">
                  {dataset.total.label} : <span className="font-semibold text-foreground tabular-nums">{formatCurrency(dataset.total.amount)}</span>
                </span>
              )}
            </>
          )}
        </div>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Annuler
        </Button>
        <Button onClick={handleExport} disabled={count === 0} className="gap-2">
          <Download className="size-4" aria-hidden="true" />
          Télécharger
        </Button>
      </DialogFooter>
    </>
  );
}

export { DataExportModal as ExportCenterModal };
