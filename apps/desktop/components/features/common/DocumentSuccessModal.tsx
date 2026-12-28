"use client";

import * as React from "react";
import { FileText, ArrowRight } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@workspace/ui/components/dialog";
import { VisuallyHidden } from "@workspace/ui/components/visually-hidden";

export interface DocumentSuccessModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle: string;
  details: { label: string; value: React.ReactNode; isAmount?: boolean }[];
  onClose: () => void;
  onPreview?: () => void;
  previewLabel?: string;
  closeLabel?: string;
  autoCloseDurationMs?: number;
}

export function DocumentSuccessModal({
  isOpen,
  onOpenChange,
  title,
  subtitle,
  details,
  onClose,
  onPreview,
  previewLabel = "Aperçu du document",
  closeLabel = "Fermer",
  autoCloseDurationMs = 5000,
}: DocumentSuccessModalProps) {
  const [msRemaining, setMsRemaining] = React.useState(autoCloseDurationMs);
  const timerRef = React.useRef<NodeJS.Timeout | null>(null);
  const intervalRef = React.useRef<NodeJS.Timeout | null>(null);
  const isCanceledRef = React.useRef(false);
  // La page parente recrée `onClose` à chaque rendu : dépendre d'elle relançait le compte à rebours à zéro.
  const onCloseRef = React.useRef(onClose);
  React.useEffect(() => {
    onCloseRef.current = onClose;
  });
  /** Vrai dès que la personne interagit avec la fenêtre : elle ne se ferme plus toute seule. */
  const [isHeld, setIsHeld] = React.useState(false);

  const clearTimers = React.useCallback(() => {
    isCanceledRef.current = true;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    if (!isOpen) {
      clearTimers();
      setMsRemaining(autoCloseDurationMs);
      setIsHeld(false);
      return;
    }

    isCanceledRef.current = false;
    setMsRemaining(autoCloseDurationMs);
    const startTime = Date.now();

    intervalRef.current = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const remaining = Math.max(0, autoCloseDurationMs - elapsed);
      setMsRemaining(remaining);
    }, 100);

    timerRef.current = setTimeout(() => {
      if (!isCanceledRef.current) {
        clearTimers();
        onCloseRef.current();
      }
    }, autoCloseDurationMs);

    return () => {
      clearTimers();
    };
  }, [isOpen, autoCloseDurationMs, clearTimers]);

  const holdOpen = () => {
    if (isHeld) return;
    clearTimers();
    setIsHeld(true);
  };

  const handlePreview = () => {
    clearTimers();
    if (onPreview) onPreview();
  };

  const handleClose = () => {
    clearTimers();
    onClose();
  };

  const validDetails = React.useMemo(
    () =>
      details.filter(
        (d) =>
          d.value !== undefined &&
          d.value !== null &&
          String(d.value).trim() !== "" &&
          d.value !== "—"
      ),
    [details]
  );

  const secondsLeft = Math.ceil(msRemaining / 1000);
  const progressPercent = Math.max(0, Math.min(100, (msRemaining / autoCloseDurationMs) * 100));

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) clearTimers();
        onOpenChange(open);
      }}
    >
      <DialogContent
        showCloseButton={false}
        onPointerMove={holdOpen}
        onKeyDown={holdOpen}
        className="fixed left-[50%] top-[50%] z-50 -translate-x-1/2 -translate-y-1/2 sm:max-w-[440px] p-0 overflow-hidden bg-white dark:bg-card rounded-2xl shadow-2xl border border-slate-200 dark:border-border"
      >
        <DialogHeader>
          <VisuallyHidden>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{subtitle}</DialogDescription>
          </VisuallyHidden>
        </DialogHeader>

        <div className="relative p-6 pt-7 flex flex-col items-center w-full">
          {/* Barre de progression supérieure de 5s */}
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full bg-emerald-500 transition-all ease-linear"
              style={{ width: isHeld ? "100%" : `${progressPercent}%` }}
            />
          </div>

          <div className="w-full space-y-4 text-center">
            {/* Coche SVG animée émeraude minimaliste */}
            <div className="relative w-14 h-14 mx-auto flex items-center justify-center">
              <div className="w-12 h-12 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shadow-xs">
                <svg
                  className="w-6 h-6"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
            </div>

            <div>
              <h3 className="text-base font-bold text-foreground">
                {title}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {subtitle}
              </p>
            </div>

            <div className="bg-secondary/40 border border-border rounded-xl p-4 text-left space-y-2.5 text-xs w-full">
              {validDetails.map((detail, idx) => (
                <div
                  key={idx}
                  className={`flex justify-between items-center ${
                    idx === 0 ? "pb-2 border-b border-border/60" : ""
                  } ${
                    idx === validDetails.length - 1 && validDetails.length > 2
                      ? "pt-1 border-t border-border/40"
                      : ""
                  }`}
                >
                  <span className="text-muted-foreground">{detail.label}</span>
                  <span
                    className={`font-medium text-foreground ${
                      detail.isAmount
                        ? "font-bold text-sm tabular-nums text-foreground"
                        : ""
                    }`}
                  >
                    {detail.value}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-1 w-full">
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {isHeld ? "" : `Fermeture dans ${secondsLeft} s`}
              </span>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={handleClose} className="cursor-pointer">
                  {closeLabel}
                </Button>
                {onPreview && (
                  <Button
                    size="sm"
                    onClick={handlePreview}
                    className="gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    {previewLabel}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Re-export as CreationSuccessModal for seamless backwards compatibility
export { DocumentSuccessModal as CreationSuccessModal };

