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
import { Mail, Phone, MapPin, Edit2, CreditCard } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@workspace/ui/components/tabs";
import { Pagination } from "@workspace/ui/components/pagination-custom";
import { getClientPaymentHistory } from "@/app/actions/payment.actions";
import { formatCurrency, formatDate, cn } from "@/lib/utils";
import type { Client, User } from "@/lib/store";
import type { ClientPaymentHistoryRow } from "@/lib/repositories/PaymentRepository";
import { Permissions } from "@/lib/permissions";
import { EMPTY_CLIENT_BALANCE, type ClientBalance } from "@/lib/utils/client-balance";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { toUserMessage } from "@/lib/utils/action-error";
import { ClientAvatar, ClientStatusBadge } from "./ClientViews";

interface ClientDetailsDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  client: Client | null;
  /** Situation du client, calculée comme dans la liste (lib/utils/client-balance.ts). */
  balance?: ClientBalance;
  user: User | null;
  onEdit: (client: Client) => void;
}

export function ClientDetailsDialog({
  isOpen,
  onOpenChange,
  client,
  balance = EMPTY_CLIENT_BALANCE,
  user,
  onEdit,
}: ClientDetailsDialogProps) {
  const [paymentHistory, setPaymentHistory] = React.useState<ClientPaymentHistoryRow[]>([]);
  const [historyError, setHistoryError] = React.useState<string | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = React.useState(false);
  const [currentPage, setCurrentPage] = React.useState(1);
  const itemsPerPage = 10;
  const clientId = client?.id;
  const clientName = client?.name;

  React.useEffect(() => {
    if (!isOpen || !clientId) return;
    // Une réponse tardive ne doit pas afficher les paiements d'un autre client.
    let isCurrent = true;
    const failure = "L'historique des paiements n'a pas pu être chargé.";
    setCurrentPage(1);
    setPaymentHistory([]);
    setHistoryError(null);
    setIsLoadingHistory(true);
    getClientPaymentHistory(clientId, clientName)
      .then((res) => {
        if (!isCurrent) return;
        if (res.success && res.data) setPaymentHistory(res.data);
        else setHistoryError(toUserMessage(res.error, failure));
      })
      .catch(() => {
        if (isCurrent) setHistoryError(failure);
      })
      .finally(() => {
        if (isCurrent) setIsLoadingHistory(false);
      });
    return () => {
      isCurrent = false;
    };
  }, [isOpen, clientId, clientName]);

  if (!client) return null;

  const totalPages = Math.ceil(paymentHistory.length / itemsPerPage) || 1;
  const paginatedPayments = paymentHistory.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border sm:max-w-lg max-h-[88vh] flex flex-col overflow-hidden">
        <DialogHeader>
          <div className="flex items-center gap-3.5 mb-1 pr-6">
            <ClientAvatar client={client} size="lg" />
            <div className="min-w-0">
              <DialogTitle className="text-foreground text-base font-bold truncate" title={client.name}>
                {client.name}
              </DialogTitle>
              <div className="mt-1">
                <ClientStatusBadge client={client} />
              </div>
            </div>
          </div>
          <VisuallyHidden>
            <DialogDescription>Fiche complète et coordonnées du client</DialogDescription>
          </VisuallyHidden>
        </DialogHeader>

        <Tabs defaultValue="info" className="-mx-6 px-6 flex-1 min-h-0 overflow-y-auto">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="info">Informations</TabsTrigger>
            <TabsTrigger value="payments">Paiements</TabsTrigger>
          </TabsList>

          <TabsContent value="info" className="space-y-4 text-sm mt-3">
            {/* Coordonnées & Contact */}
            <div className="p-3.5 rounded-lg bg-secondary/30 border border-border/60 space-y-2.5">
              <div className="text-xs font-semibold text-muted-foreground">
                Coordonnées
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
                      <span className="text-muted-foreground/60 italic">Pas d&apos;e-mail</span>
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
                      <span className="text-muted-foreground/60 italic">Pas de téléphone</span>
                    )}
                  </span>
                </div>
                <div className="flex items-start gap-2 text-foreground sm:col-span-2">
                  <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <span>
                    {client.address || (
                      <span className="text-muted-foreground/60 italic">
                        Pas d&apos;adresse
                      </span>
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* Mentions fiscales CEMAC */}
            <div className="p-3.5 rounded-lg bg-secondary/20 border border-border/50 space-y-2">
              <div className="text-xs font-semibold text-muted-foreground">
                Identifiants fiscaux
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

            {/* Factures émises et non annulées, avoirs déduits */}
            <div className="p-3.5 rounded-lg bg-secondary/30 border border-border/50 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-muted-foreground">
                  Situation du client
                </div>
                <span className="text-[11px] text-muted-foreground">
                  {balance.invoiceCount === 0
                    ? "Aucune facture émise"
                    : `${balance.invoiceCount} ${balance.invoiceCount > 1 ? "factures émises" : "facture émise"}`}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2.5 pt-1 border-t border-border/40">
                <BalanceFigure label="Facturé TTC" value={balance.invoiced} />
                <BalanceFigure label="Encaissé" value={balance.paid} className="text-emerald-600 dark:text-emerald-400" />
                <BalanceFigure
                  label="Reste à payer"
                  value={balance.remaining}
                  className={balance.remaining > 0 ? "text-amber-600 dark:text-amber-400" : undefined}
                />
              </div>
              {balance.credit > 0 && (
                <p className="text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground tabular-nums">{formatCurrency(balance.credit)}</span> en faveur
                  du client : avoir à rembourser ou gardé en crédit.
                </p>
              )}
            </div>
          </TabsContent>

          <TabsContent value="payments" className="mt-3">
            {isLoadingHistory ? (
              <div className="text-center text-sm text-muted-foreground py-8" role="status">Chargement des paiements…</div>
            ) : historyError ? (
              <div className="text-center text-sm text-destructive py-8" role="alert">{historyError}</div>
            ) : paymentHistory.length === 0 ? (
              <div className="text-center text-sm text-muted-foreground py-8">Aucun paiement enregistré</div>
            ) : (
              <div className="space-y-3">
                {paginatedPayments.map((p) => (
                  <div
                    key={p.paymentId}
                    className="flex justify-between items-center p-3 rounded-lg border border-border bg-secondary/20"
                  >
                    <div>
                      <div className="font-semibold text-foreground text-sm">
                        {formatCurrency(p.amount)}
                      </div>
                      <div className="text-xs text-muted-foreground flex items-center gap-1.5 mt-1">
                        <CreditCard className="w-3 h-3" /> {p.paymentMethod || "Mode non précisé"}
                        <span aria-hidden="true">·</span>
                        {formatDate(p.date)}
                        {p.invoiceNumber && (
                          <>
                            <span aria-hidden="true">·</span> Facture {displayDocumentNumber(p.invoiceNumber)}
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
                  totalItems={paymentHistory.length}
                  itemLabel={["paiement", "paiements"]}
                />
              </div>
            )}
          </TabsContent>
        </Tabs>

        <div className="flex items-center justify-end gap-2 pt-4 border-t border-border">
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
              <Edit2 className="w-4 h-4" /> Modifier
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function BalanceFigure({ label, value, className }: { label: string; value: number; className?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={cn("text-sm font-bold text-foreground tabular-nums mt-0.5", className)}>{formatCurrency(value)}</div>
    </div>
  );
}
