"use client";

import * as React from "react";
import { Input } from "@workspace/ui/components/input";
import { Textarea } from "@workspace/ui/components/textarea";
import { EditableSelect } from "@/components/features/common/EditableSelect";
import { FieldRow, focusFirstInvalid } from "@/components/features/common/FieldRow";
import { FormDialog } from "@/components/features/common/FormDialog";
import { NumberField } from "@/components/features/common/NumberField";
import { SwitchRow } from "@/components/features/common/SwitchRow";
import type { FieldErrors } from "@/lib/utils/action-error";
import type { ServiceCreateRequest, ServiceUpdateRequest } from "@/lib/types/api";
import { ServiceIcon } from "./ServiceIcon";

export const PREDEFINED_SERVICE_CATEGORIES = [
  "Prestation de services",
  "Conseil & Expertise",
  "Développement & IT",
  "Maintenance & Support",
  "Formation & Coaching",
  "Design & Communication",
  "Logistique & Transport",
  "BTP & Travaux",
  "Fournitures & Équipements",
  "Autre prestation",
] as const;

export const PREDEFINED_STOCK_UNITS = [
  "Unité",
  "Pièce",
  "Kg",
  "Litre",
  "Mètre",
  "Carton",
  "Boîte",
  "Lot",
  "Forfait",
] as const;

export interface ServiceFormData {
  name: string;
  description: string;
  category: string;
  unitPrice: number;
  trackStock?: number;
  stockItemName?: string | null;
  stockQuantity?: number;
  minStockAlert?: number;
  unit?: string | null;
}

export const EMPTY_SERVICE_FORM: ServiceFormData = {
  name: "",
  description: "",
  category: "Prestation de services",
  unitPrice: 0,
  trackStock: 0,
  stockItemName: "",
  stockQuantity: 0,
  minStockAlert: 5,
  unit: "Unité",
};

export type ServiceFormErrors = Partial<Record<keyof ServiceFormData, string>>;

/** Contrôles du formulaire service, communs à la page Services et aux éditeurs de facture et de devis. */
export function validateServiceForm(data: ServiceFormData): ServiceFormErrors {
  const errors: ServiceFormErrors = {};
  if (!data.name.trim()) errors.name = "Indiquez la désignation du service.";
  if (!data.category?.trim()) errors.category = "Choisissez une catégorie.";
  if (data.trackStock && !data.unit?.trim()) errors.unit = "Choisissez une unité.";
  return errors;
}

export function toServiceCreatePayload(data: ServiceFormData): ServiceCreateRequest {
  return {
    name: data.name.trim(),
    description: data.description?.trim() || "",
    category: data.category.trim(),
    unitPrice: Math.round(Number(data.unitPrice) || 0),
    trackStock: data.trackStock ? 1 : 0,
    stockItemName: data.stockItemName?.trim() || null,
    stockQuantity: data.trackStock ? Math.round(Number(data.stockQuantity) || 0) : 0,
    minStockAlert: Math.round(Number(data.minStockAlert ?? 5)),
    unit: data.unit?.trim() || "Unité",
  };
}

/**
 * À la modification, la quantité en stock n'est pas envoyée : la valeur affichée peut dater d'avant une vente, et
 * le serveur l'enregistrait alors comme un ajustement de stock que personne n'avait demandé (ADR-0106).
 */
export function toServiceUpdatePayload(data: ServiceFormData): ServiceUpdateRequest {
  const { stockQuantity: _notSent, ...rest } = toServiceCreatePayload(data);
  return rest;
}

interface ServiceFormDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  isEdit: boolean;
  formData: ServiceFormData;
  onChange: (data: ServiceFormData) => void;
  /** Appelé seulement si les champs sont valides. Renvoie les champs refusés par le serveur (nom déjà pris…). */
  onSubmit: (e: React.FormEvent) => Promise<FieldErrors | void>;
  isSubmitting: boolean;
}

