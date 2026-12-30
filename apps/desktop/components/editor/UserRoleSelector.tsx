"use client";

import * as React from "react";
import { ShieldCheck, UserRound } from "lucide-react";
import { IconBubble } from "@workspace/ui/components/icon-tile";
import { cn } from "@/lib/utils";
import { ROLE_LABELS } from "@/lib/utils/role-rights";

const ROLES = [
  { value: "user", icon: UserRound, hint: "Devis, factures, règlements, clients, stock et livre. Ne modifie que ses propres documents." },
  { value: "admin", icon: ShieldCheck, hint: "Tout, y compris les comptes, le catalogue, les paramètres et les annulations." },
] as const;

interface UserRoleSelectorProps {
  value: "admin" | "user";
  onChange: (value: "admin" | "user") => void;
  disabled?: boolean;
  /** Pourquoi le choix est bloqué. */
  disabledMessage?: string;
  error?: string;
}

/** Choix du rôle : deux cartes, la souris et les flèches du clavier. */
export function UserRoleSelector({ value, onChange, disabled = false, disabledMessage, error }: UserRoleSelectorProps) {
  return (
    <div>
      <div role="radiogroup" aria-label="Rôle" aria-describedby={disabled && disabledMessage ? "role-locked" : undefined} className="grid gap-3 @min-[560px]/formulaire:grid-cols-2">
        {ROLES.map(({ value: role, icon, hint }) => {
          const chosen = value === role;
          return (
            <label
              key={role}
              className={cn(
                "flex gap-3.5 rounded-2xl border p-4 transition-colors has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
                chosen ? "border-primary bg-primary-light shadow-[inset_0_0_0_1px_var(--primary)]" : "border-border",
                disabled ? "cursor-not-allowed opacity-70" : cn("cursor-pointer", !chosen && "hover:border-input hover:bg-surface-hover")
              )}
            >
              <input type="radio" name="role" value={role} checked={chosen} disabled={disabled} onChange={() => onChange(role)} className="sr-only" />
              <IconBubble icon={icon} tone={chosen ? "royal" : "neutre"} className={cn("size-10 [&_svg]:size-[19px]", chosen && "bg-primary text-primary-foreground")} />
              <span className="min-w-0">
                <span className="block text-[15px] leading-snug font-bold">{ROLE_LABELS[role]}</span>
                <span className="block pt-0.5 text-sm text-pretty text-muted-foreground">{hint}</span>
              </span>
            </label>
          );
        })}
      </div>
      {disabled && disabledMessage && <p id="role-locked" className="pt-2.5 text-sm text-muted-foreground">{disabledMessage}</p>}
      {error && <p role="alert" className="pt-2 text-sm font-medium text-destructive">{error}</p>}
    </div>
  );
}
