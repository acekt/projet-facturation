import { Suspense } from "react";
import type { Metadata } from "next";
import { AnnouncementsAlertsView } from "@/components/admin/announcements-alerts-view";
import { ListPageLoading } from "@/components/admin/page-loading";
import { getAnnouncementsAndAlerts } from "@/lib/kpi/announcementActions";

export const metadata: Metadata = {
  title: "Alertes et annonces",
  description: "Alertes de supervision et messages affichés sur les postes.",
};

export const instant = false;

async function AnnouncementsAlertsLoader() {
  const data = await getAnnouncementsAndAlerts();
  return <AnnouncementsAlertsView initialData={data} />;
}

export default function AdminAnnouncementsPage() {
  return (
    <Suspense fallback={<ListPageLoading />}>
      <AnnouncementsAlertsLoader />
    </Suspense>
  );
}
