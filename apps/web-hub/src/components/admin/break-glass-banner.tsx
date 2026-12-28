"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ShieldAlert, Loader2 } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { revokeBreakGlassAction } from "@/app/admin/tenants/actions";
import { useToast } from "@/components/admin/toast-context";
import { formatTime } from "@/lib/format";

export interface BreakGlassBannerGrant {
  id: string;
  tenantId: string;
  tenantName: string | null;
  expiresAt: string;
}

function remaining(expiresAt: string, now: number): string {
  const ms = new Date(expiresAt).getTime() - now;
  if (ms <= 0) return "expiré";
  const minutes = Math.max(1, Math.round(ms / 60_000));
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}` : `${minutes} min`;
}

/**
 * Bandeau persistant (ADR-0105) : tant qu'un accès « bris de glace » est ouvert, il reste visible sur toutes
 * les pages du Hub, avec le temps restant, un lien vers les documents et la fermeture immédiate.
 */
export function BreakGlassBanner({ grants }: { grants: BreakGlassBannerGrant[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [now, setNow] = useState(() => Date.now());
  const [pending, startTransition] = useTransition();
  const [closingId, setClosingId] = useState<string | null>(null);
  const { success, error: showError } = useToast();

  useEffect(() => {
    if (grants.length === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [grants.length]);

  // Un accès arrivé à échéance disparaît : la page est relue (la base ne le renvoie plus).
  const live = grants.filter((g) => new Date(g.expiresAt).getTime() > now);
  useEffect(() => {
    if (live.length !== grants.length) router.refresh();
  }, [live.length, grants.length, router]);

  if (live.length === 0) return null;

  const close = (grant: BreakGlassBannerGrant) => {
    setClosingId(grant.id);
    startTransition(async () => {
      try {
        const res = await revokeBreakGlassAction({ tenantId: grant.tenantId, grantId: grant.id });
        if (res.success) success("Accès support fermé", `Les documents de « ${grant.tenantName || "l'entreprise"} » ne sont plus consultables.`);
        else showError("Accès toujours ouvert", res.error || "La fermeture de l'accès a échoué.");
      } catch {
        // Hub injoignable : l'accès reste ouvert, il ne faut pas laisser croire le contraire.
        showError("Accès toujours ouvert", "Le Hub ne répond pas. Vérifiez la connexion, puis réessayez.");
      } finally {
        setClosingId(null);
      }
      router.refresh();
    });
  };

  return (
    <div role="region" aria-label="Accès support en cours" className="mb-6 space-y-2">
      {live.map((g) => (
        <div
          key={g.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-700 dark:text-amber-300"
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>Accès support ouvert</strong> sur « {g.tenantName || "entreprise"} » : lecture seule, chaque consultation est
              inscrite au journal d&apos;audit. Temps restant : <strong>{remaining(g.expiresAt, now)}</strong> (jusqu&apos;à{" "}
              {formatTime(g.expiresAt)}).
            </span>
          </div>
          <div className="flex items-center gap-2">
            {pathname !== `/admin/tenants/${g.tenantId}/support` && (
              <Button asChild size="sm" variant="outline" className="h-7 text-[11px]">
                <Link href={`/admin/tenants/${g.tenantId}/support`}>Consulter les documents</Link>
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              disabled={pending}
              onClick={() => close(g)}
            >
              {pending && closingId === g.id ? <Loader2 className="mr-1 h-3 w-3 animate-spin" aria-hidden="true" /> : null}
              Fermer l&apos;accès
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
