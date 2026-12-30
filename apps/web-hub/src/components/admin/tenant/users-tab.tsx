"use client";

import { Check, CircleAlert, CircleMinus, Users } from "lucide-react";
import { DataTable, DataTableBody, DataTableCell, DataTableHead, DataTableHeaderCell, DataTableRow, DateCell } from "@workspace/ui/components/data-table";
import { DetailsNote } from "@workspace/ui/components/details";
import { IconBubble, InitialsAvatar } from "@workspace/ui/components/icon-tile";
import { LeadCell } from "@workspace/ui/components/list-row";
import { CardEmpty } from "@workspace/ui/components/section-card";
import { ShowMore } from "@workspace/ui/components/show-more";
import { StatusPill } from "@workspace/ui/components/status-badge";
import { useShowMore } from "@workspace/ui/lib/use-show-more";
import { formatDate } from "@/lib/format";
import type { Tenant360Data } from "@/lib/kpi/tenant360";
import { roleLabel } from "@/lib/labels";
import { quotaLevel, quotaUsage } from "@/lib/tenant-file";

const ROWS = 12;

export function UsersTab({ users, active, max }: { users: Tenant360Data["users"]; /** Utilisateurs comptés par le quota. */ active: number; max: number | null }) {
  const { visible, remaining, showMore } = useShowMore(users, ROWS, "users");
  const level = quotaLevel(active, max);
  if (users.length === 0) {
    return (
      <div className="px-3.5 pt-1 pb-2.5">
        <CardEmpty icon={<IconBubble icon={Users} tone="violet" />}>Aucun utilisateur. Ils apparaissent ici dès la première synchronisation d&apos;un poste.</CardEmpty>
      </div>
    );
  }
  return (
    <>
      {level !== "free" && (
        <div className="px-3.5 pt-1 pb-2.5">
          <DetailsNote icon={CircleAlert} tone={level === "over" ? "corail" : "ambre"}>
            {quotaUsage(active, max)} utilisateurs actifs&nbsp;: tout nouvel utilisateur actif est refusé.
          </DetailsNote>
        </div>
      )}
      <DataTable variant="list" aria-label="Utilisateurs de l'entreprise">
        <DataTableHead>
          <tr>
            <DataTableHeaderCell>Utilisateur</DataTableHeaderCell>
            <DataTableHeaderCell className="@max-[469px]/tableau:hidden">Rôle</DataTableHeaderCell>
            <DataTableHeaderCell className="@max-[469px]/tableau:hidden">État</DataTableHeaderCell>
            <DataTableHeaderCell className="@max-[589px]/tableau:hidden">Ajouté le</DataTableHeaderCell>
          </tr>
        </DataTableHead>
        <DataTableBody>
          {visible.map((user) => {
            const name = user.fullName || "Nom non renseigné";
            const state = user.isActive ? <StatusPill tone="turquoise" icon={Check}>Actif</StatusPill> : <StatusPill tone="neutre" icon={CircleMinus}>Désactivé</StatusPill>;
            return (
              <DataTableRow key={user.id}>
                <LeadCell
                  media={<InitialsAvatar name={user.fullName || user.email} />}
                  title={name}
                  titleText={name}
                  subtitle={
                    <>
                      <span className="@max-[469px]/tableau:hidden">{user.email || "Sans adresse e-mail"}</span>
                      <span className="flex items-center gap-2 pt-1 @min-[470px]/tableau:hidden">
                        {state}
                        {roleLabel(user.role)}
                      </span>
                    </>
                  }
                />
                <DataTableCell className="whitespace-nowrap @max-[469px]/tableau:hidden">{roleLabel(user.role)}</DataTableCell>
                <DataTableCell className="@max-[469px]/tableau:hidden">{state}</DataTableCell>
                <DateCell className="@max-[589px]/tableau:hidden">{formatDate(user.createdAt)}</DateCell>
              </DataTableRow>
            );
          })}
        </DataTableBody>
      </DataTable>
      <ShowMore remaining={remaining} noun="utilisateurs" onClick={showMore} />
    </>
  );
}
