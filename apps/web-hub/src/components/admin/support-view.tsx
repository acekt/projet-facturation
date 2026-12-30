"use client";

import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Ban, CalendarDays, CalendarX2, Check, CircleAlert, CircleDashed, CircleDot, ClockAlert, Eye, FilePenLine, FileText, Hourglass, Pencil,
  ReceiptText, Search, Send, Users, X, type LucideIcon,
} from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { DataTable, AmountCell, DataTableBody, DataTableCell, DataTableHead, DataTableHeaderCell, DataTableRow, DateCell } from "@workspace/ui/components/data-table";
import { DetailsNote, DetailsRows } from "@workspace/ui/components/details";
import { IconBubble, InitialsAvatar, TONE_SOFT, type Tone } from "@workspace/ui/components/icon-tile";
import { Input } from "@workspace/ui/components/input";
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row";
import { PageHeader } from "@workspace/ui/components/page-header";
import { Pagination } from "@workspace/ui/components/pagination-custom";
import { CardEmpty } from "@workspace/ui/components/section-card";
import { StatusPill } from "@workspace/ui/components/status-badge";
import { ofName } from "@workspace/ui/lib/french";
import { cn } from "@workspace/ui/lib/utils";
import { HubPage } from "@/components/admin/hub-page";
import { ListPanel } from "@/components/admin/list-controls";
import type { BreakGlassKind } from "@/lib/breakGlass";
import type { DocumentState, DocumentStateKey, SupportDetail, SupportRow } from "@/lib/support-documents";

const KINDS: ReadonlyArray<{ value: BreakGlassKind; label: string; icon: LucideIcon; tone: Tone; noun: readonly [string, string]; empty: string }> = [
  { value: "invoices", label: "Factures", icon: ReceiptText, tone: "royal", noun: ["facture", "factures"], empty: "Aucune facture synchronisée." },
  { value: "quotes", label: "Devis", icon: FilePenLine, tone: "violet", noun: ["devis", "devis"], empty: "Aucun devis synchronisé." },
  { value: "clients", label: "Clients", icon: Users, tone: "turquoise", noun: ["client", "clients"], empty: "Aucun client synchronisé." },
];

/** Mêmes couleurs et mêmes icônes que sur le poste. */
const STATE_LOOK: Record<DocumentStateKey, { tone: Tone; icon: LucideIcon }> = {
  draft: { tone: "neutre", icon: Pencil },
  cancelled: { tone: "neutre", icon: Ban },
  paid: { tone: "turquoise", icon: Check },
  partial: { tone: "ambre", icon: CircleDot },
  overdue: { tone: "corail", icon: ClockAlert },
  unpaid: { tone: "royal", icon: CalendarDays },
  waiting: { tone: "violet", icon: Hourglass },
  sent: { tone: "violet", icon: Send },
  converted: { tone: "turquoise", icon: Check },
  refused: { tone: "corail", icon: X },
  expired: { tone: "ambre", icon: CalendarX2 },
  active: { tone: "turquoise", icon: Check },
  inactive: { tone: "neutre", icon: Ban },
  other: { tone: "neutre", icon: CircleDashed },
};

function StatePill({ state }: { state: DocumentState }) {
  const { tone, icon } = STATE_LOOK[state.key];
  return <StatusPill tone={tone} icon={icon}>{state.label}</StatusPill>;
}

export interface SupportViewProps {
  tenantId: string;
  tenantName: string;
  reason: string;
  kind: BreakGlassKind;
  query: string;
  page: number;
  totalPages: number;
  total: number;
  rows: SupportRow[];
  /** Lecture refusée ou impossible : la liste est remplacée par la raison. */
  listError: string | null;
  openedId: string;
  opened: { detail: SupportDetail; error?: undefined } | { detail?: undefined; error: string } | null;
}

/**
 * Documents d'une entreprise pendant un accès support, en lecture seule. Chaque affichage est inscrit au journal : la
 * recherche part donc sur demande, jamais à chaque lettre, et les liens ne préparent rien d'avance.
 */
