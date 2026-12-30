"use client";

import * as React from "react";
import { Check, Circle } from "lucide-react";
import { cn } from "@/lib/utils";
import { checkPassword } from "@/lib/utils/password";

interface PasswordStrengthIndicatorProps {
  password?: string;
  /** Mot de passe facultatif (modification d'un compte) : rien n'est affiché tant que le champ est vide. */
  isOptional?: boolean;
}

/** Exigences du mot de passe, cochées au fil de la saisie. Les mêmes partout, et les mêmes que le serveur. */
export function PasswordStrengthIndicator({ password = "", isOptional = false }: PasswordStrengthIndicatorProps) {
  if (isOptional && !password) return null;

  const checks = checkPassword(password);
  const rules: Array<[boolean, string]> = [
    [checks.length, "8 caractères minimum"],
    [checks.upper, "Une majuscule"],
    [checks.lower, "Une minuscule"],
    [checks.digit, "Un chiffre"],
  ];

  return (
    <ul aria-label="Exigences du mot de passe" className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
      {rules.map(([met, label]) => (
        <li key={label} className={cn("flex items-center gap-1.5", met ? "text-turquoise-ink" : "text-muted-foreground")}>
          {met ? <Check className="size-4 shrink-0" strokeWidth={2.6} /> : <Circle className="size-4 shrink-0 opacity-60" />}
          <span>{label}</span>
          <span className="sr-only">{met ? "\u00a0: rempli" : "\u00a0: manquant"}</span>
        </li>
      ))}
    </ul>
  );
}
