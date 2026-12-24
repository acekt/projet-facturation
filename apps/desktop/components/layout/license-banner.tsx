"use client";

import * as React from "react";
import { Lock, AlertTriangle } from "lucide-react";
import { getLicenseBannerAction } from "@/app/actions/hub.actions";

/**
 * Bandeau de licence (audit 24/12, D13) : organisation suspendue par le Hub, licence expirée (consultation seule)
 * ou proche de l'échéance. Relu à chaque cycle de synchronisation (événement « facturier:hub-refresh »).
 * Non masquable quand l'application est en consultation seule : l'émission de documents est refusée.
 */
export function LicenseBanner() {
  const [state, setState] = React.useState<{ isReadOnly: boolean; message: string | null } | null>(null);

  const refresh = React.useCallback(async () => {
    try {
      const res = await getLicenseBannerAction();
      if (res.success && res.data) setState({ isReadOnly: res.data.isReadOnly, message: res.data.message });
    } catch {
      // Bandeau indicatif : aucune erreur affichée
    }
  }, []);

  React.useEffect(() => {
    void refresh();
    const onRefresh = () => void refresh();
    window.addEventListener("facturier:hub-refresh", onRefresh);
    return () => window.removeEventListener("facturier:hub-refresh", onRefresh);
  }, [refresh]);

  if (!state?.message) return null;

  return (
    <aside
      role="alert"
      aria-live="polite"
      className={
        state.isReadOnly
          ? "w-full bg-red-600/90 text-white border-b border-red-700 px-4 py-2.5 text-sm"
          : "w-full bg-amber-500/90 text-slate-950 border-b border-amber-600 px-4 py-2.5 text-sm"
      }
    >
      <div className="max-w-7xl mx-auto flex items-center gap-2.5">
        {state.isReadOnly ? <Lock className="w-5 h-5 flex-shrink-0" /> : <AlertTriangle className="w-5 h-5 flex-shrink-0" />}
        <span>{state.message}</span>
      </div>
    </aside>
  );
}
