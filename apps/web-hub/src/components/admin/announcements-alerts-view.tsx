"use client";

import { useState } from "react";
import { BellRing, Megaphone } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { CountedTabsList } from "@workspace/ui/components/counted-tabs";
import { PageHeader } from "@workspace/ui/components/page-header";
import { Tabs, TabsContent } from "@workspace/ui/components/tabs";
import { AlertList } from "@/components/admin/alert-list";
import { AnnouncementList } from "@/components/admin/announcement-list";
import { CreateAnnouncementPanel } from "@/components/admin/create-announcement-panel";
import { HubPage } from "@/components/admin/hub-page";
import { RefreshButton } from "@/components/admin/list-controls";
import { plural } from "@/lib/format";
import type { AnnouncementsAndAlertsData } from "@/lib/kpi/announcementActions";
import { useUrlAction } from "@/lib/use-url-action";

type Tab = "alerts" | "announcements";

/** « 3 alertes à traiter, dont 1 critique. 2 annonces en ligne. » */
function situation({ openAlerts, criticalAlerts, activeAnnouncements }: AnnouncementsAndAlertsData["summary"]): string {
  const alerts = openAlerts === 0 ? "Aucune alerte à traiter" : `${plural(openAlerts, "alerte")} à traiter${criticalAlerts > 0 ? `, dont ${plural(criticalAlerts, "critique")}` : ""}`;
  return `${alerts}. ${activeAnnouncements === 0 ? "Aucune annonce" : plural(activeAnnouncements, "annonce")} en ligne.`;
}

export function AnnouncementsAlertsView({ initialData }: { initialData: AnnouncementsAndAlertsData }) {
  // Audit 27/12 : lire les props, pas un état figé au premier rendu — sinon router.refresh() (après une action
  // ou « Actualiser ») recevait les nouvelles données du serveur sans jamais les afficher.
  const { summary, announcements, alerts, tenants } = initialData;
  const [tab, setTab] = useState<Tab>("alerts");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  useUrlAction("tab", (value) => setTab(value === "announcements" ? "announcements" : "alerts"));
  useUrlAction("new", () => {
    setTab("announcements");
    setIsCreateOpen(true);
  });

  return (
    <HubPage>
      <PageHeader
        illustration="cloche"
        title="Alertes et annonces"
        description={situation(summary)}
        actions={
          <>
            <RefreshButton />
            <Button onClick={() => setIsCreateOpen(true)}>
              <Megaphone aria-hidden="true" />
              Diffuser une annonce
            </Button>
          </>
        }
      />
      <Tabs value={tab} onValueChange={(next) => setTab(next as Tab)} className="gap-4">
        <CountedTabsList
          label="Alertes et annonces"
          tabs={[
            { value: "alerts", label: "Alertes", icon: BellRing, tone: "corail", count: summary.openAlerts },
            { value: "announcements", label: "Annonces", icon: Megaphone, tone: "violet", count: announcements.length },
          ]}
        />
        <TabsContent value="alerts"><AlertList alerts={alerts} total={summary.totalAlerts} /></TabsContent>
        <TabsContent value="announcements"><AnnouncementList announcements={announcements} onCreate={() => setIsCreateOpen(true)} /></TabsContent>
      </Tabs>
      <CreateAnnouncementPanel open={isCreateOpen} onOpenChange={setIsCreateOpen} tenants={tenants} onCreated={() => setTab("announcements")} />
    </HubPage>
  );
}
