"use client";

import { useEffect, useRef, useState } from "react";
import type { SyncRunDetail } from "@/lib/kpi/fleetQueries";
import { RUNS_SHOWN, toLiveRun, type SyncRunRow } from "@/lib/sync-runs";
import { createClient } from "@/utils/supabase/client";

export type LiveState = "connecting" | "on" | "off";

/**
 * Synchronisations reçues en direct depuis l'ouverture de la page ; elles restent quand la page se rafraîchit.
 * `off` : le direct est refusé ou coupé. L'écran affichait sinon « Connexion… » pour toujours.
 */
export function useLiveRuns(devices: ReadonlyArray<{ tenantId: string; tenantName: string }>): { incoming: SyncRunDetail[]; live: LiveState } {
  const [incoming, setIncoming] = useState<SyncRunDetail[]>([]);
  const [live, setLive] = useState<LiveState>("connecting");
  const tenantNames = useRef(new Map<string, string>());
  useEffect(() => {
    tenantNames.current = new Map(devices.map((d) => [d.tenantId, d.tenantName]));
  }, [devices]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("sync_runs_live_feed")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "sync_runs" }, (payload: { new: SyncRunRow }) => {
        const row = payload.new;
        if (!row) return;
        const run = toLiveRun(row, tenantNames.current.get(row.tenant_id) || "Nouvelle entreprise");
        setIncoming((prev) => [run, ...prev].slice(0, RUNS_SHOWN));
      })
      .subscribe((status: string) => {
        if (status === "SUBSCRIBED") setLive("on");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setLive("off");
      });
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  return { incoming, live };
}
