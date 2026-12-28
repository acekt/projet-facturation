"use client";

import * as React from "react";
import { allowPageUnload } from "@/lib/navigation-guard";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, DatabaseBackup, Loader2, RotateCcw, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@workspace/ui/components/card";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog";
import {
  cancelRestoreAction,
  createManualBackupAction,
  dismissRestoreResultAction,
  getBackupsForRestoreAction,
  inspectBackupAction,
  scheduleRestoreAction,
} from "@/app/actions/restore.actions";
import type { BackupInspection, RestoreStatus } from "@/lib/restore";
import { RESTORE_CONFIRMATION_WORD } from "@/lib/restore-shared";

type BackupItem = { filename: string; sizeBytes: number; createdAt: string; label: string };

const LABELS: Record<string, string> = {
  daily: "Quotidienne",
  manual: "Manuelle",
  "avant-restauration": "Avant restauration",
};

const formatDate = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("fr-FR");
};
const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`;

/**
 * Restauration d'une sauvegarde (ADR-0105, lot D), administrateur seulement. La sauvegarde est vérifiée, l'état
 * courant est sauvegardé, puis l'échange se fait au redémarrage : la base remplacée est conservée à côté.
 */
export function BackupRestoreCard() {
  const [backups, setBackups] = React.useState<BackupItem[] | null>(null);
  const [status, setStatus] = React.useState<RestoreStatus>({ pending: null, lastResult: null });
  const [error, setError] = React.useState<string | null>(null);
  const [inspecting, setInspecting] = React.useState<string | null>(null);
  const [inspection, setInspection] = React.useState<BackupInspection | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [confirmText, setConfirmText] = React.useState("");
  const [confirmError, setConfirmError] = React.useState<string | null>(null);
  const [scheduling, setScheduling] = React.useState(false);
  const [restarting, setRestarting] = React.useState(false);
  const [backingUp, setBackingUp] = React.useState(false);
  const canRelaunch = typeof window !== "undefined" && typeof window.electron?.relaunch === "function";

  const load = React.useCallback(async () => {
    const res = await getBackupsForRestoreAction();
    if (!res.success) {
      setError(res.error || "Lecture des sauvegardes impossible.");
      setBackups([]);
      return;
    }
    setError(null);
    setBackups(res.data.backups);
    setStatus(res.data.status);
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const inspect = async (filename: string) => {
    setInspecting(filename);
    setInspection(null);
    try {
      const res = await inspectBackupAction(filename);
      if (!res.success) {
        toast.error(res.error || "Vérification impossible.");
        return;
      }
      setInspection(res.data);
    } finally {
      setInspecting(null);
    }
  };

  const schedule = async () => {
    if (!inspection || scheduling) return;
    setScheduling(true);
    setConfirmError(null);
    try {
      const res = await scheduleRestoreAction(inspection.filename, confirmText);
      if (!res.success) {
        setConfirmError(res.error || "La restauration n'a pas pu être préparée.");
        return;
      }
      setConfirmOpen(false);
      setConfirmText("");
      setInspection(null);
      toast.success("Restauration prête : elle sera appliquée au redémarrage.", {
        description: `Sauvegarde de sécurité de l'état actuel : ${res.data.safetyBackup}`,
      });
      await load();
    } finally {
      setScheduling(false);
    }
  };

  const backupNow = async () => {
    if (backingUp) return;
    setBackingUp(true);
    const id = toast.loading("Sauvegarde en cours…");
    try {
      const res = await createManualBackupAction();
      if (!res.success) {
        toast.error(res.error || "La sauvegarde a échoué.", { id });
        return;
      }
      toast.success("Sauvegarde créée et vérifiée.", { id });
      await load();
    } finally {
      setBackingUp(false);
    }
  };

  const cancel = async () => {
    const res = await cancelRestoreAction();
    if (!res.success) {
      toast.error(res.error || "Annulation impossible.");
      return;
    }
    toast.success("Restauration annulée.");
    await load();
  };

  const relaunch = async () => {
    if (!canRelaunch) return;
    setRestarting(true);
    try {
      // Redémarrage confirmé : la garde des formulaires ne doit pas le bloquer.
      allowPageUnload();
      await window.electron?.relaunch?.();
    } catch {
      setRestarting(false);
      toast.error("Redémarrage impossible : fermez puis relancez Facturier.");
    }
  };

  const dismiss = async () => {
    await dismissRestoreResultAction();
    await load();
  };

  const restorable = inspection && inspection.problems.length === 0;

  return (
    <Card className="bg-card border-border shadow-sm mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <DatabaseBackup className="w-5 h-5 text-primary" aria-hidden="true" />
          Sauvegardes et restauration
        </CardTitle>
        <CardDescription>
          Une sauvegarde vérifiée est faite chaque jour. Restaurer remplace les données de ce poste par celles de la
          sauvegarde choisie, au redémarrage : l&apos;état actuel est d&apos;abord sauvegardé et la base remplacée est conservée.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 text-sm">
        <div>
          <Button variant="outline" size="sm" onClick={() => void backupNow()} disabled={backingUp || Boolean(status.pending)}>
            {backingUp ? <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden="true" /> : <DatabaseBackup className="w-4 h-4 mr-1" aria-hidden="true" />}
            Sauvegarder maintenant
          </Button>
        </div>
        {status.lastResult && (
          <div
            role={status.lastResult.status === "success" ? "status" : "alert"}
            className={`flex items-start justify-between gap-4 rounded-md border p-3 ${
              status.lastResult.status === "success"
                ? "border-primary/30 bg-primary/5"
                : "border-destructive/30 bg-destructive/5 text-destructive"
            }`}
          >
            <div className="space-y-0.5">
              <p className="font-medium flex items-center gap-1.5">
                {status.lastResult.status === "success" ? (
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                )}
                {status.lastResult.status === "success" ? "Sauvegarde restaurée" : "Restauration non appliquée"}
              </p>
              <p className="text-xs">
                {status.lastResult.sourceName} — {formatDate(status.lastResult.at)}
                {status.lastResult.status === "failed" && status.lastResult.error ? ` : ${status.lastResult.error}. Vos données n'ont pas été modifiées.` : ""}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => void dismiss()}>
              J&apos;ai compris
            </Button>
          </div>
        )}

        {status.pending && (
          <div role="status" className="space-y-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-amber-800 dark:text-amber-300">
            <p className="font-medium flex items-center gap-1.5">
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Restauration en attente du redémarrage
            </p>
            <p className="text-xs">
              {status.pending.source}, demandée le {formatDate(status.pending.requestedAt)}. Les modifications faites d&apos;ici
              le redémarrage seront remplacées.
            </p>
            <div className="flex flex-wrap gap-2">
              {canRelaunch ? (
                <Button size="sm" onClick={() => void relaunch()} disabled={restarting}>
                  {restarting ? <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden="true" /> : null}
                  Redémarrer maintenant
                </Button>
              ) : (
                <p className="text-xs">Fermez puis relancez Facturier pour appliquer la restauration.</p>
              )}
              <Button size="sm" variant="outline" onClick={() => void cancel()} disabled={restarting}>
                Annuler la restauration
              </Button>
            </div>
          </div>
        )}

        {backups === null ? (
          <p className="text-muted-foreground">Chargement…</p>
        ) : error ? (
          <p className="text-destructive" role="alert">{error}</p>
        ) : backups.length === 0 ? (
          <p className="text-muted-foreground">Aucune sauvegarde sur ce poste pour le moment.</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border" aria-label="Sauvegardes disponibles">
            {backups.map((b) => (
              <li key={b.filename} className="space-y-3 p-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-medium">{formatDate(b.createdAt)}</p>
                    <p className="text-xs text-muted-foreground">
                      {LABELS[b.label] ?? b.label} · {formatSize(b.sizeBytes)}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={inspecting !== null || Boolean(status.pending)}
                    onClick={() => void inspect(b.filename)}
                    aria-label={`Vérifier la sauvegarde du ${formatDate(b.createdAt)}`}
                  >
                    {inspecting === b.filename ? (
                      <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden="true" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 mr-1" aria-hidden="true" />
                    )}
                    Vérifier
                  </Button>
                </div>

                {inspection?.filename === b.filename && (
                  <div className="space-y-2 rounded-md bg-muted/40 p-3 text-xs" aria-live="polite">
                    <p>
                      Intégrité : <strong>{inspection.integrityOk ? "correcte" : "endommagée"}</strong>
                      {inspection.schemaVersion !== null && ` · schéma ${inspection.schemaVersion}`}
                    </p>
                    {inspection.integrityOk && (
                      <p>
                        {inspection.counts.invoices ?? 0} facture(s), {inspection.counts.quotes ?? 0} devis, {inspection.counts.clients ?? 0}{" "}
                        client(s), {inspection.counts.payments ?? 0} règlement(s) · dernier document : {formatDate(inspection.lastDocumentDate)}
                      </p>
                    )}
                    {inspection.problems.map((p) => (
                      <p key={p} role="alert" className="text-destructive">{p}</p>
                    ))}
                    {inspection.warnings.map((w) => (
                      <p key={w} className="text-amber-700 dark:text-amber-400">{w}</p>
                    ))}
                    {restorable && (
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => {
                          setConfirmText("");
                          setConfirmError(null);
                          setConfirmOpen(true);
                        }}
                      >
                        <RotateCcw className="w-4 h-4 mr-1" aria-hidden="true" />
                        Restaurer cette sauvegarde…
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <AlertDialog open={confirmOpen} onOpenChange={(open) => !scheduling && setConfirmOpen(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restaurer la sauvegarde du {formatDate(inspection?.createdAt)} ?</AlertDialogTitle>
            <AlertDialogDescription>
              Les données de ce poste seront remplacées par celles de la sauvegarde au redémarrage. Les factures, devis et
              règlements saisis depuis seront retirés de ce poste (si le poste est rattaché au Cloud, ceux déjà synchronisés
              reviendront à la synchronisation suivante). Une sauvegarde de l&apos;état actuel est faite avant.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void schedule();
            }}
            className="space-y-2"
          >
            <Label htmlFor="restore-confirm" className="text-muted-foreground">Saisissez {RESTORE_CONFIRMATION_WORD} pour confirmer</Label>
            <Input
              id="restore-confirm"
              autoComplete="off"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              aria-invalid={confirmError ? true : undefined}
              aria-describedby={confirmError ? "restore-confirm-error" : undefined}
            />
            {confirmError && (
              <p id="restore-confirm-error" role="alert" className="text-xs text-destructive">
                {confirmError}
              </p>
            )}
            <AlertDialogFooter>
              <AlertDialogCancel type="button" disabled={scheduling}>
                Annuler
              </AlertDialogCancel>
              <Button
                type="submit"
                variant="destructive"
                disabled={scheduling || confirmText.trim().toUpperCase() !== RESTORE_CONFIRMATION_WORD}
              >
                {scheduling ? <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden="true" /> : null}
                Préparer la restauration
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
