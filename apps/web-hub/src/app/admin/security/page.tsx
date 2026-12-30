import { Suspense } from "react";
import type { Metadata } from "next";
import { ListPageLoading } from "@/components/admin/page-loading";
import { SecurityAuditView } from "@/components/admin/security-audit-view";
import { getSecurityAuditLogs } from "@/lib/kpi/securityQueries";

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
    <Suspense fallback={<ListPageLoading />}>
      <SecurityAuditLoader />
    </Suspense>
  );
}
