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
import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar";
import { Button } from "@workspace/ui/components/button";
import { StatusBadge } from "@workspace/ui/components/status-badge";
import { Mail, Phone, MapPin, Edit2, CreditCard } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@workspace/ui/components/tabs";
import { Pagination } from "@workspace/ui/components/pagination-custom";
import { getClientPaymentHistory } from "@/app/actions/payment.actions";
import { toast } from "sonner";
import { formatCurrency, formatDate, getInitials, cn } from "@/lib/utils";
import type { Client, Invoice, Payment, CreditNote, User } from "@/lib/store";
import { Permissions } from "@/lib/permissions";

interface ClientDetailsDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  client: Client | null;
  invoices: Invoice[];
  payments?: Payment[];
  creditNotes?: CreditNote[];
  user: User | null;
  onEdit: (client: Client) => void;
}

export function ClientDetailsDialog({
  isOpen,
  onOpenChange,
  client,
  invoices,
  payments = [],
  creditNotes = [],
  user,
  onEdit,
}: ClientDetailsDialogProps) {
  const [paymentHistory, setPaymentHistory] = React.useState<any[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = React.useState(false);
  const [currentPage, setCurrentPage] = React.useState(1);
  const itemsPerPage = 10;

  React.useEffect(() => {
    if (isOpen && client) {
      setCurrentPage(1);
      setIsLoadingHistory(true);
      getClientPaymentHistory(client.id, client.name)
        .then((res) => {
          if (res.success && res.data) {
            setPaymentHistory(res.data);
          }
        })
        .catch((err) => {
          console.error(err);
          toast.error("Erreur lors du chargement de l'historique");
        })
        .finally(() => setIsLoadingHistory(false));
    }
  }, [isOpen, client]);

  if (!client) return null;

  const validClientInvoices = (invoices || []).filter((inv) => {
    if (inv.clientId !== client.id || inv.deletedAt) return false;
    const st = (inv.status || "").toUpperCase();
    return st !== "DRAFT" && st !== "BROUILLON" && st !== "CANCELLED" && st !== "ANNULEE";
  });

  const validInvoiceIds = new Set(validClientInvoices.map((inv) => inv.id));

  const clientInvoicedTotal = validClientInvoices.reduce(
    (sum, inv) => sum + Math.round(Number(inv.total) || 0),
    0
  );

  const clientPaidTotal =
    payments.length > 0
      ? payments
          .filter((p) => !p.deletedAt && validInvoiceIds.has(p.invoiceId))
          .reduce((sum, p) => sum + Math.round(Number(p.amount) || 0), 0)
      : validClientInvoices
          .filter((inv) => (inv.status || "").toUpperCase() === "PAID" || (inv.status || "").toUpperCase() === "PAYEE")
          .reduce((sum, inv) => sum + Math.round(Number(inv.total) || 0), 0);

  const clientCreditedTotal = (creditNotes || [])
    .filter(
      (cn) =>
        !cn.deletedAt &&
        (cn.status || "").toLowerCase() !== "cancelled" &&
        validInvoiceIds.has(cn.invoiceId)
    )
    .reduce((sum, cn) => sum + Math.round(Number(cn.total) || 0), 0);

  const clientRemainingDue = validClientInvoices.reduce((sum, inv) => {
    const st = (inv.status || "").toUpperCase();
    if (st === "PAID" || st === "PAYEE") return sum;
    const invPaid = payments
      .filter((p) => !p.deletedAt && p.invoiceId === inv.id)
      .reduce((acc, p) => acc + Math.round(Number(p.amount) || 0), 0);
    const invCredited = (creditNotes || [])
      .filter(
        (cn) =>
          !cn.deletedAt &&
          (cn.status || "").toLowerCase() !== "cancelled" &&
          cn.invoiceId === inv.id
      )
      .reduce((acc, cn) => acc + Math.round(Number(cn.total) || 0), 0);
    return sum + Math.max(0, Math.round(Number(inv.total) || 0) - invPaid - invCredited);
  }, 0);

  const clientInvoicesCount = validClientInvoices.length;

  const totalPages = Math.ceil(paymentHistory.length / itemsPerPage) || 1;
  const paginatedPayments = paymentHistory.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-3.5 mb-1">
            <div className="relative w-12 h-12 flex-shrink-0">
              <Avatar className="w-12 h-12 ring-2 ring-primary/20">
                <AvatarFallback className="bg-primary text-primary-foreground font-bold text-base">
                  {getInitials(client.name)}
                </AvatarFallback>
              </Avatar>
              <span
                className={cn(
                  "absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full ring-2 ring-card shadow-sm",
                  client.status === "inactive" ? "bg-amber-500" : "bg-emerald-500"
                )}
                title={client.status === "inactive" ? "Client inactif / suspendu" : "Client actif"}
              />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-foreground text-xl font-bold truncate">
                {client.name}
              </DialogTitle>
              <div className="flex items-center gap-2 mt-1">
                <StatusBadge
                  variant={client.status === "inactive" ? "inactive" : "active"}
                  label={client.status === "inactive" ? "Compte Inactif" : "Compte Actif"}
                />
                {client.nif && (
                  <span className="text-[11px] font-mono text-muted-foreground bg-secondary/50 px-2 py-0.5 rounded border border-border/50">
                    NIF: {client.nif}
                  </span>
                )}
              </div>
            </div>
          </div>
          <VisuallyHidden>
            <DialogDescription>Fiche complète et coordonnées du client</DialogDescription>
          </VisuallyHidden>
        </DialogHeader>

        <Tabs defaultValue="info" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="info">Informations &amp; Résumé</TabsTrigger>
            <TabsTrigger value="payments">Historique des Paiements</TabsTrigger>
          </TabsList>

          <TabsContent value="info" className="space-y-4 py-2 text-sm mt-4">
            {/* Coordonnées & Contact */}
            <div className="p-3.5 rounded-lg bg-secondary/30 border border-border/60 space-y-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Coordonnées &amp; Contact
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="flex items-center gap-2 text-foreground">
                  <Mail className="w-4 h-4 text-primary shrink-0" />
                  <span className="truncate">
                    {client.email ? (
                      <a href={`mailto:${client.email}`} className="text-primary hover:underline">
                        {client.email}
                      </a>
                    ) : (
                      <span className="text-muted-foreground/60 italic">Pas d&apos;adresse email</span>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-foreground">
                  <Phone className="w-4 h-4 text-primary shrink-0" />
                  <span>
                    {client.phone ? (
                      <a href={`tel:${client.phone}`} className="hover:underline">
                        {client.phone}
                      </a>
                    ) : (
                      <span className="text-muted-foreground/60 italic">Non renseigné</span>
                    )}
                  </span>
                </div>
                <div className="flex items-start gap-2 text-foreground sm:col-span-2">
                  <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <span>
                    {client.address || (
                      <span className="text-muted-foreground/60 italic">
                        Aucune adresse géographique enregistrée
                      </span>
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* Mentions fiscales CEMAC */}
            <div className="p-3.5 rounded-lg bg-secondary/20 border border-border/50 space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Identifiants Fiscaux &amp; Réglementaires (OHADA / Gabon)
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-muted-foreground">NIF :</span>
                  <p className="font-mono font-medium text-foreground mt-0.5">
                    {client.nif || <span className="text-muted-foreground/50 font-normal italic">—</span>}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">RCCM :</span>
                  <p className="font-mono font-medium text-foreground mt-0.5">
                    {client.rccm || <span className="text-muted-foreground/50 font-normal italic">—</span>}
                  </p>
                </div>
              </div>
            </div>

            {/* Synthèse Facturation 360° (Hors Brouillons & Annulées, Avoirs déduits) */}
            <div className="p-3.5 rounded-lg bg-secondary/30 border border-border/50 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Synthèse Financière Client (360° OHADA)
                </div>
                <span className="text-[11px] text-muted-foreground">
                  <span className="font-semibold text-foreground">{clientInvoicesCount}</span> facture(s) validée(s)
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2.5 pt-1 border-t border-border/40">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
                    Total Facturé
                  </div>
                  <div className="text-sm font-bold text-foreground tabular-nums mt-0.5">
                    {formatCurrency(Math.max(0, clientInvoicedTotal - clientCreditedTotal))}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-medium">
                    Total Réglé
                  </div>
                  <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                    {formatCurrency(clientPaidTotal)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-amber-600 dark:text-amber-400 font-medium">
                    Solde Restant Dû
                  </div>
                  <div
                    className={cn(
                      "text-sm font-bold tabular-nums mt-0.5",
                      clientRemainingDue > 0
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-muted-foreground"
                    )}
                  >
                    {formatCurrency(clientRemainingDue)}
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="payments" className="py-2 mt-4 max-h-[340px] overflow-y-auto">
            {isLoadingHistory ? (
              <div className="text-center text-sm text-muted-foreground py-8">Chargement...</div>
            ) : paymentHistory.length === 0 ? (
              <div className="text-center text-sm text-muted-foreground py-8">Aucun paiement enregistré</div>
            ) : (
              <div className="space-y-3">
                {paginatedPayments.map((p, i) => (
                  <div
                    key={p.id || i}
                    className="flex justify-between items-center p-3 rounded-lg border border-border bg-secondary/20"
                  >
                    <div>
                      <div className="font-semibold text-foreground text-sm">
                        {formatCurrency(p.amount)}
                      </div>
                      <div className="text-xs text-muted-foreground flex items-center gap-1.5 mt-1">
                        <CreditCard className="w-3 h-3" /> {p.paymentMethod || "Non spécifié"}
                        <span className="mx-1">•</span>
                        {formatDate(p.date)}
                        {p.invoiceNumber && (
                          <>
                            <span className="mx-1">•</span> Facture {p.invoiceNumber}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                <Pagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={setCurrentPage}
                />
              </div>
            )}
          </TabsContent>
        </Tabs>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/40">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Fermer
          </Button>
          {Permissions.manageClients(user?.role) && (
            <Button
              variant="default"
              className="gap-1.5"
              onClick={() => {
                onOpenChange(false);
                onEdit(client);
              }}
            >
              <Edit2 className="w-4 h-4" /> Modifier ce client
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
