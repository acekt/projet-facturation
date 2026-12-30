"use client";

import { useState } from "react";
import Link from "next/link";
import { FolderLock, ScrollText, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { ChoiceContent, PopoverHeading, PopoverRow, PopoverRule, choiceClassName } from "@workspace/ui/components/popover-parts";
import { formatTime, plural } from "@/lib/format";
import { isDoublyAuthenticated, type HubUser } from "./account-menu";
import type { BreakGlassBannerGrant } from "./break-glass-banner";

/** « Accès protégé » : comment cette session est protégée, et les accès support encore ouverts. */
export function AccessMenu({ user, grants, triggerVariant }: { user: HubUser; grants: BreakGlassBannerGrant[]; triggerVariant: "glass" | "outline" }) {
  const [open, setOpen] = useState(false);
  const label = grants.length > 0 ? "Accès support ouvert" : "Accès protégé";
  const Icon = grants.length > 0 ? ShieldAlert : ShieldCheck;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant={triggerVariant} aria-label={label} className="px-3.5 max-md:hidden @max-[770px]/barre:w-(--commande) @max-[770px]/barre:px-0">
          <Icon aria-hidden="true" />
          <span className="@max-[770px]/barre:hidden">{label}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Accès protégé" className="w-85 px-2 pt-4 pb-2">
        <PopoverHeading className="px-2.5" title="Accès protégé" hint="Vos actions sont inscrites au journal d'audit, avec leur motif et leur date." />
        <div className="px-2.5">
          <PopoverRow label="Double authentification" value={isDoublyAuthenticated(user) ? "Active" : "Requise"} />
          <PopoverRow label="Documents des entreprises" value={grants.length > 0 ? `${plural(grants.length, "accès", "accès")} en cours` : "Fermés"} />
        </div>
        <PopoverRule className="mx-2.5" />
        {grants.map((grant) => (
          <Link key={grant.id} href={`/admin/tenants/${grant.tenantId}/support`} onClick={() => setOpen(false)} className={choiceClassName}>
            <ChoiceContent
              icon={FolderLock}
              tone="ambre"
              title={grant.tenantName || "Entreprise"}
              hint={`Lecture seule jusqu'à ${formatTime(grant.expiresAt)}`}
            />
          </Link>
        ))}
        <Link href="/admin/security" onClick={() => setOpen(false)} className={choiceClassName}>
          <ChoiceContent icon={ScrollText} tone="royal" title="Journal d'audit" hint="Qui a fait quoi, et pourquoi" />
        </Link>
      </PopoverContent>
    </Popover>
  );
}
