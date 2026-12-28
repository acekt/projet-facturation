"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@workspace/ui/components/dialog";
import { VisuallyHidden } from "@workspace/ui/components/visually-hidden";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { FieldRow, focusFirstInvalid } from "@/components/features/common/FieldRow";
import type { FieldErrors } from "@/lib/utils/action-error";
import type { ClientCreateRequest } from "@/lib/types/api";
import { EMAIL_ERROR, PHONE_ERROR, isValidEmail, isValidPhone } from "@/lib/utils/contact";

export interface ClientFormData {
  name: string;
  email: string;
  phone: string;
  address: string;
  nif: string;
  rccm: string;
  status: "active" | "inactive";
}

export const EMPTY_CLIENT_FORM: ClientFormData = {
  name: "",
  email: "",
  phone: "",
  address: "",
  nif: "",
  rccm: "",
  status: "active",
};

/** Valeurs envoyées au serveur : espaces retirés, champ vide enregistré comme absent. */
export function toClientPayload(data: ClientFormData): ClientCreateRequest {
  const orNull = (value: string | null | undefined) => value?.trim() || null;
  return {
    name: data.name.trim(),
    email: orNull(data.email),
    phone: data.phone.trim(),
    address: orNull(data.address),
    nif: orNull(data.nif),
    rccm: orNull(data.rccm),
    status: data.status || "active",
  };
}

export type ClientFormErrors = Partial<Record<keyof ClientFormData, string>>;

/** Contrôles du formulaire client, communs à la page Clients et aux éditeurs de facture et de devis. */
export function validateClientForm(data: ClientFormData): ClientFormErrors {
  const errors: ClientFormErrors = {};
  if (!data.name.trim()) errors.name = "Indiquez le nom ou la raison sociale.";
  if (!data.phone?.trim()) errors.phone = "Indiquez le numéro de téléphone.";
  else if (!isValidPhone(data.phone)) errors.phone = PHONE_ERROR;
  if (data.email?.trim() && !isValidEmail(data.email)) errors.email = EMAIL_ERROR;
  return errors;
}

interface ClientFormDialogProps {
  mode: "add" | "edit";
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  data: ClientFormData;
  onChange: (data: ClientFormData) => void;
  /** Appelé seulement si les champs sont valides. Renvoie les champs refusés par le serveur (nom déjà pris…). */
  onSubmit: (e: React.FormEvent) => Promise<FieldErrors | void>;
  isSubmitting: boolean;
}

export function ClientFormDialog({
  mode,
  isOpen,
  onOpenChange,
  data,
  onChange,
  onSubmit,
  isSubmitting,
}: ClientFormDialogProps) {
  const isEdit = mode === "edit";
  const [showErrors, setShowErrors] = React.useState(false);
  const [serverErrors, setServerErrors] = React.useState<FieldErrors>({});
  const formRef = React.useRef<HTMLFormElement>(null);
  const errors: ClientFormErrors = { ...serverErrors, ...(showErrors ? validateClientForm(data) : {}) };

  React.useEffect(() => {
    if (!isOpen) return;
    setShowErrors(false);
    setServerErrors({});
  }, [isOpen]);

  const set = (patch: Partial<ClientFormData>) => {
    // Un champ corrigé n'est plus en erreur : le serveur redira le contraire s'il le faut.
    setServerErrors((current) => Object.fromEntries(Object.entries(current).filter(([field]) => !(field in patch))));
    onChange({ ...data, ...patch });
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // La fenêtre s'ouvre aussi depuis un éditeur : la validation du client ne doit pas remonter au document.
    e.stopPropagation();
    if (Object.keys(validateClientForm(data)).length > 0) {
      setShowErrors(true);
      focusFirstInvalid(e.currentTarget);
      return;
    }
    void onSubmit(e).then((rejected) => {
      if (!rejected || Object.keys(rejected).length === 0) return;
      setServerErrors(rejected);
      focusFirstInvalid(formRef.current);
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => (open || !isSubmitting) && onOpenChange(open)}>
      <DialogContent className="bg-card border-border" side="right">
        <DialogHeader>
          <DialogTitle className="text-foreground">{isEdit ? "Modifier le client" : "Nouveau client"}</DialogTitle>
          <VisuallyHidden>
            <DialogDescription>{isEdit ? "Modification de la fiche client" : "Création d'une fiche client"}</DialogDescription>
          </VisuallyHidden>
        </DialogHeader>
        <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-4 mt-4">
          <FieldRow id={`${mode}-name`} label="Nom ou raison sociale" required error={errors.name}>
            {(aria) => (
              <Input
                {...aria}
                value={data.name}
                onChange={(e) => set({ name: e.target.value })}
                maxLength={255}
                autoComplete="off"
                disabled={isSubmitting}
              />
            )}
          </FieldRow>

          <FieldRow id={`${mode}-email`} label="E-mail" optional error={errors.email}>
            {(aria) => (
              <Input
                {...aria}
                type="email"
                value={data.email}
                onChange={(e) => set({ email: e.target.value })}
                maxLength={255}
                autoComplete="off"
                disabled={isSubmitting}
              />
            )}
          </FieldRow>

          <div className="grid grid-cols-2 gap-4 items-start">
            <FieldRow id={`${mode}-phone`} label="Téléphone" required error={errors.phone}>
              {(aria) => (
                <Input
                  {...aria}
                  type="tel"
                  value={data.phone}
                  onChange={(e) => set({ phone: e.target.value })}
                  maxLength={25}
                  autoComplete="off"
                  disabled={isSubmitting}
                />
              )}
            </FieldRow>
            <FieldRow id={`${mode}-status`} label="Statut" required>
              {(aria) => (
                <Select
                  value={data.status}
                  onValueChange={(val) => set({ status: val as "active" | "inactive" })}
                  disabled={isSubmitting}
                >
                  <SelectTrigger {...aria} className="w-full">
                    <SelectValue placeholder="Statut" />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    <SelectItem value="active">Actif</SelectItem>
                    <SelectItem value="inactive">Inactif</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </FieldRow>
          </div>
          {data.status === "inactive" && (
            <p className="text-xs text-muted-foreground">
              Aucune facture ne peut être émise pour un client inactif.
            </p>
          )}

          <FieldRow id={`${mode}-address`} label="Adresse" optional>
            {(aria) => (
              <Input
                {...aria}
                value={data.address}
                onChange={(e) => set({ address: e.target.value })}
                placeholder="Quartier, ville"
                maxLength={1000}
                autoComplete="off"
                disabled={isSubmitting}
              />
            )}
          </FieldRow>

          <div className="grid grid-cols-2 gap-4 items-start">
            <FieldRow id={`${mode}-nif`} label="NIF" optional>
              {(aria) => (
                <Input
                  {...aria}
                  value={data.nif}
                  onChange={(e) => set({ nif: e.target.value })}
                  maxLength={255}
                  autoComplete="off"
                  className="font-mono text-sm"
                  disabled={isSubmitting}
                />
              )}
            </FieldRow>
            <FieldRow id={`${mode}-rccm`} label="RCCM" optional>
              {(aria) => (
                <Input
                  {...aria}
                  value={data.rccm}
                  onChange={(e) => set({ rccm: e.target.value })}
                  maxLength={255}
                  autoComplete="off"
                  className="font-mono text-sm"
                  disabled={isSubmitting}
                />
              )}
            </FieldRow>
          </div>

          <Button type="submit" className="w-full mt-4 cursor-pointer" disabled={isSubmitting}>
            {isSubmitting ? "Enregistrement…" : isEdit ? "Enregistrer les modifications" : "Enregistrer le client"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
