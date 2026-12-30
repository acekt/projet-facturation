"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, BadgeCheck, Ban, CalendarPlus, CircleCheck, FileText, FolderLock, MonitorSmartphone, MoreHorizontal, ScrollText, Users,
} from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { CountedTabsList } from "@workspace/ui/components/counted-tabs";
import { DetailsNote } from "@workspace/ui/components/details";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { Illustration } from "@workspace/ui/components/illustration";
import { PhotoPage } from "@workspace/ui/components/photo-hero";
import { Tabs, TabsContent } from "@workspace/ui/components/tabs";
import { ExtendLicenceDialog } from "@/components/admin/extend-licence-dialog";
import { RefreshButton } from "@/components/admin/list-controls";
import { TenantStatePill } from "@/components/admin/state-pills";
import { AuditTab } from "@/components/admin/tenant/audit-tab";
import { ContractTab, PLAN_FIELD_ID, type Tenant360PlanOption } from "@/components/admin/tenant/contract-tab";
import { DevicesTab } from "@/components/admin/tenant/devices-tab";
import { TenantFigures, type SheetTab } from "@/components/admin/tenant/figures";
import { BillingCard, NotesCard } from "@/components/admin/tenant/side-cards";
import { SupportAccessDialog } from "@/components/admin/tenant/support-access-dialog";
import { UsersTab } from "@/components/admin/tenant/users-tab";
import { TenantStatusDialog } from "@/components/admin/tenant-status-dialog";
import type { Tenant360Data } from "@/lib/kpi/tenant360";
import { countedUsers, tenantHeadline } from "@/lib/tenant-file";
import { useUrlAction } from "@/lib/use-url-action";

const TABS: readonly SheetTab[] = ["contract", "users", "fleet", "audit"];

