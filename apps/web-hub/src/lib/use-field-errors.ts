"use client";

import { useCallback, useState } from "react";
import { focusFirstInvalid } from "@workspace/ui/components/field-row";
import { formatNumber } from "@/lib/format";

/** Ce qui manque à un champ, d'après ses propres règles (`required`, `minLength`, `pattern`, `min`). */
export function fieldError(field: HTMLInputElement | HTMLTextAreaElement): string | null {
  const text = field.value.trim();
  if (field.validity.badInput) return "Saisissez un nombre.";
  if (!text) return field.required ? "Ce champ est à remplir." : null;
  if (field.validity.typeMismatch) return "Écrivez l'adresse en entier, comme nom@exemple.com.";
  if (field.minLength > 0 && text.length < field.minLength) return `${field.minLength} caractères au moins.`;
  if (field instanceof HTMLTextAreaElement) return null;
  if (field.validity.patternMismatch) return `${field.title}.`;
  if (field.validity.rangeUnderflow) return `${formatNumber(Number(field.min))} au moins.`;
  return field.validity.stepMismatch ? "Un nombre entier." : null;
}

function errorsOf(form: HTMLFormElement): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of Array.from(form.elements)) {
    if (!field.id || !(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) continue;
    const error = fieldError(field);
    if (error) errors[field.id] = error;
  }
  return errors;
}

/**
 * Erreurs de saisie d'un formulaire, par identifiant de champ (ADR-0109). Elles remplacent la bulle du navigateur, écrite
 * dans sa langue et disparue au premier clic. À employer avec `noValidate`.
 */
export function useFieldErrors() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  /** À l'envoi : `false` s'il reste une erreur, et le curseur va au premier champ à corriger. */
  const check = useCallback((form: HTMLFormElement): boolean => {
    const found = errorsOf(form);
    setErrors(found);
    if (Object.keys(found).length === 0) return true;
    focusFirstInvalid(form);
    return false;
  }, []);
  const any = Object.keys(errors).length > 0;
  /** Pendant la saisie : une erreur corrigée s'efface, aucune nouvelle n'apparaît. Après le rendu, car un champ peut en remplir un autre. */
  const recheck = (form: HTMLFormElement) => {
    if (!any) return;
    setTimeout(() => {
      const now = errorsOf(form);
      setErrors((all) => Object.fromEntries(Object.keys(all).filter((id) => now[id]).map((id) => [id, now[id]])));
    });
  };
  const clear = useCallback(() => setErrors({}), []);
  return { errors, check, recheck, clear };
}
