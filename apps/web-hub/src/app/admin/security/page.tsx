import { Suspense } from "react";
import type { Metadata } from "next";
import { HubPageSkeleton } from "@/components/admin/page-skeleton";
import { getSecurityAuditLogs } from "@/lib/kpi/securityQueries";
import { SecurityAuditView } from "@/components/admin/security-audit-view";

export const metadata: Metadata = {
  title: "Journal d'audit",
  description: "Actions des super-administrateurs, avec leur motif et leur date.",
};

export const instant = false;

async function SecurityAuditLoader() {
  const data = await getSecurityAuditLogs();
  return <SecurityAuditView initialData={data} />;
}

export default function AdminSecurityPage() {
  return (
    <div className="space-y-6">
      <Suspense fallback={<HubPageSkeleton label="Chargement du journal d'audit" cards={4} />}>
        <SecurityAuditLoader />
      </Suspense>
    </div>
  );
}
