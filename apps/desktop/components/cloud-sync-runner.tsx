"use client"

import * as React from "react"
import { toast } from "sonner"
import { supabaseSession } from "@/lib/auth/supabaseSession"
import { runCloudSync } from "@/app/actions/sync.actions"
import { useStore } from "@/lib/store"
import { plural } from "@/lib/utils/french"

const INITIAL_DELAY_MS = 8_000;   // 8 secondes après montage complet
const SYNC_INTERVAL_MS = 300_000; // 5 minutes entre les syncs périodiques
const COOLDOWN_MS = 60_000;       // 1 minute de cooldown minimal côté client

// Verrous module-level survivant aux remontages React.StrictMode et transitions de pages
let globalIsSyncing = false;
let globalLastSyncAt = 0;
let globalLastConflictCount = 0;

type SyncCycle = (silent: boolean, ignoreCooldown?: boolean) => Promise<void>
let runCycle: SyncCycle | null = null

/** Synchronisation demandée par l'utilisateur : immédiate, avec son résultat en message. */
export async function requestCloudSync(): Promise<void> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    toast.error("Pas de connexion Internet. La synchronisation reprendra toute seule au retour du réseau.")
    return
  }
  await runCycle?.(false, true)
}

interface SyncRunnerWindow extends Window {
  __facturierSyncRunnerActive?: boolean;
}

/**
 * CloudSyncRunner — déclenche la synchronisation SQLite <-> Supabase :
 *  - différé au démarrage de 8 secondes pour garantir un premier affichage sans contention Next.js ;
 *  - à la reconnexion réseau, puis toutes les 5 min (avec cooldown minimal de 60s) ;
 *  - rafraîchit l'UI quand des données ont été reçues du Cloud.
 * Hors-ligne, sans session Cloud ou synchronisation désactivée sur ce poste : silencieux (mode local-first).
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
      // Synchronisation Cloud désactivée sur ce poste (réglage du 2026-11-23) : aucun contact avec Supabase.
      if (!(await supabaseSession.ensureEnabled())) return;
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
        if (!silent) toast.error(`Synchronisation\u00a0: ${res.error}`);
        // Audit 24/12 (D13, D14) : licence, annonces et état de synchronisation relus même après un échec
        // (organisation suspendue : la synchronisation est refusée mais l'état de licence a été mis à jour).
        window.dispatchEvent(new Event("facturier:hub-refresh"));
        return;
      }

      const r = res.data;
      if (r.status === "skipped") {
        return;
      }
      // Audit 24/12 (D14) : bandeau d'annonce, licence et état de synchronisation relus après chaque cycle,
      // et plus seulement au prochain rechargement de la page.
      window.dispatchEvent(new Event("facturier:hub-refresh"));

      // Conflits de synchronisation (ADR-0089) : toujours signalés, même en synchronisation
      // silencieuse, mais une seule fois par nombre de conflits (pas de répétition toutes les 5 min).
      const conflicts = r.conflicts ?? 0;
      if (conflicts > 0 && conflicts !== globalLastConflictCount) {
        toast.warning(
          `Synchronisation\u00a0: ${conflicts} conflit${plural(conflicts)} de numérotation à arbitrer. Aucun document n'a été modifié ni supprimé.`,
          { duration: 10000 }
        );
      }
      globalLastConflictCount = conflicts;

      if (r.errors.length) console.warn("[CloudSync] Avertissements:", r.errors);
      if (r.pulled > 0 || r.deleted > 0) {
        window.dispatchEvent(new Event("facturier:data-refresh"));
      }
      if (!silent) toast.success(`Synchronisé\u00a0: ${r.pushed} envoyé${plural(r.pushed)}, ${r.pulled} reçu${plural(r.pulled)}`);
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
    runCycle = sync
    return () => {
      if (runCycle === sync) runCycle = null
    }
  }, [sync])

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
