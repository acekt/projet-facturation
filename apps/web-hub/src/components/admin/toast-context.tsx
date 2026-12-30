"use client";

import React, { createContext, useContext, useState, useCallback } from "react";
import { Check, Info, X } from "lucide-react";
import { IconBubble } from "@workspace/ui/components/icon-tile";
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
          "pointer-events-none fixed right-4 left-4 z-[60] flex flex-col gap-2.5 sm:left-auto sm:w-full sm:max-w-[384px]",
          // Sur téléphone, les messages passent au-dessus de la barre du bas.
          openPanels > 0 ? "bottom-24" : "bottom-4 max-md:mb-[62px]"
        )}
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.type === "error" ? "alert" : undefined}
            className="pointer-events-auto flex animate-in items-start gap-3 rounded-2xl bg-popover p-3.5 pr-2.5 text-popover-foreground shadow-lg duration-200 fade-in-0 slide-in-from-bottom-3"
          >
            {t.type === "success" && <IconBubble icon={Check} tone="turquoise" />}
            {t.type === "error" && <IconBubble icon={X} tone="corail" />}
            {t.type === "info" && <IconBubble icon={Info} tone="royal" />}

            <div className="flex min-h-9 min-w-0 flex-1 flex-col justify-center text-sm">
              <p className="font-semibold">{t.title}</p>
              {t.message && <p className="text-pretty text-muted-foreground">{t.message}</p>}
            </div>

            <button
              type="button"
              onClick={() => removeToast(t.id)}
              className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-3 focus-visible:outline-ring"
              aria-label="Fermer la notification"
            >
              <X className="size-4" aria-hidden="true" />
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
