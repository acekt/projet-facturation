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
import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar";
import { Badge } from "@workspace/ui/components/badge";
import { getInitials } from "@/lib/utils";
import type { Client } from "@/lib/store";
import { ClientFormDialog, type ClientFormData } from "@/components/pages/clients/ClientFormDialog";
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
  subject: string;
  onSubjectChange: (s: string) => void;
  disabled?: boolean;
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
  subject,
  onSubjectChange,
  disabled = false,
}: DocumentCommercialHeaderProps) {
  const [clientSearchOpen, setClientSearchOpen] = React.useState(false);
  const [clientSearch, setClientSearch] = React.useState("");
  const [isClientFormOpen, setIsClientFormOpen] = React.useState(false);
  const [isCreatingClient, setIsCreatingClient] = React.useState(false);
  const [clientFormData, setClientFormData] = React.useState<ClientFormData>({
    name: "", email: "", phone: "", address: "", nif: "", rccm: "", status: "active"
  });
  const addClient = useStore((state) => state.addClient);

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreatingClient) return;

    if (!clientFormData.name.trim() || !clientFormData.phone.trim()) {
      toast.error("Le nom et le téléphone sont obligatoires.");
      return;
    }

    setIsCreatingClient(true);
    try {
      const clientToCreate = {
        name: clientFormData.name.trim(),
        email: clientFormData.email && clientFormData.email.trim() !== "" ? clientFormData.email.trim() : null,
        phone: clientFormData.phone.trim(),
        address: clientFormData.address?.trim() || null,
        nif: clientFormData.nif?.trim() || null,
        rccm: clientFormData.rccm?.trim() || null,
        status: (clientFormData.status as "active" | "inactive") || "active",
      };

      const res = await createClient(clientToCreate);
      if (res.success && res.data) {
        addClient(res.data);
        onSelectClient(res.data);
        setIsClientFormOpen(false);
        setClientFormData({ name: "", email: "", phone: "", address: "", nif: "", rccm: "", status: "active" });
        toast.success("Client créé et sélectionné");
      } else {
        toast.error(res.error || "Erreur lors de la création du client");
      }
    } catch (err) {
      toast.error("Erreur inattendue");
    } finally {
      setIsCreatingClient(false);
    }
  };

  const filteredClients = React.useMemo(() => {
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(clientSearch.toLowerCase()) ||
        (c.email || "").toLowerCase().includes(clientSearch.toLowerCase()) ||
        (c.phone || "").toLowerCase().includes(clientSearch.toLowerCase())
    );
  }, [clients, clientSearch]);

  return (
    <Card className="bg-card border-border shadow-sm overflow-hidden">
      <CardContent className="p-4 sm:p-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* COLONNE GAUCHE (5 cols) : SÉLECTION CLIENT */}
          <div className="lg:col-span-5 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-border pb-4 lg:pb-0 lg:pr-5">
            <div className="flex items-center justify-between mb-2">
              <Label className="text-foreground font-semibold text-xs uppercase tracking-wider flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-primary" />
                Client destinataire <span className="text-destructive">*</span>
              </Label>
              <button
                type="button"
                onClick={() => setIsClientFormOpen(true)}
                className="text-[10px] font-semibold text-primary hover:underline ml-2"
                disabled={disabled}
              >
                + Nouveau
              </button>
              {client && !disabled && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onSelectClient(null)}
                  className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  Changer
                </Button>
              )}
            </div>

            {client ? (
              <div className="flex items-center gap-3 p-3 rounded-xl bg-secondary/50 border border-border/70 flex-1">
                <Avatar className="w-10 h-10 ring-2 ring-primary/20">
                  <AvatarFallback className="bg-primary text-primary-foreground text-xs font-bold">
                    {getInitials(client.name)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-foreground font-semibold text-sm truncate">{client.name}</p>
                    {(client.status === "inactive" || client.status === "Inactif" || (client as any).isActive === false) && (
                      <Badge variant="outline" className="text-[10px] py-0 px-1.5 bg-amber-500/15 text-amber-600 border-amber-500/30 shrink-0">
                        Inactif
                      </Badge>
                    )}
                  </div>
                  <p className="text-muted-foreground text-xs truncate">
                    {client.email || client.phone || "Aucun contact renseigné"}
                  </p>
                </div>
              </div>
            ) : (
              <Dialog open={clientSearchOpen} onOpenChange={setClientSearchOpen}>
                <DialogTrigger asChild>
                  <button
                    disabled={disabled}
                    className="flex-1 w-full min-h-[68px] p-3 rounded-xl border border-dashed border-border hover:border-primary/60 hover:bg-muted/30 transition-all text-left group flex items-center gap-3 cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center group-hover:bg-primary/10 transition-colors">
                      <User className="w-4 h-4 text-muted-foreground group-hover:text-primary" />
                    </div>
                    <div>
                      <p className="text-foreground font-medium text-xs group-hover:text-primary transition-colors">
                        Sélectionner un client <span className="text-destructive">*</span>
                      </p>
                      <p className="text-muted-foreground text-[11px]">
                        Cliquez pour rechercher dans votre base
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
                        placeholder="Rechercher par nom, email, téléphone..."
                        value={clientSearch}
                        onChange={(e) => setClientSearch(e.target.value)}
                        className="pl-9 bg-secondary border-border"
                        autoFocus
                      />
                    </div>
                    <div className="max-h-[260px] overflow-y-auto space-y-1 pr-1">
                      {filteredClients.length > 0 ? (
                        filteredClients.map((c) => {
                          const isInactive =
                            c.status === "inactive" ||
                            c.status === "Inactif" ||
                            (c as any).isActive === false;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              disabled={isInactive}
                              onClick={() => {
                                if (isInactive) {
                                  toast.error("Ce client est inactif et ne peut pas être facturé.");
                                  return;
                                }
                                onSelectClient(c);
                                setClientSearchOpen(false);
                              }}
                              className={`w-full p-2.5 rounded-lg flex items-center gap-3 text-left transition-colors ${
                                isInactive
                                  ? "opacity-60 bg-muted/40 cursor-not-allowed"
                                  : "hover:bg-secondary/80 cursor-pointer"
                              }`}
                              title={
                                isInactive
                                  ? "Client inactif — Réactivez-le dans le référentiel Clients avant d'émettre un document"
                                  : undefined
                              }
                            >
                              <Avatar className="w-8 h-8">
                                <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                                  {getInitials(c.name)}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-foreground font-medium text-xs truncate">{c.name}</p>
                                  {isInactive && (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] py-0 px-1.5 bg-amber-500/15 text-amber-600 border-amber-500/30 shrink-0"
                                    >
                                      Inactif
                                    </Badge>
                                  )}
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
                          Aucun client trouvé pour « {clientSearch} »
                        </div>
                      )}
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            )}
          </div>

          {/* COLONNE DROITE (7 cols) : DATES & OBJET */}
          <div className="lg:col-span-7 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-muted-foreground text-xs flex items-center gap-1 font-medium">
                  <Calendar className="w-3 h-3" />
                  Date d&apos;émission <span className="text-destructive">*</span>
                </Label>
                <DatePicker value={docDate || ""} onChange={onDocDateChange} disabled={disabled} />
              </div>
              <div className="space-y-1">
                <Label className="text-muted-foreground text-xs flex items-center gap-1 font-medium">
                  <Calendar className="w-3 h-3" />
                  {secondaryDateLabel}
                </Label>
                <DatePicker value={secondaryDate || ""} onChange={onSecondaryDateChange} disabled={disabled} />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-muted-foreground text-xs flex items-center gap-1 font-medium">
                <FileText className="w-3 h-3" />
                Objet {type === "devis" ? "du devis" : "de la facture"}
              </Label>
              <Input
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
