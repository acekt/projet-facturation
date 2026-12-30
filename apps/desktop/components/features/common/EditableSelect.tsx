"use client";

import * as React from "react";
import { useState, useEffect, useRef, useMemo } from "react";
import { ChevronDown, Plus, Trash2, Check } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import {
  getCustomSelectOptionsAction,
  addCustomSelectOptionAction,
  removeCustomSelectOptionAction,
  type CustomSelectOptionItem,
} from "@/app/actions/custom-options.actions";
import { toUserMessage } from "@/lib/utils/action-error";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { Permissions } from "@/lib/permissions";

export interface SelectOptionItem {
  value: string;
  label: string;
}

interface CachedGroupOptions {
  added: SelectOptionItem[];
  hiddenValues: string[];
}

const optionsCache = new Map<string, CachedGroupOptions>();
const ongoingRequests = new Map<string, Promise<CachedGroupOptions | null>>();

/** Le cache est propre à l'organisation : sans cela, un changement de compte montrait les listes de la précédente. */
const cacheKeyFor = (tenantId: string | null | undefined, groupKey: string) => `${tenantId ?? ""}|${groupKey}`;

async function fetchCachedGroupOptions(cacheKey: string, groupKey: string): Promise<CachedGroupOptions | null> {
  if (optionsCache.has(cacheKey)) {
    return optionsCache.get(cacheKey)!;
  }
  if (ongoingRequests.has(cacheKey)) {
    return ongoingRequests.get(cacheKey)!;
  }
  const promise = (async () => {
    try {
      const res = await getCustomSelectOptionsAction(groupKey);
      if (res.success && res.data) {
        const cached: CachedGroupOptions = {
          added: res.data.added.map((o: CustomSelectOptionItem) => ({
            value: o.value,
            label: o.label,
          })),
          hiddenValues: res.data.hiddenValues.map((v: string) => v.toLowerCase()),
        };
        optionsCache.set(cacheKey, cached);
        return cached;
      }
      return null;
    } catch {
      return null;
    } finally {
      ongoingRequests.delete(cacheKey);
    }
  })();
  ongoingRequests.set(cacheKey, promise);
  return promise;
}

interface EditableSelectProps extends Pick<React.AriaAttributes, "aria-invalid" | "aria-describedby" | "aria-label" | "aria-labelledby"> {
  id?: string;
  groupKey: string;
  value: string;
  onChange: (value: string) => void;
  defaultOptions: Array<string | SelectOptionItem>;
  placeholder?: string;
  addPlaceholder?: string;
  className?: string;
  disabled?: boolean;
  /** Bouton qui ouvre la liste, quand la valeur s'écrit ailleurs, dans un champ libre (motif d'un avoir). */
  trigger?: React.ReactElement;
}

