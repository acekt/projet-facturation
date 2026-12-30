"use client";

import Link from "next/link";
import { Button } from "@workspace/ui/components/button";
import { DetailsRows, DetailsSection } from "@workspace/ui/components/details";
import { SidePanel } from "@/components/admin/side-panel";
import { auditLook } from "@/lib/audit-look";
import { formatDateTime } from "@/lib/format";
import type { HubAuditItem } from "@/lib/kpi/securityQueries";
import { auditAction, auditDetailRows } from "@/lib/labels";

/** Un compte supprimé garde ses actions au journal, sans son adresse. */
export const auditActor = (log: Pick<HubAuditItem, "actorEmail">): string => log.actorEmail || "Compte supprimé";

const code = (value: string) => <span className="font-code text-[13px] font-normal break-all">{value}</span>;

/** Une ligne du journal, avec tout ce qui a été enregistré. */
export function AuditPanel({ log, open, onOpenChange }: { log: HubAuditItem | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  if (!log) return null;
  const { icon, tone } = auditLook(log.action);
  const details = auditDetailRows(log.metadata);
  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      icon={icon}
      tone={tone}
      title={auditAction(log.action).label}
      description={`${formatDateTime(log.createdAt)}, par ${auditActor(log)}`}
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Fermer</Button>
          {log.tenantId && log.tenantName && (
            <Button asChild><Link href={`/admin/tenants/${log.tenantId}`}>Ouvrir l&apos;entreprise</Link></Button>
          )}
        </>
      }
    >
      <DetailsRows
        rows={[
          ["Motif", log.reason || "Non renseigné"],
          ["Entreprise", log.tenantName || (log.tenantId ? "Entreprise supprimée" : "Aucune")],
          ["Adresse IP", log.ipAddress || "Non enregistrée"],
          ["Navigateur", log.userAgent || "Non enregistré"],
        ]}
      />
      {details.length > 0 && (
        <DetailsSection title="Détails enregistrés">
          <DetailsRows rows={details} />
        </DetailsSection>
      )}
      <DetailsSection title="Repères techniques">
        <DetailsRows rows={[["Code de l'action", code(log.action)], ["Identifiant", code(log.id)]]} />
      </DetailsSection>
    </SidePanel>
  );
}
