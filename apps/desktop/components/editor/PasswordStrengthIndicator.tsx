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
    <ul aria-label="Exigences du mot de passe" className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
      {rules.map(([met, label]) => (
        <li key={label} className={cn("flex items-center gap-1.5", met ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}>
          {met ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Circle className="w-3.5 h-3.5 shrink-0 opacity-60" />}
          <span>{label}</span>
          <span className="sr-only">{met ? " : rempli" : " : manquant"}</span>
        </li>
      ))}
    </ul>
  );
}