export function EditableSelect({
  id,
  groupKey,
  value,
  onChange,
  defaultOptions,
  placeholder = "Choisir une option",
  addPlaceholder = "Nouvelle option",
  className = "",
  disabled = false,
  trigger,
  ...aria
}: EditableSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  // Lot L3 (ADR-0100, BD-01) : seul l'administrateur ajoute ou retire des options ; l'operateur choisit.
  const canManageOptions = Permissions.manageCustomOptions(useStore((s) => s.user?.role));
  const [customOptions, setCustomOptions] = useState<SelectOptionItem[]>([]);
  const [hiddenValues, setHiddenValues] = useState<string[]>([]);
  const [newOptionText, setNewOptionText] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const cacheKey = cacheKeyFor(useStore((s) => s.user?.tenant_id), groupKey);
  const isFreeText = trigger !== undefined;

  useEffect(() => {
    let active = true;
    fetchCachedGroupOptions(cacheKey, groupKey).then((cached) => {
      if (!active || !cached) return;
      setCustomOptions(cached.added);
      setHiddenValues(cached.hiddenValues);
    });
    return () => {
      active = false;
    };
  }, [cacheKey, groupKey]);

  const normalizedDefaults: SelectOptionItem[] = useMemo(() => {
    return defaultOptions.map((opt) =>
      typeof opt === "string" ? { value: opt, label: opt } : opt
    );
  }, [defaultOptions]);

  const mergedOptions: SelectOptionItem[] = useMemo(() => {
    const map = new Map<string, SelectOptionItem>();
    for (const opt of normalizedDefaults) {
      const key = opt.value.toLowerCase();
      if (!hiddenValues.includes(key)) {
        map.set(key, opt);
      }
    }
    for (const opt of customOptions) {
      const key = opt.value.toLowerCase();
      if (!hiddenValues.includes(key)) {
        map.set(key, opt);
      }
    }
    // Si la valeur courante de l'enregistrement n'est pas dans la liste (ex: ancienne option supprimée),
    // on l'affiche quand même pour préserver l'intégrité de l'enregistrement existant. Sauf quand elle s'écrit
    // dans un champ libre : ce champ la montre déjà, et chaque frappe ajouterait une option.
    if (!isFreeText && value && value.trim() !== "") {
      const currentKey = value.trim().toLowerCase();
      if (!map.has(currentKey)) {
        map.set(currentKey, { value: value.trim(), label: value.trim() });
      }
    }
    return Array.from(map.values());
  }, [normalizedDefaults, customOptions, hiddenValues, value, isFreeText]);

  const selectedLabel = useMemo(() => {
    if (!value) return "";
    const found = mergedOptions.find(
      (o) => o.value.toLowerCase() === value.toLowerCase()
    );
    return found ? found.label : value;
  }, [mergedOptions, value]);

  const handleAddOption = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const trimmed = newOptionText.trim();
    if (!trimmed || isAdding) return;

    setIsAdding(true);
    try {
      const res = await addCustomSelectOptionAction({
        groupKey,
        value: trimmed,
        label: trimmed,
      });
      if (res.success && res.data) {
        optionsCache.delete(cacheKey);
        const addedItem = { value: res.data.value, label: res.data.label };
        setCustomOptions((prev) => [
          ...prev.filter((o) => o.value.toLowerCase() !== addedItem.value.toLowerCase()),
          addedItem,
        ]);
        setHiddenValues((prev) =>
          prev.filter((v) => v !== addedItem.value.toLowerCase())
        );
        onChange(addedItem.value);
        setNewOptionText("");
        setIsOpen(false);
        toast.success(`Option «\u00a0${addedItem.label}\u00a0» ajoutée`);
      } else {
        toast.error(toUserMessage(res.error, "L'option n'a pas pu être ajoutée."));
      }
    } catch {
      toast.error("L'option n'a pas pu être ajoutée.");
    } finally {
      setIsAdding(false);
    }
  };

  const handleRemoveOption = async (optionToRemove: SelectOptionItem) => {
    let res: Awaited<ReturnType<typeof removeCustomSelectOptionAction>>;
    try {
      res = await removeCustomSelectOptionAction({ groupKey, value: optionToRemove.value });
    } catch {
      toast.error("L'option n'a pas pu être retirée.");
      return;
    }
    if (!res.success) {
      toast.error(toUserMessage(res.error, "L'option n'a pas pu être retirée."));
      return;
    }
    optionsCache.delete(cacheKey);
    const lower = optionToRemove.value.toLowerCase();
    setHiddenValues((prev) => (prev.includes(lower) ? prev : [...prev, lower]));
    setCustomOptions((prev) => prev.filter((o) => o.value.toLowerCase() !== lower));
    // Option retirée alors qu'elle était choisie : on vide le champ. Avant, la première option de la liste la
    // remplaçait sans prévenir (un « Virement » devenait « Espèces »).
    if (value.toLowerCase() === lower) onChange("");
    toast.success(`«\u00a0${optionToRemove.label}\u00a0» retiré de la liste (les éléments existants sont conservés)`);
    listRef.current?.querySelector<HTMLButtonElement>("[data-option]")?.focus();
  };

  /** Flèches, Début, Fin et première lettre, comme les autres listes déroulantes. */
  const handleListKeyDown = (e: React.KeyboardEvent<HTMLUListElement>) => {
    const buttons = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>("[data-option]") ?? []);
    if (buttons.length === 0) return;
    const row = (document.activeElement as HTMLElement | null)?.closest("li")?.querySelector<HTMLButtonElement>("[data-option]");
    const index = row ? buttons.indexOf(row) : -1;
    let target: HTMLButtonElement | undefined;
    if (e.key === "ArrowDown") target = buttons[Math.min(index + 1, buttons.length - 1)];
    else if (e.key === "ArrowUp") target = buttons[Math.max(index - 1, 0)];
    else if (e.key === "Home") target = buttons[0];
    else if (e.key === "End") target = buttons[buttons.length - 1];
    else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const letter = e.key.toLowerCase();
      const ordered = [...buttons.slice(index + 1), ...buttons.slice(0, index + 1)];
      target = ordered.find((b) => (b.textContent || "").trim().toLowerCase().startsWith(letter));
    }
    if (target) {
      e.preventDefault();
      target.focus();
    }
  };

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen} modal>
      <PopoverTrigger asChild>
        {trigger ?? (
          <button
            id={id}
            type="button"
            disabled={disabled}
            {...aria}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setIsOpen(true);
              }
            }}
            className={cn(
              // Même champ que les listes déroulantes simples (`SelectTrigger`).
              "flex h-(--commande) w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-input bg-card px-3.5 text-left text-sm text-foreground outline-none transition-[border-color,box-shadow] duration-150 hover:border-slate-400 focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/16 data-[state=open]:border-ring data-[state=open]:ring-4 data-[state=open]:ring-ring/16 aria-invalid:border-destructive aria-invalid:ring-4 aria-invalid:ring-destructive/16 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60",
              className
            )}
          >
            <span className={cn("truncate", selectedLabel ? "text-foreground" : "text-muted-foreground")}>
              {selectedLabel || placeholder}
            </span>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent
        align={isFreeText ? "end" : "start"}
        collisionPadding={8}
        className={cn("max-w-[calc(100vw-1rem)] overflow-hidden p-0", isFreeText ? "w-100" : "w-[max(var(--radix-popover-trigger-width),--spacing(75))]")}
        onOpenAutoFocus={(e) => {
          const target =
            listRef.current?.querySelector<HTMLButtonElement>('[data-option][aria-pressed="true"]') ??
            listRef.current?.querySelector<HTMLButtonElement>("[data-option]");
          if (target) {
            e.preventDefault();
            target.focus();
          }
        }}
      >
        {mergedOptions.length === 0 ? (
          <p className="px-4 py-3.5 text-sm text-muted-foreground">
            {canManageOptions ? "Aucune option. Ajoutez-en une ci-dessous." : "Aucune option disponible."}
          </p>
        ) : (
          <ul ref={listRef} onKeyDown={handleListKeyDown} className="max-h-64 overflow-y-auto overscroll-contain p-1.5">
            {mergedOptions.map((opt) => {
              const isSelected = value.toLowerCase() === opt.value.toLowerCase();
              return (
                <li
                  key={opt.value}
                  className={cn(
                    "group flex items-center rounded-md transition-colors",
                    isSelected ? "bg-primary-light text-primary" : "text-foreground focus-within:bg-surface-hover hover:bg-surface-hover"
                  )}
                >
                  <button
                    type="button"
                    data-option
                    aria-pressed={isSelected}
                    onClick={() => {
                      onChange(opt.value);
                      setIsOpen(false);
                    }}
                    className={cn(
                      "flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2.5 text-left text-sm focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring",
                      isSelected && "font-semibold"
                    )}
                  >
                    <Check aria-hidden="true" className={cn("size-4 shrink-0", isSelected ? "opacity-100" : "opacity-0")} />
                    <span className="truncate" title={opt.label}>{opt.label}</span>
                  </button>
                  {canManageOptions && (
                    <button
                      type="button"
                      aria-label={`Retirer « ${opt.label} » de la liste`}
                      title="Retirer de la liste (n'affecte pas les éléments existants)"
                      onClick={() => void handleRemoveOption(opt)}
                      className="mr-1 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100 focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {canManageOptions && (
          <div className="flex items-center gap-2 border-t border-border bg-surface-sunken p-2.5">
            <Input
              value={newOptionText}
              onChange={(e) => setNewOptionText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  void handleAddOption();
                }
              }}
              aria-label={addPlaceholder}
              placeholder={addPlaceholder}
              maxLength={100}
              className="h-10 min-w-0 flex-1 px-3 text-sm"
            />
            <Button
              type="button"
              variant="soft"
              disabled={!newOptionText.trim() || isAdding}
              onClick={handleAddOption}
              className="h-10 shrink-0 px-3"
            >
              <Plus /> Ajouter
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
