"use client";

import { ScrollText } from "lucide-react";
import { IconBubble } from "@workspace/ui/components/icon-tile";
import { CardEmpty } from "@workspace/ui/components/section-card";
import { ShowMore } from "@workspace/ui/components/show-more";
import { Timeline } from "@workspace/ui/components/timeline";
import { useShowMore } from "@workspace/ui/lib/use-show-more";
import { auditLook } from "@/lib/audit-look";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { Tenant360Data } from "@/lib/kpi/tenant360";
import { auditAction } from "@/lib/labels";

const EVENTS = 10;

/** Ce que les super-administrateurs ont fait sur cette entreprise. */
export function AuditTab({ logs, total }: { logs: Tenant360Data["auditLogs"]; total: number }) {
  const { visible, remaining, showMore } = useShowMore(logs, EVENTS, "audit");
  if (logs.length === 0) {
    return (
      <div className="px-3.5 pt-1 pb-2.5">
        <CardEmpty icon={<IconBubble icon={ScrollText} />}>Aucune action enregistrée sur cette entreprise.</CardEmpty>
      </div>
    );
  }
  return (
    <>
      <p className="px-3.5 pt-1 pb-2 text-sm text-pretty text-muted-foreground">
        Actions des super-administrateurs sur cette entreprise.
        {total > logs.length && ` Les ${formatNumber(logs.length)} dernières sur ${formatNumber(total)}.`}
      </p>
      <Timeline
        events={visible.map((log) => ({
          id: log.id,
          ...auditLook(log.action),
          title: auditAction(log.action).label,
          when: formatDateTime(log.createdAt),
          text: (
            <>
              <p>{`Par ${log.actorEmail || "un compte supprimé"}`}</p>
              {log.reason && <p>{`Motif\u00a0: «\u00a0${log.reason}\u00a0»`}</p>}
            </>
          ),
        }))}
      />
      <ShowMore remaining={remaining} noun="actions" onClick={showMore} />
    </>
  );
}
