"use client";

import { useEffect, useRef } from "react";
import { KeyRound } from "lucide-react";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { AUTH_FIELD_CLASS, FieldWithIcon } from "@/components/auth/auth-screen";

/** Champ du code à 6 chiffres, le même à l'activation et à la vérification. Un code collé avec une espace est accepté. */
export function TotpCodeField({ id, label, value, onChange, disabled, invalid, errorId, autoFocus }: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  errorId?: string;
  autoFocus?: boolean;
}) {
  // Bloqué pendant la vérification, le champ perd le curseur : il lui est rendu dès qu'un nouveau code peut être saisi.
  const field = useRef<HTMLInputElement>(null);
  const wasDisabled = useRef(disabled);
  useEffect(() => {
    if (wasDisabled.current && !disabled && document.activeElement === document.body) field.current?.focus();
    wasDisabled.current = disabled;
  }, [disabled]);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <FieldWithIcon icon={KeyRound}>
        <Input
          ref={field}
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="123456"
          value={value}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
          className={`${AUTH_FIELD_CLASS} pr-[50px] text-center text-[22px] font-semibold tracking-[0.32em] tabular-nums placeholder:font-normal placeholder:text-muted-foreground/55`}
          autoFocus={autoFocus}
          required
        />
      </FieldWithIcon>
    </div>
  );
}
