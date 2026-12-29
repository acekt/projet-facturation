"use client";

import { useEffect, type FormEvent, type ReactNode } from "react";
import { Loader2, type LucideIcon } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@workspace/ui/components/dialog";
import { Label } from "@workspace/ui/components/label";
import { cn } from "@workspace/ui/lib/utils";
import { TOAST_REGION_SELECTOR, useToast } from "@/components/admin/toast-context";

const ICON_TONES = {
  primary: "bg-primary/10 border-primary/20 text-primary",
  danger: "bg-destructive/10 border-destructive/20 text-destructive",
  warning: "bg-amber-500/10 border-amber-500/20 text-amber-600 dark:text-amber-400",
};

export const FIELD_CLASS =
  "w-full h-10 rounded-xl bg-secondary/50 border border-border px-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 aria-invalid:border-destructive";
export const TEXTAREA_CLASS = cn(FIELD_CLASS, "h-auto p-3 leading-relaxed");

/** Champ de formulaire du Hub : libellé relié au champ, aide et erreur annoncées. */
export function PanelField({ id, label, required, hint, error, children }: {
  id: string;
  label: string;
  required?: boolean;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs font-semibold text-foreground">
        {label}
        {required && <span className="text-destructive" aria-hidden="true"> *</span>}
      </Label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

export function PanelError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-xs text-destructive bg-destructive/10 border border-destructive/20 p-3 rounded-xl">
      {children}
    </p>
  );
}

/**
 * Tiroir latéral unique du Hub (ADR-0106) : même en-tête, corps qui défile et pied fixe pour toutes les actions.
 * Il ne se ferme pas pendant l'envoi : l'utilisateur ne saurait pas si l'action a abouti.
 */
export function SidePanel({
  open, onOpenChange, icon: Icon, tone = "primary", title, description, children,
  onSubmit, submitLabel, busyLabel = "Enregistrement…", submitDisabled, submitTone = "primary", busy = false, footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  icon: LucideIcon;
  tone?: keyof typeof ICON_TONES;
  title: string;
  description: ReactNode;
  children: ReactNode;
  /** Sans `onSubmit`, le tiroir est une simple consultation. */
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
  submitLabel?: string;
  busyLabel?: string;
  submitDisabled?: boolean;
  submitTone?: "primary" | "danger";
  busy?: boolean;
  footer?: ReactNode;
}) {
  const { holdForPanel } = useToast();
  useEffect(() => (open ? holdForPanel() : undefined), [open, holdForPanel]);

  const body = (
    <>
      <div className="flex items-start gap-3 p-6 pr-12 border-b border-border shrink-0">
        <div className={cn("h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5", ICON_TONES[tone])}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1 min-w-0">
          <DialogTitle className="text-lg font-bold tracking-tight leading-snug">{title}</DialogTitle>
          <DialogDescription className="text-xs">{description}</DialogDescription>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-5">{children}</div>
      <div className="p-4 border-t border-border shrink-0 flex flex-wrap items-center justify-end gap-3">
        {footer ?? (
          <>
            <Button type="button" variant="outline" size="sm" className="text-xs" disabled={busy} onClick={() => onOpenChange(false)}>
              {onSubmit ? "Annuler" : "Fermer"}
            </Button>
            {onSubmit && (
              <Button type="submit" size="sm" className="text-xs" variant={submitTone === "danger" ? "destructive" : "default"} disabled={busy || submitDisabled}>
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                {busy ? busyLabel : submitLabel}
              </Button>
            )}
          </>
        )}
      </div>
    </>
  );
  return (
    <Dialog open={open} onOpenChange={(next) => { if (next || !busy) onOpenChange(next); }}>
      <DialogContent
        side="right"
        className="sm:max-w-lg lg:max-w-xl p-0 gap-0 overflow-hidden"
        onInteractOutside={(e) => {
          // Fermer un message ne ferme pas le tiroir : la saisie en cours serait perdue.
          if ((e.target as Element | null)?.closest?.(TOAST_REGION_SELECTOR)) e.preventDefault();
        }}
      >
        {onSubmit ? (
          <form
            className="flex flex-col h-full min-h-0"
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && !submitDisabled) onSubmit(e);
            }}
          >
            {body}
          </form>
        ) : (
          <div className="flex flex-col h-full min-h-0">{body}</div>
        )}
      </DialogContent>
    </Dialog>
  );
}