export function ServiceFormDialog({
  isOpen,
  onOpenChange,
  isEdit,
  formData,
  onChange,
  onSubmit,
  isSubmitting,
}: ServiceFormDialogProps) {
  const [showErrors, setShowErrors] = React.useState(false);
  const [serverErrors, setServerErrors] = React.useState<FieldErrors>({});
  const errors: ServiceFormErrors = { ...serverErrors, ...(showErrors ? validateServiceForm(formData) : {}) };
  // Suivi déjà actif sur la fiche enregistrée : il ne se désactive plus (l'historique de stock en dépend).
  const [wasTracked, setWasTracked] = React.useState(false);

  React.useEffect(() => {
    if (!isOpen) return;
    setShowErrors(false);
    setServerErrors({});
    setWasTracked(isEdit && Boolean(formData.trackStock));
    // À l'ouverture seulement : cocher « suivi » dans le formulaire ne doit pas verrouiller la case.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isEdit]);

  const set = (patch: Partial<ServiceFormData>) => {
    // Un champ corrigé n'est plus en erreur : le serveur redira le contraire s'il le faut.
    setServerErrors((current) => Object.fromEntries(Object.entries(current).filter(([field]) => !(field in patch))));
    onChange({ ...formData, ...patch });
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // La fenêtre s'ouvre aussi depuis un éditeur : la validation du service ne doit pas remonter au document.
    e.stopPropagation();
    const form = e.currentTarget;
    if (Object.keys(validateServiceForm(formData)).length > 0) {
      setShowErrors(true);
      focusFirstInvalid(form);
      return;
    }
    void onSubmit(e).then((rejected) => {
      if (!rejected || Object.keys(rejected).length === 0) return;
      setServerErrors(rejected);
      focusFirstInvalid(form);
    });
  };

  return (
    <FormDialog
      open={isOpen}
      onOpenChange={onOpenChange}
      media={<ServiceIcon service={formData} className="size-12" />}
      title={isEdit ? "Modifier le service" : "Nouveau service"}
      description={isEdit ? "Les documents déjà créés gardent leur prix." : "Une prestation, ou un article dont l'application suit le stock."}
      onSubmit={handleSubmit}
      isPending={isSubmitting}
      submitLabel={isEdit ? "Enregistrer les modifications" : "Enregistrer le service"}
      className="sm:max-w-[600px]"
    >
      <FieldRow id="service-name" label="Désignation" required error={errors.name}>
        {(aria) => (
          <Input {...aria} value={formData.name} onChange={(e) => set({ name: e.target.value })} maxLength={255} autoComplete="off" disabled={isSubmitting} />
        )}
      </FieldRow>

      <div className="grid items-start gap-4 sm:grid-cols-2">
        <FieldRow id="service-category" label="Catégorie" required error={errors.category}>
          {(aria) => (
            <EditableSelect
              {...aria}
              groupKey="service_category"
              value={formData.category}
              onChange={(val) => set({ category: val })}
              defaultOptions={[...PREDEFINED_SERVICE_CATEGORIES]}
              placeholder="Choisir une catégorie"
              addPlaceholder="Nouvelle catégorie"
              disabled={isSubmitting}
            />
          )}
        </FieldRow>
        <FieldRow id="service-price" label="Prix unitaire HT en FCFA" required>
          {(aria) => (
            <NumberField {...aria} value={formData.unitPrice} onValueChange={(unitPrice) => set({ unitPrice })} className="font-semibold tabular-nums" disabled={isSubmitting} />
          )}
        </FieldRow>
      </div>

      <FieldRow id="service-description" label="Description" optional>
        {(aria) => (
          <Textarea
            {...aria}
            value={formData.description}
            onChange={(e) => set({ description: e.target.value })}
            maxLength={5000}
            className="max-h-40 min-h-[72px]"
            disabled={isSubmitting}
          />
        )}
      </FieldRow>

      <div className="rounded-2xl border border-border bg-surface-sunken p-4">
        <SwitchRow
          id="track-stock"
          label="Suivre le stock"
          hint={
            wasTracked
              ? "Le suivi ne se désactive plus\u00a0: l'historique des mouvements en dépend."
              : "Pour un article physique\u00a0: les factures déduisent la quantité vendue."
          }
          checked={Boolean(formData.trackStock)}
          onCheckedChange={(checked) => set({ trackStock: checked ? 1 : 0 })}
          disabled={isSubmitting || wasTracked}
        />
        {Boolean(formData.trackStock) && (
          <div className="mt-4 space-y-4 border-t border-border pt-4">
            <FieldRow
              id="stock-item-name"
              label="Nom de l'article en stock"
              optional
              hint="Affiché dans la gestion de stock. Si ce champ est vide, la désignation est utilisée."
            >
              {(aria) => (
                <Input
                  {...aria}
                  value={formData.stockItemName ?? ""}
                  onChange={(e) => set({ stockItemName: e.target.value })}
                  maxLength={255}
                  autoComplete="off"
                  disabled={isSubmitting}
                />
              )}
            </FieldRow>
            <div className="grid items-start gap-4 sm:grid-cols-3">
              <FieldRow id="stock-initial" label={isEdit ? "Stock actuel" : "Stock initial"}>
                {(aria) => (
                  <NumberField {...aria} value={formData.stockQuantity} onValueChange={(stockQuantity) => set({ stockQuantity })} disabled={isSubmitting || isEdit} className="tabular-nums" />
                )}
              </FieldRow>
              <FieldRow id="stock-alert" label="Seuil d'alerte">
                {(aria) => (
                  <NumberField {...aria} value={formData.minStockAlert ?? 5} onValueChange={(minStockAlert) => set({ minStockAlert })} disabled={isSubmitting} className="tabular-nums" />
                )}
              </FieldRow>
              <FieldRow id="stock-unit" label="Unité" error={errors.unit}>
                {(aria) => (
                  <EditableSelect
                    {...aria}
                    groupKey="stock_unit"
                    value={formData.unit || ""}
                    onChange={(val) => set({ unit: val })}
                    defaultOptions={[...PREDEFINED_STOCK_UNITS]}
                    placeholder="Unité"
                    addPlaceholder="Nouvelle unité"
                    disabled={isSubmitting}
                  />
                )}
              </FieldRow>
            </div>
            {isEdit && <p className="text-sm text-muted-foreground">Pour changer la quantité, enregistrez un mouvement dans la gestion de stock.</p>}
          </div>
        )}
      </div>
    </FormDialog>
  );
}
