import { Suspense } from "react";
import type { Metadata } from "next";
import { HubPageSkeleton } from "@/components/admin/page-skeleton";
import { getAnnouncementsAndAlerts } from "@/lib/kpi/announcementActions";
import { AnnouncementsAlertsView } from "@/components/admin/announcements-alerts-view";

export const metadata: Metadata = {
  title: "Annonces et alertes",
  description: "Messages envoyés aux postes et alertes de supervision.",
};

export const instant = false;

async function AnnouncementsAlertsLoader() {
  const data = await getAnnouncementsAndAlerts();
  return <AnnouncementsAlertsView initialData={data} />;
}

export default function AdminAnnouncementsPage() {
  return (
    <div className="space-y-6">
      <Suspense fallback={<HubPageSkeleton label="Chargement des annonces et alertes" cards={3} />}>
        <AnnouncementsAlertsLoader />
      </Suspense>
    </div>
  );
}
