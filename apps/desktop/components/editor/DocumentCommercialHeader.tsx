"use client";

import * as React from "react";
import { User, Search, Calendar, FileText } from "lucide-react";
import { Card, CardContent } from "@workspace/ui/components/card";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { DatePicker } from "@workspace/ui/components/date-picker";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@workspace/ui/components/dialog";
import { VisuallyHidden } from "@workspace/ui/components/visually-hidden";
import { StatusBadge } from "@workspace/ui/components/status-badge";
import type { Client } from "@/lib/store";
import { ClientFormDialog, EMPTY_CLIENT_FORM, toClientPayload, type ClientFormData } from "@/components/pages/clients/ClientFormDialog";
import { ClientAvatar, isInactiveClient } from "@/components/pages/clients/ClientViews";
import { cn } from "@/lib/utils";
import { compareText, matchesPhone, matchesSearch } from "@/lib/utils/text";
import { describeActionError, fieldErrorsOf } from "@/lib/utils/action-error";
import { createClient } from "@/app/actions/client.actions";
import { useStore } from "@/lib/store";
import { toast } from "sonner";

interface DocumentCommercialHeaderProps {
  type: "devis" | "facture";
  client: Client | null;
  onSelectClient: (c: Client | null) => void;
  clients: Client[];
  docDate: string;
  onDocDateChange: (d: string) => void;
  secondaryDate: string;
  onSecondaryDateChange: (d: string) => void;
  secondaryDateLabel: string;
  /** Ce qui s'applique si la seconde date est laissée vide. */
  secondaryDateHint?: string;
  subject: string;
  onSubjectChange: (s: string) => void;
  disabled?: boolean;
  /** Messages affichés sous le champ concerné après un enregistrement refusé. */
  clientError?: string | null;
  dateError?: string | null;
  secondaryDateError?: string | null;
}

