"use client";

import Link from "next/link";
import { Check, CloudAlert } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { DetailsRows, DetailsSection, FactStrip } from "@workspace/ui/components/details";
import { SidePanel } from "@/components/admin/side-panel";
import { formatDateTime, formatDuration, formatNumber, plural } from "@/lib/format";
import type { SyncRunDetail } from "@/lib/kpi/fleetQueries";
import { runErrorText } from "@/lib/sync-runs";
import { deviceSystem } from "@/lib/tenant-file";

/** Une synchronisation : ce qu'elle a échangé et, en cas d'échec, les messages du poste. */
export function RunPanel({ run, device, open, onOpenChange }: { run: SyncRunDetail | null; device: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  if (!run) return null;
  const failed = run.errorCount > 0;
  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      icon={failed ? CloudAlert : Check}
      tone={failed ? "corail" : "turquoise"}
      title={failed ? plural(run.errorCount, "erreur de synchronisation", "erreurs de synchronisation") : "Synchronisation réussie"}
      description={`${run.tenantName}, ${formatDateTime(run.createdAt)}`}
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Fermer</Button>
          <Button asChild><Link href={`/admin/tenants/${run.tenantId}?tab=fleet`}>Ouvrir l&apos;entreprise</Link></Button>
        </>
      }
    >
      <FactStrip
        facts={[
          { label: "Envoyés", value: formatNumber(run.pushed) },
          { label: "Reçus", value: formatNumber(run.pulled) },
          { label: "Durée", value: formatDuration(run.durationMs) },
        ]}
      />
      <DetailsRows
        rows={[
          ["Poste", device],
          ["Système et version", deviceSystem(run)],
        ]}
      />
      {failed && (
        <DetailsSection title="Messages envoyés par le poste">
          {run.errors.length === 0 ? (
            <p className="text-sm text-muted-foreground">Le poste n&apos;a pas transmis le détail.</p>
          ) : (
            <ol className="space-y-2">
              {run.errors.map((error, index) => (
                <li key={index} className="rounded-xl bg-corail-soft px-4 py-3 text-sm break-words text-corail-ink">{runErrorText(error)}</li>
              ))}
            </ol>
          )}
          {run.errors.length > 0 && run.errorCount > run.errors.length && (
            <p className="pt-2.5 text-sm text-muted-foreground">
              {run.errors.length === 1 ? "Le poste ne transmet que le premier message." : `Le poste ne transmet que les ${formatNumber(run.errors.length)} premiers messages.`}
            </p>
          )}
          <p className="pt-2.5 text-sm text-pretty text-muted-foreground">Le poste recommence seul au cycle suivant, sans rien perdre.</p>
        </DetailsSection>
      )}
    </SidePanel>
  );
}
