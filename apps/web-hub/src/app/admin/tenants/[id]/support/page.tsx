import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@workspace/ui/components/button";
import { StateScreen } from "@/components/admin/state-screen";
import { SupportView } from "@/components/admin/support-view";
import {
  BREAK_GLASS_PAGE_SIZE,
  getActiveBreakGlassGrants,
  getBreakGlassDocument,
  isBreakGlassKind,
  listBreakGlassDocuments,
  type BreakGlassKind,
} from "@/lib/breakGlass";
import { localDay } from "@/lib/format";
import { supportDetail, supportRow } from "@/lib/support-documents";

export const metadata: Metadata = {
  title: "Consultation support",
  description: "Factures, devis et clients d'une entreprise, en lecture seule et pour une durée limitée.",
};

export const instant = false;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/**
 * Bris de glace (ADR-0105) : consultation en LECTURE SEULE des factures, devis et clients d'une entreprise,
 * pendant un accès actif du super-administrateur. Chaque liste et chaque document ouverts sont tracés par la
 * base (hub_audit_logs) ; aucune action d'écriture n'existe sur cette page.
 */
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
  const query = first(sp.q).slice(0, 100);
  const page = Math.max(1, Number.parseInt(first(sp.page) || "1", 10) || 1);
  const docId = first(sp.doc);

  const [grant] = await getActiveBreakGlassGrants(id);
  if (!grant) {
    return (
      <StateScreen
        illustration="bouclier"
        title="Aucun accès support ouvert"
        actions={
          <>
            <Button asChild>
              <Link href={`/admin/tenants/${id}?action=support`}>Ouvrir un accès support</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/admin/tenants/${id}`}>Fiche de l&apos;entreprise</Link>
            </Button>
          </>
        }
      >
        Lire les documents d&apos;une entreprise demande un accès motivé, limité dans le temps et inscrit au journal d&apos;audit (bris de
        glace). Le précédent a peut-être expiré ou été fermé.
      </StateScreen>
    );
  }

  const [list, opened] = await Promise.all([
    listBreakGlassDocuments(id, kind, query, page),
    docId ? getBreakGlassDocument(id, kind, docId) : null,
  ]);

  const totalPages = list.ok ? Math.max(1, Math.ceil(list.data.total / BREAK_GLASS_PAGE_SIZE)) : 1;
  // Une page au-delà de la dernière affichait « aucun document » alors qu'il y en a.
  if (page > totalPages) {
    const params = new URLSearchParams({ kind });
    if (query) params.set("q", query);
    if (totalPages > 1) params.set("page", String(totalPages));
    redirect(`/admin/tenants/${id}/support?${params.toString()}`);
  }

  const today = localDay();
  return (
    <SupportView
      tenantId={id}
      tenantName={grant.tenantName || "l'entreprise"}
      reason={grant.reason}
      kind={kind}
      query={query}
      page={page}
      totalPages={totalPages}
      total={list.ok ? list.data.total : 0}
      rows={list.ok ? list.data.rows.map((row) => supportRow(kind, row, today)) : []}
      listError={list.ok ? null : list.error}
      openedId={docId}
      opened={opened ? (opened.ok ? { detail: supportDetail(kind, opened.data.document, today) } : { error: opened.error }) : null}
    />
  );
}
