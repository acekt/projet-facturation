"use client";

import { createContext, useContext, useEffect, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { CircleAlert, Loader2, type LucideIcon } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { DialogHead, dialogFootClassName } from "@workspace/ui/components/details";
import { Dialog, DialogContent } from "@workspace/ui/components/dialog";
import { FieldRow } from "@workspace/ui/components/field-row";
import { IconBubble, type Tone } from "@workspace/ui/components/icon-tile";
import { TOAST_REGION_SELECTOR, useToast } from "@/components/admin/toast-context";
import { useFieldErrors } from "@/lib/use-field-errors";

const PanelErrors = createContext<Record<string, string>>({});

/** Champ d'un tiroir : ce qui lui manque s'affiche dessous à l'envoi, d'après ses propres règles (`required`, `minLength`…). */
export function PanelField(props: ComponentProps<typeof FieldRow>) {
  const errors = useContext(PanelErrors);
  return <FieldRow {...props} error={props.error ?? errors[props.id]} />;
}

/** Refus du serveur, juste au-dessus des boutons du tiroir. */
export function PanelError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="flex items-start gap-3 rounded-xl bg-corail-soft px-4 py-3 text-sm font-medium text-corail-ink">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
      <span className="min-w-0 text-pretty break-words">{children}</span>
    </p>
  );
}

/**
 * Tiroir latéral unique du Hub (ADR-0106) : même en-tête, corps qui défile et pied fixe pour toutes les actions.
 * Il ne se ferme pas pendant l'envoi : l'utilisateur ne saurait pas si l'action a abouti.
 */
export function SidePanel({
  open, onOpenChange, icon, tone = "royal", title, description, status, children,
  onSubmit, submitLabel, busyLabel = "Enregistrement…", submitDisabled, busy = false, footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  icon: LucideIcon;
  /** `corail` : action qui bloque ou retire quelque chose, son bouton est rouge. */
  tone?: Tone;
  title: string;
  description: ReactNode;
  /** Étiquette d'état, à côté du titre. */
  status?: ReactNode;
  children: ReactNode;
  /** Sans `onSubmit`, le tiroir est une simple consultation. */
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
  submitLabel?: string;
  busyLabel?: string;
  submitDisabled?: boolean;
  busy?: boolean;
  footer?: ReactNode;
}) {
  const { holdForPanel } = useToast();
  useEffect(() => (open ? holdForPanel() : undefined), [open, holdForPanel]);
  const { errors, check, recheck, clear } = useFieldErrors();
  useEffect(() => {
    if (open) clear();
  }, [open, clear]);

  const body = (
    <>
      <DialogHead media={<IconBubble icon={icon} tone={tone} className="size-11 [&_svg]:size-5" />} title={title} description={description} status={status} />
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-6 pt-2 pb-6">
        <PanelErrors.Provider value={errors}>{children}</PanelErrors.Provider>
      </div>
      <div className={dialogFootClassName}>
        {footer ?? (
          <>
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              {onSubmit ? "Annuler" : "Fermer"}
            </Button>
            {onSubmit && (
              <Button type="submit" variant={tone === "corail" ? "destructive" : "default"} disabled={busy || submitDisabled}>
                {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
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
        className="gap-0 overflow-hidden p-0 sm:max-w-lg lg:max-w-xl"
        onInteractOutside={(e) => {
          // Fermer un message ne ferme pas le tiroir : la saisie en cours serait perdue.
          if ((e.target as Element | null)?.closest?.(TOAST_REGION_SELECTOR)) e.preventDefault();
        }}
      >
        {onSubmit ? (
          <form
            noValidate
            className="flex h-full min-h-0 flex-col"
            onInput={(e) => recheck(e.currentTarget)}
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && !submitDisabled && check(e.currentTarget)) onSubmit(e);
            }}
          >
            {body}
          </form>
        ) : (
          <div className="flex h-full min-h-0 flex-col">{body}</div>
        )}
      </DialogContent>
    </Dialog>
  );
}
