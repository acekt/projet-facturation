import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Eye, FileText, KeyRound, Search, Users, ClipboardList } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@workspace/ui/components/card";
import { Input } from "@workspace/ui/components/input";
import { BreadcrumbLabel } from "@/components/admin/breadcrumb";
import { HubPageHeader } from "@/components/admin/page-header";
import { TABLE } from "@/components/admin/table-classes";
import { ToneBadge } from "@/components/admin/tone-badge";
import {
  BREAK_GLASS_PAGE_SIZE,
  getActiveBreakGlassGrants,
  getBreakGlassDocument,
  isBreakGlassKind,
  listBreakGlassDocuments,
  type BreakGlassKind,
} from "@/lib/breakGlass";
import { formatDate, formatFcfa, formatNumber, formatTime, localDay, plural } from "@/lib/format";
import { documentStatusLabel } from "@/lib/labels";

export const metadata: Metadata = {
  title: "Consultation support",
  description: "Factures, devis et clients d'une entreprise, en lecture seule et pour une durée limitée.",
};

export const instant = false;

/**
 * Bris de glace (ADR-0105) : consultation en LECTURE SEULE des factures, devis et clients d'une entreprise,
 * pendant un accès actif du super-administrateur. Chaque liste et chaque document ouverts sont tracés par la
 * base (hub_audit_logs) ; aucune action d'écriture n'existe sur cette page.
 */

const KIND_LABELS: Record<BreakGlassKind, { label: string; icon: typeof FileText }> = {
  invoices: { label: "Factures", icon: FileText },
  quotes: { label: "Devis", icon: ClipboardList },
  clients: { label: "Clients", icon: Users },
};

const text = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
const money = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : formatFcfa(Number(v)));
const day = (v: unknown) => formatDate(v as string | null);
const quantity = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : Number(v).toLocaleString("fr-FR", { maximumFractionDigits: 3 }));