export function DocumentCommercialHeader({
  type,
  client,
  onSelectClient,
  clients,
  docDate,
  onDocDateChange,
  secondaryDate,
  onSecondaryDateChange,
  secondaryDateLabel,
  secondaryDateHint,
  subject,
  onSubjectChange,
  disabled = false,
  clientError,
  dateError,
  secondaryDateError,
}: DocumentCommercialHeaderProps) {
  const [clientSearchOpen, setClientSearchOpen] = React.useState(false);
  const [clientSearch, setClientSearch] = React.useState("");
  const [isClientFormOpen, setIsClientFormOpen] = React.useState(false);
  const [isCreatingClient, setIsCreatingClient] = React.useState(false);
  const [clientFormData, setClientFormData] = React.useState<ClientFormData>(EMPTY_CLIENT_FORM);
  const addClient = useStore((state) => state.addClient);

  const handleCreateClient = async () => {
    if (isCreatingClient) return;
    const failure = "Le client n'a pas pu être ajouté.";
    setIsCreatingClient(true);
    try {
      const res = await createClient(toClientPayload(clientFormData));
      if (res.success && res.data) {
        addClient(res.data);
        setIsClientFormOpen(false);
        setClientFormData(EMPTY_CLIENT_FORM);
        if (isInactiveClient(res.data)) {
          toast.warning("Client ajouté, mais inactif : il ne peut pas être facturé.");
        } else {
          onSelectClient(res.data);
          toast.success("Client ajouté et sélectionné.");
        }
      } else {
        toast.error(describeActionError(res, failure));
        return fieldErrorsOf(res);
      }
    } catch {
      toast.error(failure);
    } finally {
      setIsCreatingClient(false);
    }
  };

  const filteredClients = React.useMemo(
    () =>
      clients
        .filter(
          (c) =>
            !c.deletedAt &&
            (matchesSearch(clientSearch, c.name, c.email, c.phone, c.nif) || matchesPhone(clientSearch, c.phone))
        )
        .sort((a, b) => compareText(a.name, b.name)),
    [clients, clientSearch]
  );

  return (
    <Card className="bg-card border-border shadow-sm overflow-hidden">
      <CardContent>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* COLONNE GAUCHE (5 cols) : SÉLECTION CLIENT */}
          <div className="lg:col-span-5 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-border pb-4 lg:pb-0 lg:pr-5">
            <div className="flex items-center justify-between gap-2 mb-1 h-6">
              <Label className="text-muted-foreground text-xs flex items-center gap-1 font-medium">
                <User className="w-3 h-3" />
                Client <span className="text-destructive">*</span>
              </Label>
              {!client && (
                <button
                  type="button"
                  onClick={() => setIsClientFormOpen(true)}
                  className="text-xs font-semibold text-primary hover:underline whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={disabled}
                >
                  + Nouveau client
                </button>
              )}
              {client && !disabled && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onSelectClient(null)}
                  className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label={`Changer de client (actuel : ${client.name})`}
                  aria-invalid={clientError ? true : undefined}
                  aria-describedby={clientError ? "document-client-error" : undefined}
                >
                  Changer
                </Button>
              )}
            </div>

            {client ? (
              <div
                id="document-client"
                className={cn(
                  "flex items-center gap-3 p-3 rounded-xl bg-secondary/50 border flex-1",
                  clientError ? "border-destructive" : "border-border/70"
                )}
              >
                <ClientAvatar client={client} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-foreground font-semibold text-sm truncate">{client.name}</p>
                    {isInactiveClient(client) && <StatusBadge variant="inactive" label="Inactif" className="shrink-0" />}
                  </div>
                  <p className="text-muted-foreground text-xs truncate">
                    {client.email || client.phone || "Aucune coordonnée"}
                  </p>
                </div>
              </div>
            ) : (
              <Dialog
                open={clientSearchOpen}
                onOpenChange={(open) => {
                  setClientSearchOpen(open);
                  if (!open) setClientSearch("");
                }}
              >
                <DialogTrigger asChild>
                  <button
                    type="button"
                    id="document-client"
                    disabled={disabled}
                    aria-invalid={clientError ? true : undefined}
                    aria-describedby={clientError ? "document-client-error" : undefined}
                    className={cn(
                      "flex-1 w-full min-h-[68px] p-3 rounded-xl border border-dashed hover:border-primary/60 hover:bg-muted/30 transition-all text-left group flex items-center gap-3 cursor-pointer outline-none focus-visible:ring-[3px]",
                      clientError
                        ? "border-destructive focus-visible:ring-destructive/20"
                        : "border-border focus-visible:border-ring focus-visible:ring-ring/50"
                    )}
                  >
                    <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center group-hover:bg-primary/10 transition-colors">
                      <User className="w-4 h-4 text-muted-foreground group-hover:text-primary" />
                    </div>
                    <div>
                      <p className="text-foreground font-medium text-xs group-hover:text-primary transition-colors">
                        Sélectionner un client
                      </p>
                      <p className="text-muted-foreground text-[11px]">
                        Rechercher dans vos clients
                      </p>
                    </div>
                  </button>
                </DialogTrigger>
                <DialogContent className="bg-card border-border sm:max-w-[425px]">
                  <DialogHeader>
                    <DialogTitle className="text-foreground text-base">Sélectionner un client</DialogTitle>
                    <VisuallyHidden>
                      <DialogDescription>Rechercher un client dans votre portefeuille</DialogDescription>
                    </VisuallyHidden>
                  </DialogHeader>
                  <div className="space-y-4 pt-2">
                    <div className="relative">
                      <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        placeholder="Rechercher par nom, e-mail, téléphone..."
                        aria-label="Rechercher un client"
                        value={clientSearch}
                        onChange={(e) => setClientSearch(e.target.value)}
                        className="pl-9 bg-secondary border-border"
                        autoFocus
                      />
                    </div>
                    <div className="max-h-[260px] overflow-y-auto space-y-1 pr-1">
                      {filteredClients.length > 0 ? (
                        filteredClients.map((c) => {
                          const isInactive = isInactiveClient(c);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              disabled={isInactive}
                              onClick={() => {
                                onSelectClient(c);
                                setClientSearchOpen(false);
                                setClientSearch("");
                              }}
                              className={`w-full p-2.5 rounded-lg flex items-center gap-3 text-left transition-colors ${
                                isInactive
                                  ? "opacity-60 bg-muted/40 cursor-not-allowed"
                                  : "hover:bg-secondary/80 cursor-pointer"
                              }`}
                              title={
                                isInactive
                                  ? "Client inactif : réactivez-le dans la page Clients pour le facturer"
                                  : undefined
                              }
                            >
                              <ClientAvatar client={c} />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-foreground font-medium text-xs truncate">{c.name}</p>
                                  {isInactive && <StatusBadge variant="inactive" label="Inactif" className="shrink-0" />}
                                </div>
                                <p className="text-muted-foreground text-[11px] truncate">
                                  {c.email || c.phone || "—"}
                                </p>
                              </div>
                            </button>
                          );
                        })
                      ) : (
                        <div className="py-6 text-center text-xs text-muted-foreground">
                          {clientSearch.trim() ? `Aucun client trouvé pour « ${clientSearch.trim()} ».` : "Aucun client enregistré."}
                        </div>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full cursor-pointer"
                      onClick={() => {
                        // La recherche sans résultat devient le nom proposé.
                        const typed = clientSearch.trim();
                        setClientFormData({ ...EMPTY_CLIENT_FORM, name: filteredClients.length === 0 ? typed : "" });
                        setClientSearchOpen(false);
                        setClientSearch("");
                        setIsClientFormOpen(true);
                      }}
                    >
                      + Nouveau client
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            )}
            {clientError && (
              <p id="document-client-error" role="alert" className="mt-1.5 text-xs text-destructive">
                {clientError}
              </p>
            )}
          </div>

          {/* COLONNE DROITE (7 cols) : DATES & OBJET */}
          <div className="lg:col-span-7 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="document-date" className="text-muted-foreground text-xs flex items-center gap-1 font-medium">
                  <Calendar className="w-3 h-3" />
                  Date d&apos;émission <span className="text-destructive">*</span>
                </Label>
                <DatePicker
                  id="document-date"
                  value={docDate || ""}
                  onChange={onDocDateChange}
                  disabled={disabled}
                  aria-invalid={dateError ? true : undefined}
                  aria-describedby={dateError ? "document-date-error" : undefined}
                />
                {dateError && (
                  <p id="document-date-error" role="alert" className="text-xs text-destructive">
                    {dateError}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="document-secondary-date" className="text-muted-foreground text-xs flex items-center gap-1 font-medium">
                  <Calendar className="w-3 h-3" />
                  {secondaryDateLabel}
                </Label>
                <DatePicker
                  id="document-secondary-date"
                  clearable
                  value={secondaryDate || ""}
                  onChange={onSecondaryDateChange}
                  disabled={disabled}
                  aria-invalid={secondaryDateError ? true : undefined}
                  aria-describedby={secondaryDateError ? "document-secondary-date-error" : undefined}
                />
                {secondaryDateError && (
                  <p id="document-secondary-date-error" role="alert" className="text-xs text-destructive">
                    {secondaryDateError}
                  </p>
                )}
                {secondaryDateHint && <p className="text-[11px] text-muted-foreground">{secondaryDateHint}</p>}
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="document-subject" className="text-muted-foreground text-xs flex items-center gap-1 font-medium">
                <FileText className="w-3 h-3" />
                Objet {type === "devis" ? "du devis" : "de la facture"}
              </Label>
              <Input
                id="document-subject"
                maxLength={255}
                value={subject || ""}
                onChange={(e) => onSubjectChange(e.target.value)}
                placeholder={
                  type === "devis"
                    ? "Saisir l'objet du devis..."
                    : "Saisir l'objet de la facture..."
                }
                className="bg-secondary/60 border-border text-foreground text-xs h-9"
                disabled={disabled}
              />
            </div>
          </div>
        </div>
      </CardContent>
      <ClientFormDialog
        mode="add"
        isOpen={isClientFormOpen}
        onOpenChange={setIsClientFormOpen}
        data={clientFormData}
        onChange={setClientFormData}
        onSubmit={handleCreateClient}
        isSubmitting={isCreatingClient}
      />
    </Card>
  );
}
