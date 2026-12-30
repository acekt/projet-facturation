"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ReceiptText } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { DetailsRows } from "@workspace/ui/components/details";
import { IconBubble } from "@workspace/ui/components/icon-tile";
import { Meter } from "@workspace/ui/components/meter";
import { CardEmpty, SectionCard } from "@workspace/ui/components/section-card";
import { Textarea } from "@workspace/ui/components/textarea";
import { updateTenantNotesAction } from "@/app/admin/tenants/actions";
import { recoveryTone } from "@/components/admin/recovery-meter";
import { PanelError } from "@/components/admin/side-panel";
import { useToast } from "@/components/admin/toast-context";
import { formatFcfa, formatNumber, formatPercent, plural } from "@/lib/format";
import { recoveryRate } from "@/lib/kpi/rules";
import type { Tenant360Data } from "@/lib/kpi/tenant360";
import { CONNECTION_ERROR } from "./contract-tab";

/** Ce que l'entreprise facture à ses propres clients, sans ouvrir aucun de ses documents. */
export function BillingCard({ finance, supportOpen }: { finance: Tenant360Data["finance"]; supportOpen: boolean }) {
  const rate = recoveryRate({ net: finance.totalRevenueXaf, outstanding: finance.pendingXaf });
  return (
    <SectionCard title="Ce qu'elle facture" hint="Documents déjà synchronisés, sans les brouillons ni les factures annulées, avoirs déduits.">
      {finance.invoicesCount === 0 && finance.quotesCount === 0 ? (
        <CardEmpty icon={<IconBubble icon={ReceiptText} />}>Aucune facture et aucun devis émis pour le moment.</CardEmpty>
      ) : (
        <>
          {rate !== null && (
            <div className="pt-1 pb-2.5">
              <p className="flex items-baseline justify-between gap-3 pb-2 text-sm">
                <span className="text-muted-foreground">Déjà réglé</span>
                <span className="font-bold tabular-nums">{formatPercent(rate)}</span>
              </p>
              <Meter share={rate} tone={recoveryTone(rate)} className="h-2" />
            </div>
          )}
          <DetailsRows
            rows={[
              [`Facturé (${plural(finance.invoicesCount, "facture")})`, <span key="a" className="font-semibold tabular-nums">{formatFcfa(finance.totalRevenueXaf)}</span>],
              ["Encaissé", <span key="b" className="tabular-nums">{formatFcfa(finance.totalPaidXaf)}</span>],
              ["Reste dû", <span key="c" className="tabular-nums">{formatFcfa(finance.pendingXaf)}</span>],
              [
                "Dont en retard",
                <span key="d" className="tabular-nums">
                  {finance.overdueCount > 0 ? <strong className="font-semibold text-corail-ink">{formatFcfa(finance.overdueXaf)} <span className="whitespace-nowrap">{`(${plural(finance.overdueCount, "facture")})`}</span></strong> : "Rien"}
                </span>,
              ],
              ["Devis émis", <span key="e" className="tabular-nums">{formatNumber(finance.quotesCount)}</span>],
            ]}
          />
          <p className="pt-2 text-sm text-pretty text-muted-foreground">
            {supportOpen ? <>Pour lire un document, choisissez «&nbsp;Consulter les documents&nbsp;».</> : "Pour lire un document, ouvrez un accès support."}
          </p>
        </>
      )}
    </SectionCard>
  );
}

export function NotesCard({ tenantId, saved }: { tenantId: string; saved: string }) {
  const router = useRouter();
  const toast = useToast();
  const [notes, setNotes] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setNotes(saved), [saved]);
  const changed = notes.trim() !== saved.trim();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!changed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await updateTenantNotesAction({ tenantId, notes });
      if (!res.success) {
        setError(res.error || "L'enregistrement des notes a échoué.");
        return;
      }
      toast.success("Notes enregistrées");
      router.refresh();
    } catch {
      setError(CONNECTION_ERROR);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard title="Notes internes" hint="Visibles seulement dans le Hub, jamais par l'entreprise.">
      <form onSubmit={submit} className="space-y-3 pt-1">
        <Textarea
          aria-label="Notes internes"
          rows={6}
          maxLength={2000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Contact, contexte commercial, particularités"
          className="min-h-36"
        />
        <PanelError>{error}</PanelError>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <span role="status" className="text-sm text-muted-foreground">{changed ? "Modifications non enregistrées" : ""}</span>
          <Button type="submit" variant={changed ? "default" : "outline"} disabled={busy || !changed}>
            {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
            {busy ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}