/** Statut du document, avec le retard ou l'expiration calculés depuis la date, comme sur le poste. */
function DocumentStatus({ kind, row }: { kind: BreakGlassKind; row: Record<string, unknown> }) {
  const label = documentStatusLabel(kind, row.status);
  const today = localDay();
  const before = (v: unknown) => Boolean(v) && localDay(v as string) < today;
  if (kind === "invoices" && (label === "Non payée" || label === "Partielle") && before(row.due_date)) {
    return <ToneBadge tone="danger">{label === "Partielle" ? "Partielle, en retard" : "En retard"}</ToneBadge>;
  }
  if (kind === "quotes" && (label === "En attente" || label === "Envoyé") && before(row.valid_until)) {
    return <ToneBadge tone="danger">Expiré</ToneBadge>;
  }
  const tone =
    label === "Soldée" || label === "Converti" || label === "Actif"
      ? "success"
      : label === "Non payée" || label === "Partielle"
        ? "warning"
        : label === "Annulée" || label === "Refusé" || label === "Expiré"
          ? "danger"
          : label === "En attente" || label === "Envoyé"
            ? "info"
            : "neutral";
  return <ToneBadge tone={tone}>{label}</ToneBadge>;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function TenantSupportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const rawKind = first(sp.kind);
  const kind: BreakGlassKind = isBreakGlassKind(rawKind) ? rawKind : "invoices";
  const q = first(sp.q).slice(0, 100);
  const page = Math.max(1, Number.parseInt(first(sp.page) || "1", 10) || 1);
  const docId = first(sp.doc);

  const [grant] = await getActiveBreakGlassGrants(id);
  const back = (
    <Link href={`/admin/tenants/${id}`} className="inline-flex items-center text-xs text-muted-foreground hover:text-foreground">
      <ArrowLeft className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
      Retour à la fiche entreprise
    </Link>
  );

  if (!grant) {
    return (
      <div className="space-y-4">
        {back}
        <Card className="gap-4 bg-card border-border">
          <CardHeader>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-amber-500" aria-hidden="true" />
              Aucun accès support actif
            </CardTitle>
            <CardDescription className="text-xs">
              Consulter les documents d&apos;une entreprise demande un « bris de glace » : un accès motivé, limité dans le temps et
              inscrit au journal d&apos;audit. Ouvrez-le depuis la fiche de l&apos;entreprise ; s&apos;il vient d&apos;expirer ou d&apos;être
              fermé, ouvrez-en un nouveau.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm">
              <Link href={`/admin/tenants/${id}`}>Ouvrir la fiche entreprise</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const [list, detail] = await Promise.all([
    listBreakGlassDocuments(id, kind, q, page),
    docId ? getBreakGlassDocument(id, kind, docId) : Promise.resolve(null),
  ]);

  const href = (over: { kind?: BreakGlassKind; q?: string; page?: number; doc?: string | null }) => {
    const u = new URLSearchParams();
    const k = over.kind ?? kind;
    u.set("kind", k);
    const query = over.q !== undefined ? over.q : over.kind && over.kind !== kind ? "" : q;
    if (query) u.set("q", query);
    const p = over.page ?? (over.kind && over.kind !== kind ? 1 : page);
    if (p > 1) u.set("page", String(p));
    const d = over.doc === undefined ? null : over.doc;
    if (d) u.set("doc", d);
    return `/admin/tenants/${id}/support?${u.toString()}`;
  };

  const totalPages = list.ok ? Math.max(1, Math.ceil(list.data.total / BREAK_GLASS_PAGE_SIZE)) : 1;
  // Une page au-delà de la dernière affichait « aucun document » alors qu'il y en a.
  if (page > totalPages) redirect(href({ page: totalPages }));

  return (
    <div className="space-y-6">
      <BreadcrumbLabel segment={id} label={grant.tenantName || "Entreprise"} />
      {back}
      <HubPageHeader
        icon={Eye}
        title={`Consultation support : ${grant.tenantName || "entreprise"}`}
        badge={<ToneBadge tone="warning">Lecture seule</ToneBadge>}
        description={
          <>
            Motif : « {grant.reason} ». Accès ouvert jusqu&apos;à {formatTime(grant.expiresAt)}. Chaque liste et chaque document
            consultés sont inscrits au journal d&apos;audit.
          </>
        }
      />

      <nav aria-label="Type de document" className="flex flex-wrap gap-2">
        {(Object.keys(KIND_LABELS) as BreakGlassKind[]).map((k) => {
          const Icon = KIND_LABELS[k].icon;
          const active = k === kind;
          return (
            <Button key={k} asChild size="sm" variant={active ? "default" : "outline"} className="text-xs">
              <Link href={href({ kind: k })} aria-current={active ? "page" : undefined}>
                <Icon className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                {KIND_LABELS[k].label}
              </Link>
            </Button>
          );
        })}
      </nav>

      {detail && (
        <Card className="gap-4 bg-card border-amber-500/30">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle className="text-base font-bold">
                {detail.ok
                  ? kind === "clients"
                    ? text(detail.data.document.name)
                    : `${kind === "invoices" ? "Facture" : "Devis"} ${text(detail.data.document.number)}`
                  : "Document"}
              </CardTitle>
              <CardDescription className="text-xs">Détail en lecture seule</CardDescription>
            </div>
            <Button asChild size="sm" variant="outline" className="text-xs">
              <Link href={href({})}>Fermer le détail</Link>
            </Button>
          </CardHeader>
          <CardContent className="text-xs space-y-4">
            {!detail.ok ? (
              <p role="alert" className="text-destructive">{detail.error}</p>
            ) : kind === "clients" ? (
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                <div><dt className="text-muted-foreground">E-mail</dt><dd>{text(detail.data.document.email)}</dd></div>
                <div><dt className="text-muted-foreground">Téléphone</dt><dd>{text(detail.data.document.phone)}</dd></div>
                <div><dt className="text-muted-foreground">Adresse</dt><dd>{text(detail.data.document.address)}</dd></div>
                <div><dt className="text-muted-foreground">Statut</dt><dd><DocumentStatus kind={kind} row={detail.data.document} /></dd></div>
                <div><dt className="text-muted-foreground">Factures</dt><dd>{text(detail.data.document.invoices_count)}</dd></div>
                <div><dt className="text-muted-foreground">Devis</dt><dd>{text(detail.data.document.quotes_count)}</dd></div>
              </dl>
            ) : (
              <>
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-2">
                  <div><dt className="text-muted-foreground">Client</dt><dd>{text(detail.data.document.client_name)}</dd></div>
                  <div><dt className="text-muted-foreground">Date</dt><dd>{day(detail.data.document.date)}</dd></div>
                  <div>
                    <dt className="text-muted-foreground">{kind === "invoices" ? "Échéance" : "Valable jusqu'au"}</dt>
                    <dd>{day(kind === "invoices" ? detail.data.document.due_date : detail.data.document.valid_until)}</dd>
                  </div>
                  <div><dt className="text-muted-foreground">Statut</dt><dd><DocumentStatus kind={kind} row={detail.data.document} /></dd></div>
                  <div><dt className="text-muted-foreground">Sous-total</dt><dd>{money(detail.data.document.subtotal)}</dd></div>
                  <div><dt className="text-muted-foreground">Remise</dt><dd>{money(detail.data.document.discount)}</dd></div>
                  <div><dt className="text-muted-foreground">Taxes (CSS, TPS, TVA)</dt><dd>{money(Number(detail.data.document.tps_amount || 0) + Number(detail.data.document.tva_amount || 0) + Number(detail.data.document.css_amount || 0))}</dd></div>
                  <div><dt className="text-muted-foreground">Total</dt><dd className="font-semibold">{money(detail.data.document.total)}</dd></div>
                </dl>
                {detail.data.document.subject ? <p><span className="text-muted-foreground">Objet : </span>{text(detail.data.document.subject)}</p> : null}
                <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <caption className="sr-only">Lignes du document</caption>
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th scope="col" className="py-2 pr-3">Désignation</th>
                      <th scope="col" className="py-2 pr-3 text-right">Quantité</th>
                      <th scope="col" className="py-2 pr-3 text-right">Prix unitaire</th>
                      <th scope="col" className="py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {((detail.data.document.items as Array<Record<string, unknown>>) || []).map((it, i) => (
                      <tr key={i}>
                        <td className="py-2 pr-3">{text(it.description)}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{quantity(it.quantity)}</td>
                        <td className="py-2 pr-3 text-right tabular-nums whitespace-nowrap">{money(it.unit_price)}</td>
                        <td className="py-2 text-right tabular-nums whitespace-nowrap">{money(it.total)}</td>
                      </tr>
                    ))}
                    {((detail.data.document.items as unknown[]) || []).length === 0 && (
                      <tr><td colSpan={4} className="py-3 text-center text-muted-foreground">Aucune ligne synchronisée.</td></tr>
                    )}
                  </tbody>
                </table>
                </div>
                {kind === "invoices" && (
                  <div>
                    <h3 className="font-semibold mb-1">Règlements</h3>
                    {((detail.data.document.payments as Array<Record<string, unknown>>) || []).length === 0 ? (
                      <p className="text-muted-foreground">Aucun règlement synchronisé.</p>
                    ) : (
                      <ul className="space-y-1">
                        {(detail.data.document.payments as Array<Record<string, unknown>>).map((p, i) => (
                          <li key={i}>
                            {day(p.date)} — {money(p.amount)} — {text(p.method)}
                            {p.reference ? ` (réf. ${text(p.reference)})` : ""}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      <Card className="gap-4 bg-card border-border">
        <CardHeader className="space-y-3">
          <CardTitle className="text-base font-bold">{KIND_LABELS[kind].label}</CardTitle>
          <form method="get" role="search" className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="kind" value={kind} />
            <label htmlFor="support-search" className="sr-only">
              Rechercher
            </label>
            <Input
              id="support-search"
              name="q"
              defaultValue={q}
              maxLength={100}
              placeholder={kind === "clients" ? "Nom, e-mail ou téléphone" : "Numéro, client ou objet"}
              className="h-9 max-w-xs text-xs"
            />
            <Button type="submit" size="sm" variant="outline" className="text-xs">
              <Search className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
              Rechercher
            </Button>
            {q && (
              <Button asChild size="sm" variant="ghost" className="text-xs">
                <Link href={href({ q: "", page: 1 })}>Effacer</Link>
              </Button>
            )}
          </form>
        </CardHeader>
        <CardContent>
          {!list.ok ? (
            <p role="alert" className="text-xs text-destructive">{list.error}</p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className={TABLE.table}>
                  <caption className="sr-only">{KIND_LABELS[kind].label} de l&apos;entreprise</caption>
                  <thead>
                    <tr className={TABLE.head}>
                      {kind === "clients" ? (
                        <>
                          <th scope="col" className={TABLE.th}>Nom</th>
                          <th scope="col" className={TABLE.th}>E-mail</th>
                          <th scope="col" className={TABLE.th}>Téléphone</th>
                          <th scope="col" className={TABLE.th}>Statut</th>
                        </>
                      ) : (
                        <>
                          <th scope="col" className={TABLE.th}>Numéro</th>
                          <th scope="col" className={TABLE.th}>Client</th>
                          <th scope="col" className={TABLE.th}>Date</th>
                          <th scope="col" className={TABLE.th}>Statut</th>
                          <th scope="col" className={TABLE.thRight}>Total</th>
                        </>
                      )}
                      <th scope="col" className={TABLE.thRight}><span className="sr-only">Détail</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {list.data.rows.map((r) => (
                      <tr key={String(r.id)} className={String(r.id) === docId ? "bg-amber-500/10" : TABLE.row}>
                        {kind === "clients" ? (
                          <>
                            <td className={`${TABLE.td} font-medium`}>{text(r.name)}</td>
                            <td className={TABLE.td}>{text(r.email)}</td>
                            <td className={TABLE.td}>{text(r.phone)}</td>
                            <td className={TABLE.td}><DocumentStatus kind={kind} row={r} /></td>
                          </>
                        ) : (
                          <>
                            <td className={`${TABLE.td} font-mono font-medium whitespace-nowrap`}>{text(r.number)}</td>
                            <td className={TABLE.td}>{text(r.client_name)}</td>
                            <td className={`${TABLE.td} whitespace-nowrap`}>{day(r.date)}</td>
                            <td className={TABLE.td}><DocumentStatus kind={kind} row={r} /></td>
                            <td className={TABLE.tdRight}>{money(r.total)}</td>
                          </>
                        )}
                        <td className={TABLE.tdRight}>
                          <Link
                            href={href({ doc: String(r.id) })}
                            className="text-primary hover:underline"
                            aria-label={`Voir le détail de ${kind === "clients" ? text(r.name) : text(r.number)}`}
                          >
                            Voir
                          </Link>
                        </td>
                      </tr>
                    ))}
                    {list.data.rows.length === 0 && (
                      <tr>
                        <td colSpan={kind === "clients" ? 5 : 6} className="py-6 text-center text-muted-foreground">
                          {q ? "Aucun résultat pour cette recherche." : kind === "invoices" ? "Aucune facture synchronisée." : kind === "quotes" ? "Aucun devis synchronisé." : "Aucun client synchronisé."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {plural(list.data.total, "résultat")} · page {formatNumber(page)} sur {formatNumber(totalPages)}
                </span>
                <div className="flex gap-2">
                  {page > 1 ? (
                    <Button asChild size="sm" variant="outline" className="text-xs">
                      <Link href={href({ page: page - 1 })}>Précédent</Link>
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" className="text-xs" disabled>Précédent</Button>
                  )}
                  {page < totalPages ? (
                    <Button asChild size="sm" variant="outline" className="text-xs">
                      <Link href={href({ page: page + 1 })}>Suivant</Link>
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" className="text-xs" disabled>Suivant</Button>
                  )}
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
