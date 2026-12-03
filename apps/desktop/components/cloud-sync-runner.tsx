"use client"

import * as React from "react"
import { toast } from "sonner"
import { supabaseSession } from "@/lib/auth/supabaseSession"
import { runCloudSync } from "@/app/actions/sync.actions"
import { useStore } from "@/lib/store"

const INITIAL_DELAY_MS = 8_000;   // 8 secondes après montage complet
const SYNC_INTERVAL_MS = 300_000; // 5 minutes entre les syncs périodiques
const COOLDOWN_MS = 60_000;       // 1 minute de cooldown minimal côté client

// Verrous module-level survivant aux remontages React.StrictMode et transitions de pages
let globalIsSyncing = false;
let globalLastSyncAt = 0;

interface SyncRunnerWindow extends Window {
  __facturierSyncRunnerActive?: boolean;
}

/**
 * CloudSyncRunner — déclenche la synchronisation SQLite <-> Supabase :
 *  - différé au démarrage de 8 secondes pour garantir un premier affichage sans contention Next.js ;
 *  - à la reconnexion réseau, puis toutes les 5 min (avec cooldown minimal de 60s) ;
 *  - rafraîchit l'UI quand des données ont été reçues du Cloud.
 * Hors-ligne ou sans session Cloud : silencieux (mode local-first).
 */
export function CloudSyncRunner() {
  const userId = useStore(state => state.user?.id)
  const hasScheduledRef = React.useRef(false)
  const isSyncingRef = React.useRef(false)
  const lastSyncRef = React.useRef<number>(0)

  const sync = React.useCallback(async (silent: boolean, ignoreCooldown = false) => {
    if (
      globalIsSyncing ||
      isSyncingRef.current ||
      typeof navigator === "undefined" ||
      !navigator.onLine
    ) {
      return;
    }

    const now = Date.now();
    const effectiveLastSync = Math.max(globalLastSyncAt, lastSyncRef.current);
    if (!ignoreCooldown && effectiveLastSync > 0 && now - effectiveLastSync < COOLDOWN_MS) {
      return;
    }

    globalIsSyncing = true;
    isSyncingRef.current = true;

    try {
      const { data } = await supabaseSession.client.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;

      globalLastSyncAt = now;
      lastSyncRef.current = now;

      const res = await runCloudSync(token, ignoreCooldown ? { force: true } : undefined);
      const completedAt = Date.now();
      globalLastSyncAt = completedAt;
      lastSyncRef.current = completedAt;

      if (!res.success) {
        if (!silent) toast.error(`Synchronisation : ${res.error}`);
        return;
      }

      const r = res.data;
      if (r.status === "skipped") {
        return;
      }

      if (r.errors.length) console.warn("[CloudSync] Avertissements:", r.errors);
      if (r.pulled > 0 || r.deleted > 0) {
        window.dispatchEvent(new Event("facturier:data-refresh"));
      }
      if (!silent) toast.success(`Synchronisé : ${r.pushed} envoyé(s), ${r.pulled} reçu(s)`);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e || "");
      // En dev ou lors de recompilations Next.js à chaud, ignorer silencieusement les interruptions réseau éphémères
      if (
        process.env.NODE_ENV !== "production" ||
        msg.includes("unexpected response was received") ||
        msg.includes("Failed to fetch") ||
        msg.includes("NetworkError") ||
        msg.includes("abort")
      ) {
        return;
      }
      console.warn("[CloudSync]", e);
    } finally {
      globalIsSyncing = false;
      isSyncingRef.current = false;
    }
  }, []);

  React.useEffect(() => {
    if (!userId) return;

    const win = typeof window !== "undefined" ? (window as SyncRunnerWindow) : null;
    if (win?.__facturierSyncRunnerActive || hasScheduledRef.current) {
      return;
    }

    hasScheduledRef.current = true;
    if (win) {
      win.__facturierSyncRunnerActive = true;
    }

    // Ne jamais appeler runCloudSync() à 0 ms au montage : différer de 8 secondes après montage complet
    const initialTimer = setTimeout(() => sync(true), INITIAL_DELAY_MS);
    const timer = setInterval(() => sync(true), SYNC_INTERVAL_MS);

    const onOnline = () => sync(true);
    window.addEventListener("online", onOnline);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(timer);
      window.removeEventListener("online", onOnline);
      hasScheduledRef.current = false;
      if (win) {
        win.__facturierSyncRunnerActive = false;
      }
    };
  }, [userId, sync]);

  return null
}