export function SupportView({ tenantId, tenantName, reason, kind, query, page, totalPages, total, rows, listError, openedId, opened }: SupportViewProps) {
  const router = useRouter();
  const base = `/admin/tenants/${tenantId}/support`;
  const current = KINDS.find((k) => k.value === kind) ?? KINDS[0];
  const href = (over: { kind?: BreakGlassKind; query?: string; page?: number; doc?: string }) => {
    const changed = over.kind !== undefined && over.kind !== kind;
    const params = new URLSearchParams({ kind: over.kind ?? kind });
    const q = over.query ?? (changed ? "" : query);
    if (q) params.set("q", q);
    const p = over.page ?? (changed ? 1 : page);
    if (p > 1) params.set("page", String(p));
    if (over.doc) params.set("doc", over.doc);
    return `${base}?${params.toString()}`;
  };

  return (
    <HubPage>
      <div className="space-y-2">
        <Link
          href={`/admin/tenants/${tenantId}`}
          className="-ml-1.5 inline-flex min-h-8 items-center gap-1.5 rounded-md px-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-3 focus-visible:outline-ring"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Fiche de l&apos;entreprise
        </Link>
        <PageHeader
          illustration="facture"
          title={`Documents ${ofName(tenantName)}`}
          badge={<StatusPill tone="ambre" icon={Eye}>Lecture seule</StatusPill>}
          description={`Motif : « ${reason} ». Chaque liste et chaque document consultés sont inscrits au journal d'audit.`}
        />
      </div>

      <nav aria-label="Type de document" className="flex flex-wrap gap-1.5">
        {KINDS.map(({ value, label, icon: Icon, tone }) => (
          <Link
            key={value}
            href={href({ kind: value })}
            prefetch={false}
            aria-current={value === kind ? "page" : undefined}
            className={cn(
              "inline-flex h-(--commande) items-center gap-2 rounded-xl px-4 text-base font-semibold transition-colors focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-ring",
              value === kind ? TONE_SOFT[tone] : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
            )}
          >
            <Icon aria-hidden="true" className="size-4.5" />
            {label}
          </Link>
        ))}
      </nav>

      <div className="@container/support">
        <div className="flex flex-wrap items-start gap-5">
          {opened && <DocumentPanel opened={opened} icon={current.icon} tone={current.tone} closeHref={href({})} />}
          <ListPanel
            label={current.label}
            className="flex-[999_1_540px]"
            toolbar={
              <Form key={`${kind}|${query}`} action={base} prefetch={false} scroll={false} role="search" className="flex w-full flex-wrap items-center gap-2.5">
                <input type="hidden" name="kind" value={kind} />
                <div className="relative min-w-0 flex-[1_1_240px]">
                  <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="search"
                    name="q"
                    defaultValue={query}
                    maxLength={100}
                    aria-label={`Rechercher dans les ${current.label.toLowerCase()}`}
                    placeholder={kind === "clients" ? "Nom, e-mail ou téléphone" : "Numéro, client ou objet"}
                    className="border-transparent bg-surface-sunken pl-10.5 text-ellipsis focus-visible:bg-card"
                  />
                </div>
                <Button type="submit" variant="outline">Rechercher</Button>
                {query && (
                  <Button asChild variant="ghost">
                    <Link href={href({ query: "", page: 1 })} prefetch={false}>Effacer</Link>
                  </Button>
                )}
              </Form>
            }
            pager={
              rows.length > 0 && (
                <Pagination currentPage={page} totalPages={totalPages} onPageChange={(next) => router.push(href({ page: next }))} totalItems={total} itemLabel={current.noun} />
              )
            }
          >
            {listError ? (
              <div className="px-4 pb-4">
                <div role="alert"><DetailsNote icon={CircleAlert} tone="corail">{listError}</DetailsNote></div>
              </div>
            ) : rows.length === 0 ? (
              <div className="px-4 pb-4">
                <CardEmpty icon={<IconBubble icon={current.icon} tone={current.tone} />}>{query ? "Aucun résultat pour cette recherche." : current.empty}</CardEmpty>
              </div>
            ) : (
              <DataTable variant="list" aria-label={`${current.label} de l'entreprise`}>
                <DataTableHead>
                  <tr>
                    <DataTableHeaderCell>{kind === "clients" ? "Client" : current.value === "invoices" ? "Facture" : "Devis"}</DataTableHeaderCell>
                    <DataTableHeaderCell>État</DataTableHeaderCell>
                    {kind !== "clients" && (
                      <>
                        <DataTableHeaderCell className="@max-[559px]/liste:hidden">Date</DataTableHeaderCell>
                        <DataTableHeaderCell align="right" className="@max-[479px]/liste:hidden">Montant TTC</DataTableHeaderCell>
                      </>
                    )}
                  </tr>
                </DataTableHead>
                <DataTableBody onKeyDown={moveBetweenRows}>
                  {rows.map((row) => (
                    <DataTableRow key={row.id} selected={row.id === openedId}>
                      <LeadCell
                        media={<InitialsAvatar name={row.name} />}
                        title={row.name}
                        titleText={row.name}
                        subtitle={row.detail}
                        link={<Link href={href({ doc: row.id })} prefetch={false} aria-current={row.id === openedId ? "true" : undefined} />}
                      />
                      <DataTableCell><StatePill state={row.state} /></DataTableCell>
                      {kind !== "clients" && (
                        <>
                          <DateCell className="@max-[559px]/liste:hidden">{row.day}</DateCell>
                          <AmountCell className="@max-[479px]/liste:hidden">{row.amount}</AmountCell>
                        </>
                      )}
                    </DataTableRow>
                  ))}
                </DataTableBody>
              </DataTable>
            )}
          </ListPanel>
        </div>
      </div>
    </HubPage>
  );
}

