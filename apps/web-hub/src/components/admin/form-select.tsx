"use client";

import type { FieldAria } from "@workspace/ui/components/field-row";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@workspace/ui/components/select";
import { cn } from "@workspace/ui/lib/utils";

/** La liste partagée refuse une valeur vide : « Sans formule », « Toutes les entreprises » passent par ce repère. */
const EMPTY = "aucun";

/** Liste déroulante d'un formulaire du Hub, à poser dans `FieldRow`. */
export function FormSelect<T extends string>({ aria, value, onChange, options, disabled, className }: {
  aria: FieldAria;
  value: T;
  onChange: (value: T) => void;
  /** `value: ""` : l'option « aucun choix ». */
  options: ReadonlyArray<{ value: T; label: string }>;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Select value={value || EMPTY} onValueChange={(next) => onChange((next === EMPTY ? "" : next) as T)} disabled={disabled}>
      <SelectTrigger {...aria} className={cn("w-full", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value || EMPTY} value={option.value || EMPTY}>{option.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
