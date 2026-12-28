"use client";

import * as React from "react";
import { ShieldCheck, UserCheck, CheckCircle2 } from "lucide-react";
import { Label } from "@workspace/ui/components/label";

interface UserRoleSelectorProps {
  value: "admin" | "user";
  onChange: (value: "admin" | "user") => void;
  disabled?: boolean;
  disabledMessage?: string;
  error?: string;
}

export function UserRoleSelector({
  value,
  onChange,
  disabled = false,
  disabledMessage,
  error,
}: UserRoleSelectorProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Label id="role-label" className="text-foreground font-medium text-sm">
          Rôle <span className="text-destructive">*</span>
        </Label>
        {disabled && disabledMessage && (
          <span className="text-[11px] text-muted-foreground italic">{disabledMessage}</span>
        )}
      </div>

      <div role="radiogroup" aria-labelledby="role-label" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* CARTE OPÉRATEUR */}
        <button
          type="button"
          role="radio"
          aria-checked={value === "user"}
          disabled={disabled}
          onClick={() => onChange("user")}
          className={`relative p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
            value === "user"
              ? "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-sm"
              : "border-border bg-card/50 hover:bg-muted/40 hover:border-border/80"
          } ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                    value === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  <UserCheck className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-foreground">Opérateur</h4>
                </div>
              </div>
              {value === "user" && <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />}
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed pt-1">
              Crée et suit les devis, factures, règlements et avoirs, gère les clients, le stock et le livre des comptes. Ne modifie que ses propres documents.
            </p>
          </div>

        </button>

        {/* CARTE ADMINISTRATEUR */}
        <button
          type="button"
          role="radio"
          aria-checked={value === "admin"}
          disabled={disabled}
          onClick={() => onChange("admin")}
          className={`relative p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
            value === "admin"
              ? "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-sm"
              : "border-border bg-card/50 hover:bg-muted/40 hover:border-border/80"
          } ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                    value === "admin"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-foreground">Administrateur</h4>
                </div>
              </div>
              {value === "admin" && <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />}
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed pt-1">
              Accès complet : en plus, gère les utilisateurs, les paramètres, le catalogue, le journal d&apos;audit, les annulations et les suppressions.
            </p>
          </div>

        </button>
      </div>

      {error && <p role="alert" className="text-destructive text-xs">{error}</p>}
    </div>
  );
}

