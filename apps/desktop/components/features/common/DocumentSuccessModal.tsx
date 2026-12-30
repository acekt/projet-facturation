"use client";

import * as React from "react";
import { Check, FileText } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@workspace/ui/components/dialog";
import { dialogFootClassName } from "@/components/features/common/DetailsDialog";
import { cn } from "@/lib/utils";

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
        className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[484px]"
      >
        {/* Temps restant avant la fermeture ; pleine dès que la personne touche à la fenêtre. */}
        <div aria-hidden="true" className="h-1 shrink-0 bg-turquoise-soft">
          <div className="h-full bg-turquoise transition-[width] duration-100 ease-linear" style={{ width: isHeld ? "100%" : `${progressPercent}%` }} />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-9 pb-6 text-center">
          <span
            aria-hidden="true"
            className="mx-auto flex size-[60px] animate-in items-center justify-center rounded-full bg-linear-to-b from-[#22c0ae] to-[#0c9384] text-white shadow-[0_0_0_9px_var(--turquoise-soft),0_16px_26px_-10px_rgba(12,147,132,.6)] duration-300 ease-out zoom-in-50 motion-reduce:animate-none"
          >
            <Check className="size-7" strokeWidth={3} />
          </span>
          <DialogTitle className="pt-6">{title}</DialogTitle>
          <DialogDescription className="mx-auto max-w-[36ch] pt-1 text-pretty">{subtitle}</DialogDescription>
          <dl className="mt-5 divide-y divide-border rounded-2xl border border-border bg-surface-sunken px-4 py-1 text-left text-sm">
            {validDetails.map((detail) => (
              <div key={detail.label} className="flex items-baseline justify-between gap-5 py-2.5">
                <dt className="shrink-0 text-muted-foreground">{detail.label}</dt>
                <dd className={cn("min-w-0 text-right break-words text-foreground", detail.isAmount ? "text-base font-bold tabular-nums" : "font-medium")}>{detail.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className={dialogFootClassName}>
          <span className="mr-auto text-sm text-muted-foreground tabular-nums">{isHeld ? "" : `Fermeture dans ${secondsLeft} s`}</span>
          <Button variant="outline" onClick={handleClose}>
            {closeLabel}
          </Button>
          {onPreview && (
            <Button onClick={handlePreview}>
              <FileText /> {previewLabel}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Re-export as CreationSuccessModal for seamless backwards compatibility
export { DocumentSuccessModal as CreationSuccessModal };

