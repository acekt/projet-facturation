"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@workspace/ui/components/card";
import { Button } from "@workspace/ui/components/button";
import { getSyncIssuesAction, retrySyncRecordAction } from "@/app/actions/sync-issues.actions";
import type { SyncFailureItem, SyncConflictItem } from "@/lib/sync/syncIssues";

const TABLE_LABELS: Record<string, string> = {
  settings: "Paramètres",
  clients: "Client",
  services: "Article",
  quotes: "Devis",
  quote_items: "Ligne de devis",
  invoices: "Facture",
  invoice_items: "Ligne de facture",
  payments: "Paiement",
  credit_notes: "Avoir",
  credit_note_items: "Ligne d'avoir",
  audit_logs: "Journal",
  ledger_entries: "Écriture du livre des comptes",
};

const CONFLICT_LABELS: Record<string, string> = {
  push_number_collision: "Numéro déjà utilisé dans le Cloud : envoi suspendu",
  pull_number_collision: "Document du Cloud non importé : numéro déjà utilisé sur ce poste",
  tombstone_blocked: "Suppression d'un document comptable refusée",
};

const formatDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("fr-FR");
};

/**
 * Problèmes de synchronisation de l'organisation (administrateur, 2026-12-06, ADR-0098 complément P3).
 * Échecs d'envoi : « Réessayer » relance l'envoi de la ligne à la prochaine synchronisation, sans la modifier.
 * Conflits de numérotation : affichés seulement ; leur arbitrage (renuméroter un document) n'est pas fait ici.
 */
export function SyncIssuesCard() {
  const [failures, setFailures] = React.useState<SyncFailureItem[] | null>(null);
  const [conflicts, setConflicts] = React.useState<SyncConflictItem[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [busyKey, setBusyKey] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const res = await getSyncIssuesAction();
    if (!res.success) {
      setError(res.error || "Lecture impossible");
      setFailures([]);
      return;
    }
    setError(null);
    setFailures(res.data.failures);
    setConflicts(res.data.conflicts);
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const retry = async (item: SyncFailureItem) => {
    const key = `${item.table}#${item.recordId}`;
    setBusyKey(key);
    try {
      const res = await retrySyncRecordAction(item.table, item.recordId);
      if (!res.success) {
        toast.error(res.error || "Impossible de relancer l'envoi");
        return;
      }
      toast.success("La ligne sera renvoyée à la prochaine synchronisation.");
      await load();
    } finally {
      setBusyKey(null);
    }
  };

  const total = (failures?.length ?? 0) + conflicts.length;

  return (
    <Card className="bg-card border-border shadow-sm mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {total > 0 ? <AlertTriangle className="w-5 h-5 text-amber-500" /> : <CheckCircle2 className="w-5 h-5 text-primary" />}
          Problèmes de synchronisation
        </CardTitle>
        <CardDescription>
          Lignes refusées par le Cloud et conflits de numérotation de votre entreprise. Aucune donnée n&apos;est perdue :
          les lignes refusées restent sur ce poste.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6 text-sm">
        {failures === null ? (
          <p className="text-muted-foreground">Chargement…</p>
        ) : error ? (
          <p className="text-destructive" role="alert">{error}</p>
        ) : total === 0 ? (
          <p className="text-muted-foreground">Aucun problème de synchronisation.</p>
        ) : null}

        {failures && failures.length > 0 && (
          <section aria-label="Échecs d'envoi" className="space-y-2">
            <h3 className="font-medium">Échecs d&apos;envoi ({failures.length})</h3>
            <p className="text-xs text-muted-foreground">
              Une ligne refusée 5 fois n&apos;est plus envoyée tant qu&apos;elle n&apos;est pas modifiée, pendant 24 h au plus.
              « Réessayer » la renvoie à la prochaine synchronisation.
            </p>
            <ul className="divide-y divide-border rounded-md border border-border">
              {failures.map((f) => {
                const key = `${f.table}#${f.recordId}`;
                return (
                  <li key={key} className="flex items-start justify-between gap-4 p-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-medium">
                        {TABLE_LABELS[f.table] ?? f.table} : {f.label || f.recordId}
                        {f.quarantined && (
                          <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-xs text-amber-700 dark:text-amber-400">
                            En quarantaine
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground break-words">{f.error}</p>
                      <p className="text-xs text-muted-foreground">
                        {f.attempts} tentative(s), dernière le {formatDate(f.lastAttemptAt)}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busyKey !== null}
                      onClick={() => void retry(f)}
                      aria-label={`Réessayer l'envoi : ${TABLE_LABELS[f.table] ?? f.table} ${f.label || f.recordId}`}
                    >
                      <RefreshCw className={`w-4 h-4 mr-1 ${busyKey === key ? "animate-spin" : ""}`} />
                      Réessayer
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {conflicts.length > 0 && (
          <section aria-label="Conflits de numérotation" className="space-y-2">
            <h3 className="font-medium">Conflits de numérotation ({conflicts.length})</h3>
            <p className="text-xs text-muted-foreground">
              Les documents concernés sont conservés tels quels. L&apos;arbitrage (choisir le document qui garde le numéro)
              n&apos;est pas encore disponible dans l&apos;application.
            </p>
            <ul className="divide-y divide-border rounded-md border border-border">
              {conflicts.map((c) => (
                <li key={`${c.table}#${c.recordId}#${c.kind}`} className="p-3 space-y-0.5">
                  <p className="font-medium">
                    {TABLE_LABELS[c.table] ?? c.table} {c.number ?? c.recordId}
                  </p>
                  <p className="text-xs text-muted-foreground">{CONFLICT_LABELS[c.kind] ?? c.detail ?? c.kind}</p>
                  <p className="text-xs text-muted-foreground">
                    Depuis le {formatDate(c.firstSeenAt)} ({c.occurrences} occurrence(s))
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
