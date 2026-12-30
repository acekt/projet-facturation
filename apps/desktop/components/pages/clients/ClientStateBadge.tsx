"use client";

import * as React from "react";
import { Ban, CalendarDays, Check, ClockAlert, FileX2, type LucideIcon } from "lucide-react";
import { StatusPill } from "@workspace/ui/components/status-badge";
import { InitialsAvatar, type Tone } from "@workspace/ui/components/icon-tile";
import type { Client } from "@/lib/store";
import { cn } from "@/lib/utils";
import type { ClientBalance } from "@/lib/utils/client-balance";
import { clientState, isInactiveClient, type ClientStateKey } from "@/lib/utils/client-file";

export const CLIENT_LOOK: Record<ClientStateKey, { tone: Tone; icon: LucideIcon }> = {
  inactive: { tone: "neutre", icon: Ban },
  overdue: { tone: "corail", icon: ClockAlert },
  due: { tone: "royal", icon: CalendarDays },
  settled: { tone: "turquoise", icon: Check },
  none: { tone: "neutre", icon: FileX2 },
};

/** État d'un client : inactif, en retard, à recevoir, à jour. */
export function ClientStateBadge({ client, balance }: { client: Client; balance: ClientBalance }) {
  const { key, label } = clientState(client, balance);
  return <StatusPill tone={CLIENT_LOOK[key].tone} icon={CLIENT_LOOK[key].icon}>{label}</StatusPill>;
}

/** Initiales du client, estompées s'il est inactif. */
export function ClientAvatar({ client, className }: { client: Pick<Client, "name" | "status">; className?: string }) {
  return <InitialsAvatar name={client.name} className={cn(isInactiveClient(client) && "opacity-55 grayscale", className)} />;
}
