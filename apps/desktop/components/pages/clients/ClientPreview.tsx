"use client";

import * as React from "react";
import { Hash, Info, Mail, MapPin, Phone, ReceiptText, ShieldCheck, UserRound, type LucideIcon } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Illustration } from "@workspace/ui/components/illustration";
import type { Tone } from "@workspace/ui/components/icon-tile";
import { PreviewPanel } from "@/components/features/common/PreviewPanel";
import type { Client, User } from "@/lib/store";
import { formatCurrency, formatNumberOnly } from "@/lib/utils";
import type { ClientBalance } from "@/lib/utils/client-balance";
import { clientHeadline, clientState, paymentHabit, type ClientFile } from "@/lib/utils/client-file";
import { startDocumentFor } from "@/lib/utils/document-prefill";
import { plural } from "@/lib/utils/french";
import { CLIENT_LOOK } from "./ClientStateBadge";
import { ClientActionsMenu, clientRights, type ClientHandlers } from "./ClientViews";

/** Carte de visite du client, posée sur la scène de l'aperçu. Blanche dans les deux thèmes, comme les documents. */
function BusinessCard({ client }: { client: Client }) {
  const rows: Array<{ icon: LucideIcon; label: string; value?: string | null }> = [
    { icon: Phone, label: "Téléphone", value: client.phone },
    { icon: Mail, label: "E-mail", value: client.email },
    { icon: MapPin, label: "Adresse", value: client.address },
    { icon: Hash, label: "NIF", value: client.nif },
    { icon: ShieldCheck, label: "RCCM", value: client.rccm },
  ];
  const known = rows.filter((row) => row.value);
  return (
    <div key={client.id} className="flex w-full animate-in flex-col items-center duration-200 fade-in-0">
      <Illustration name="boutique" className="relative z-10 -mb-6 h-[clamp(--spacing(16),12vh,--spacing(31))] w-auto drop-shadow-[0_16px_16px_rgba(3,10,40,.5)]" />
      <div className="w-full rounded-3xl bg-white px-5 pt-9 pb-4 text-[#0b1a47] shadow-[0_2px_4px_rgba(3,10,40,.25),0_30px_50px_-14px_rgba(3,10,40,.75)]">
        <p className="line-clamp-2 text-center text-lg leading-tight font-bold tracking-[-0.015em]" title={client.name}>{client.name}</p>
        {known.length === 0 ? (
          <p className="pt-2 pb-1 text-center text-sm text-[#55648f]">Aucune coordonnée enregistrée.</p>
        ) : (
          <dl className="mt-3 divide-y divide-[#e3e9f7] text-sm">
            {known.map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex items-center gap-2.5 py-1.75">
                <dt className="shrink-0">
                  <Icon aria-hidden="true" className="size-4 text-[#1450f5]" />
                  <span className="sr-only">{label}</span>
                </dt>
                <dd className="min-w-0 truncate font-medium tabular-nums" title={value ?? undefined}>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}

/** Chiffre de l'aperçu : ce qu'il reste à payer, sinon ce qui a été facturé. */
function balanceSummary(balance: ClientBalance) {
  const invoices = `${balance.invoiceCount} facture${plural(balance.invoiceCount)} émise${plural(balance.invoiceCount)}`;
  if (balance.remaining > 0) return { title: "À recevoir", subtitle: invoices, amount: formatNumberOnly(balance.remaining), amountLabel: "FCFA" };
  if (balance.invoiceCount > 0) return { title: "Tout est réglé", subtitle: invoices, amount: formatNumberOnly(balance.invoiced), amountLabel: "FCFA facturés" };
  return { title: "Aucune facture", subtitle: "Rien n'a encore été facturé" };
}

interface ClientPreviewProps extends ClientHandlers {
  client: Client;
  balance: ClientBalance;
  file: ClientFile;
  user: User | null;
  todayIso: string;
}

/** Aperçu du client choisi dans la liste. */
export const ClientPreview = React.forwardRef<HTMLElement, ClientPreviewProps>(function ClientPreview(
  { client, balance, file, user, todayIso, ...handlers },
  ref
) {
  const { key } = clientState(client, balance);
  const rights = clientRights(client, user);
  // « Trois factures sur huit réglées après l'échéance » n'est pas une bonne nouvelle, même quand tout est réglé : pas de vert.
  const paysLate = (key === "settled" || key === "due") && (paymentHabit(file)?.missed ?? 0) > 0;
  const note: { text: React.ReactNode; tone: Tone; icon: LucideIcon } =
    balance.credit > 0 && key !== "overdue"
      ? { text: `${formatCurrency(balance.credit)} en sa faveur\u00a0: trop-perçu à rendre ou gardé en crédit.`, tone: "ambre", icon: Info }
      : { text: clientHeadline(client, file, balance, todayIso), ...(paysLate ? { tone: "neutre", icon: Info } : CLIENT_LOOK[key]) };
  return (
    <PreviewPanel
      ref={ref}
      label="Aperçu du client"
      stage={<BusinessCard client={client} />}
      stageClassName="items-center px-6 py-5"
      {...balanceSummary(balance)}
      note={note}
      primary={{ label: "Ouvrir la fiche", icon: UserRound, onClick: () => handlers.onViewDetails(client) }}
      actions={
        <>
          {rights.canInvoice && (
            <Button type="button" variant="outline" size="icon" title="Facturer ce client" onClick={() => startDocumentFor(client, "invoice")}>
              <ReceiptText />
              <span className="sr-only">Facturer ce client</span>
            </Button>
          )}
          <ClientActionsMenu client={client} user={user} look="outline" {...handlers} />
        </>
      }
    />
  );
});
