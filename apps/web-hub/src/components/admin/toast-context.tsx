"use client";

import React, { createContext, useContext, useState, useCallback } from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { cn } from "@workspace/ui/lib/utils";

type ToastType = "success" | "error" | "info";

interface Toast {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
}

interface ToastContextValue {
  showToast: (type: ToastType, title: string, message?: string) => void;
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
  /** Appelé par un tiroir à son ouverture ; rend la fonction à appeler à sa fermeture. */
  holdForPanel: () => () => void;
}

/** Repère de la zone des messages : un clic dedans ne doit pas fermer le tiroir ouvert. */
export const TOAST_REGION_SELECTOR = "[data-toast-region]";

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [openPanels, setOpenPanels] = useState(0);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (type: ToastType, title: string, message?: string) => {
      const id = `${Date.now()}-${Math.random()}`;
      setToasts((prev) => [...prev, { id, type, title, message }]);

      // Durée selon la longueur du texte : un message de deux phrases disparaissait avant d'être lu.
      const length = title.length + (message?.length ?? 0);
      setTimeout(() => {
        removeToast(id);
      }, Math.min(15_000, (type === "error" ? 6_000 : 4_000) + length * 45));
    },
    [removeToast]
  );

  const success = useCallback(
    (title: string, message?: string) => showToast("success", title, message),
    [showToast]
  );
  const error = useCallback(
    (title: string, message?: string) => showToast("error", title, message),
    [showToast]
  );
  const info = useCallback(
    (title: string, message?: string) => showToast("info", title, message),
    [showToast]
  );

  // Les messages s'affichent en bas à droite, là où un tiroir place ses boutons : ils recouvraient « Suspendre » ou
  // « Créer » et bloquaient le clic. Ouvrir un tiroir ferme donc les confirmations déjà affichées ; une erreur reste,
  // mais au-dessus du pied du tiroir.
  const holdForPanel = useCallback(() => {
    setToasts((prev) => prev.filter((t) => t.type === "error"));
    setOpenPanels((n) => n + 1);
    return () => setOpenPanels((n) => n - 1);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, success, error, info, holdForPanel }}>
      {children}

      {/* Rendu des toasts flottants */}
      <div
        aria-live="polite"
        data-toast-region
        className={cn(
          "fixed right-4 left-4 sm:left-auto z-[60] flex flex-col gap-2 sm:w-full sm:max-w-sm pointer-events-none",
          openPanels > 0 ? "bottom-24" : "bottom-4"
        )}
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.type === "error" ? "alert" : undefined}
            className={cn(
              "pointer-events-auto p-4 rounded-2xl border shadow-xl flex items-start gap-3 backdrop-blur-md animate-in slide-in-from-bottom-5 duration-200 bg-card text-foreground",
              t.type === "success" && "border-accent/40 bg-accent/5",
              t.type === "error" && "border-destructive/40 bg-destructive/5",
              t.type === "info" && "border-primary/40 bg-primary/5"
            )}
          >
            {t.type === "success" && <CheckCircle2 className="h-5 w-5 text-accent shrink-0 mt-0.5" />}
            {t.type === "error" && <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />}
            {t.type === "info" && <Info className="h-5 w-5 text-primary shrink-0 mt-0.5" />}

            <div className="flex-1 min-w-0 text-xs">
              <p className="font-bold tracking-tight text-foreground">{t.title}</p>
              {t.message && <p className="mt-0.5 text-muted-foreground leading-relaxed">{t.message}</p>}
            </div>

            <button
              type="button"
              onClick={() => removeToast(t.id)}
              className="text-muted-foreground hover:text-foreground shrink-0 p-0.5 rounded focus:outline-none cursor-pointer"
              aria-label="Fermer la notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    // Fournit un fallback sécurisé si appelé hors d'un ToastProvider
    return {
      showToast: () => {},
      success: () => {},
      error: () => {},
      info: () => {},
      holdForPanel: () => () => {},
    };
  }
  return context;
}