/** Fiche d'une entreprise, posée sur la photo comme la fiche client du poste (ADR-0109). */
export function Tenant360View({ data, plans, supportOpen, now }: {
  data: Tenant360Data;
  plans: Tenant360PlanOption[];
  /** Un accès support est ouvert sur cette entreprise : ses documents sont consultables. */
  supportOpen: boolean;
  /** Heure du serveur, pour écrire « il y a 3 min » de la même façon des deux côtés. */
  now: number;
}) {
  const { tenant, plan, users, devices, recentSyncRuns, finance, auditLogs, auditTotal } = data;
  const { licence } = tenant;
  const suspended = tenant.status === "suspended";
  const activeUsers = countedUsers(users).length;

  const [tab, setTab] = useState<SheetTab>("contract");
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [isExtendOpen, setIsExtendOpen] = useState(false);
  const [isSupportOpen, setIsSupportOpen] = useState(false);

  const showPlanForm = () => {
    setTab("contract");
    requestAnimationFrame(() => {
      const field = document.getElementById(PLAN_FIELD_ID);
      field?.scrollIntoView({ block: "center" });
      field?.focus({ preventScroll: true });
    });
  };
  useUrlAction("tab", (value) => {
    if ((TABS as readonly string[]).includes(value)) setTab(value as SheetTab);
  });
  useUrlAction("action", (value) => {
    if (value === "plan") showPlanForm();
    if (value === "support" && !supportOpen) setIsSupportOpen(true);
  });

  const extendLabel = licence.deadline ? "Prolonger la licence" : "Fixer une échéance";

  return (
    <>
      <PhotoPage
        hero={
          <div className="flex flex-wrap items-center gap-x-6 gap-y-5">
            <Illustration
              name="boutique"
              className="-my-3 -ml-1.5 hidden h-31.5 w-auto shrink-0 drop-shadow-[0_18px_18px_rgba(3,10,40,.5)] @min-[680px]/hero:[@media(min-height:630px)]:block"
            />
            <div className="min-w-0 flex-[1_1_340px]">
              <Link
                href="/admin/tenants"
                className="-ml-1.5 inline-flex min-h-8 items-center gap-1.5 rounded-md px-1.5 text-sm font-semibold text-[#dfe8ff] hover:text-white hover:underline focus-visible:outline-3 focus-visible:outline-ring"
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                Toutes les entreprises
              </Link>
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 pt-0.5">
                <h1 className="min-w-0 text-[clamp(1.5rem,4.9cqi,1.875rem)] leading-[1.12] font-bold tracking-[-0.032em] text-balance break-words">{tenant.name}</h1>
                <TenantStatePill state={licence.state} />
              </div>
              <p className="pt-1.5 text-lg leading-snug text-pretty text-[#e2eaff]">{tenantHeadline(data)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {suspended ? (
                <Button variant="white" onClick={() => setIsStatusOpen(true)}><CircleCheck aria-hidden="true" /> Réactiver</Button>
              ) : (
                <Button variant="white" onClick={() => setIsExtendOpen(true)}><CalendarPlus aria-hidden="true" /> {extendLabel}</Button>
              )}
              {supportOpen ? (
                <Button asChild variant="glass">
                  <Link href={`/admin/tenants/${tenant.id}/support`}><FileText aria-hidden="true" /> Consulter les documents</Link>
                </Button>
              ) : (
                <Button variant="glass" onClick={() => setIsSupportOpen(true)} className="max-sm:w-(--commande) max-sm:px-0 max-sm:has-[>svg]:px-0">
                  <FolderLock aria-hidden="true" />
                  <span className="max-sm:sr-only">Accès support</span>
                </Button>
              )}
              <RefreshButton variant="glass" />
              <SheetMenu
                name={tenant.name}
                suspended={suspended}
                extendLabel={extendLabel}
                onPlan={showPlanForm}
                onExtend={() => setIsExtendOpen(true)}
                onSuspend={() => setIsStatusOpen(true)}
              />
            </div>
          </div>
        }
        slab={<TenantFigures data={data} now={now} onTab={setTab} />}
      >
        {suspended && (
          <div className="pt-6">
            <DetailsNote icon={Ban} tone="corail">
              Motif de la suspension&nbsp;: «&nbsp;{tenant.suspendedReason || "non précisé"}&nbsp;». Ses données restent en place.
            </DetailsNote>
          </div>
        )}
        <div className="flex flex-wrap items-start gap-6 pt-6">
          <section aria-label="Dossier de l'entreprise" className="panel @container/tableau min-w-0 flex-[999_1_540px] px-2.5 pt-3.5 pb-3">
            <Tabs value={tab} onValueChange={(next) => setTab(next as SheetTab)} className="gap-2.5">
              <CountedTabsList
                label="Dossier de l'entreprise"
                className="px-1.5"
                tabs={[
                  { value: "contract", label: "Contrat", icon: BadgeCheck, tone: "violet" },
                  { value: "users", label: "Utilisateurs", icon: Users, tone: "royal", count: users.length },
                  { value: "fleet", label: "Postes", icon: MonitorSmartphone, tone: "turquoise", count: devices.length },
                  { value: "audit", label: "Journal", icon: ScrollText, tone: "ambre", count: auditTotal },
                ]}
              />
              <TabsContent value="contract">
                <ContractTab tenant={tenant} plan={plan} plans={plans} usersCount={activeUsers} devicesCount={devices.length} />
              </TabsContent>
              <TabsContent value="users">
                <UsersTab users={users} active={activeUsers} max={plan?.maxUsers ?? null} />
              </TabsContent>
              <TabsContent value="fleet">
                <DevicesTab tenantId={tenant.id} devices={devices} runs={recentSyncRuns} max={plan?.maxDevices ?? null} now={now} />
              </TabsContent>
              <TabsContent value="audit">
                <AuditTab logs={auditLogs} total={auditTotal} />
              </TabsContent>
            </Tabs>
          </section>
          <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-6">
            <BillingCard finance={finance} supportOpen={supportOpen} />
            <NotesCard tenantId={tenant.id} saved={tenant.notes || ""} />
          </div>
        </div>
      </PhotoPage>

      <TenantStatusDialog tenant={tenant} open={isStatusOpen} onOpenChange={setIsStatusOpen} />
      <ExtendLicenceDialog
        tenant={{ id: tenant.id, name: tenant.name, state: licence.state, deadline: licence.deadline }}
        open={isExtendOpen}
        onOpenChange={setIsExtendOpen}
      />
      <SupportAccessDialog tenantId={tenant.id} tenantName={tenant.name} open={isSupportOpen} onOpenChange={setIsSupportOpen} />
    </>
  );
}

function SheetMenu({ name, suspended, extendLabel, onPlan, onExtend, onSuspend }: {
  name: string;
  suspended: boolean;
  extendLabel: string;
  onPlan: () => void;
  onExtend: () => void;
  onSuspend: () => void;
}) {
  // Le menu rend le focus à son bouton quand il a fini de se fermer : aller au choix de la formule attend ce moment.
  const toPlan = useRef(false);
  const after = (action: () => void) => () => setTimeout(action, 0);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="glass" size="icon" className="rounded-full">
          <MoreHorizontal className="size-5" />
          <span className="sr-only">Autres actions sur {name}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-60"
        onCloseAutoFocus={(event) => {
          if (!toPlan.current) return;
          toPlan.current = false;
          event.preventDefault();
          onPlan();
        }}
      >
        <DropdownMenuItem onClick={() => { toPlan.current = true; }}><BadgeCheck /> Changer de formule</DropdownMenuItem>
        {suspended ? (
          <DropdownMenuItem onClick={after(onExtend)}><CalendarPlus /> {extendLabel}</DropdownMenuItem>
        ) : (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={after(onSuspend)}><Ban /> Suspendre</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