/** Le document ouvert : à droite de la liste, ou au-dessus d'elle quand la place manque. */
function DocumentPanel({ opened, icon, tone, closeHref }: { opened: NonNullable<SupportViewProps["opened"]>; icon: LucideIcon; tone: Tone; closeHref: string }) {
  const { detail, error } = opened;
  return (
    <section aria-label="Document ouvert" className="panel min-w-0 flex-[1_1_380px] animate-in px-5 pt-4 pb-5 duration-200 fade-in-0 @min-[850px]/support:order-last">
      <div className="flex items-start gap-3.5 pb-3">
        <IconBubble icon={detail ? icon : FileText} tone={detail ? tone : "neutre"} className="size-11 [&_svg]:size-5" />
        <div className="min-w-0 flex-1">
          <h2 className="title-card pt-0.5 break-words">{detail?.title ?? "Document"}</h2>
          {detail && <div className="pt-1.5"><StatePill state={detail.state} /></div>}
        </div>
        <Button asChild variant="ghost" size="icon-sm" className="-mr-1.5 text-muted-foreground">
          <Link href={closeHref} prefetch={false} scroll={false} aria-label="Fermer le document"><X aria-hidden="true" /></Link>
        </Button>
      </div>
      {error && <div role="alert"><DetailsNote icon={CircleAlert} tone="corail">{error}</DetailsNote></div>}
      {detail && <DetailsRows rows={detail.facts} />}
      {detail?.document && (
        <>
          <h3 className="pt-5 pb-1 text-base font-bold tracking-[-0.01em]">Lignes</h3>
          {detail.document.lines.length === 0 ? (
            <p className="py-1.5 text-sm text-muted-foreground">Aucune ligne synchronisée.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {detail.document.lines.map((line, index) => (
                <li key={index} className="flex items-baseline justify-between gap-4 py-2.5">
                  <span className="min-w-0">
                    <span className="block font-medium break-words text-foreground">{line.label}</span>
                    <span className="block text-muted-foreground tabular-nums">{line.calculation}</span>
                  </span>
                  <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{line.total}</span>
                </li>
              ))}
            </ul>
          )}
          <dl className="mt-1 border-t border-border pt-2.5 text-sm">
            {detail.document.totals.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-4 py-1">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="tabular-nums">{value}</dd>
              </div>
            ))}
            <div className="flex items-baseline justify-between gap-4 pt-1.5 text-base font-bold">
              <dt>Total TTC</dt>
              <dd className="tabular-nums">{detail.document.total}</dd>
            </div>
          </dl>
          {detail.document.payments && (
            <>
              <h3 className="pt-5 pb-1 text-base font-bold tracking-[-0.01em]">Règlements</h3>
              {detail.document.payments.length === 0 ? (
                <p className="py-1.5 text-sm text-muted-foreground">Aucun règlement synchronisé.</p>
              ) : (
                <ul className="divide-y divide-border text-sm">
                  {detail.document.payments.map((payment, index) => (
                    <li key={index} className="flex items-baseline justify-between gap-4 py-2.5">
                      <span className="min-w-0 break-words text-muted-foreground">{payment.label}</span>
                      <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{payment.amount}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
