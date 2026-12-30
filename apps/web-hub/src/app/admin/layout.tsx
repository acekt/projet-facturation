import { connection } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { requireSuperadmin } from "@/lib/auth/dal";
import { logout } from "@/app/login/actions";
import { ToastProvider } from "@/components/admin/toast-context";
import { AdminShell } from "@/components/admin/admin-shell";
import type { OpenAlerts } from "@/components/admin/alerts-menu";
import { getActiveBreakGlassGrants } from "@/lib/breakGlass";
import { getOpenAlerts } from "@/lib/kpi/open-alerts";

export const instant = false;

/** Alertes à montrer dans la cloche ; les autres sont sur la page des alertes. */
const ALERTS_IN_BELL = 5;

/** Une panne de lecture des alertes ne ferme pas le Hub : la cloche le signale, les pages restent accessibles. */
async function readOpenAlerts(): Promise<OpenAlerts | null> {
  try {
    const alerts = await getOpenAlerts();
    return { total: alerts.length, first: alerts.slice(0, ALERTS_IN_BELL) };
  } catch (error) {
    unstable_rethrow(error);
    console.error("[AdminLayout] Lecture des alertes impossible :", error);
    return null;
  }
}

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();
  const session = await requireSuperadmin();
  // ADR-0105 : accès « bris de glace » ouverts, lus en base (bandeau persistant ; rafraîchi par revalidatePath
  // à l'ouverture et à la fermeture, et par son minuteur à l'échéance).
  const [breakGlassGrants, alerts] = await Promise.all([getActiveBreakGlassGrants(), readOpenAlerts()]);

  return (
    <ToastProvider>
      <AdminShell
        user={{
          email: session.user.email || "",
          fullName: session.profile.fullName,
          aalLevel: session.aal?.currentLevel?.toUpperCase() || "AAL2",
        }}
        logoutAction={logout}
        alerts={alerts}
        grants={breakGlassGrants.map(({ id, tenantId, tenantName, expiresAt }) => ({ id, tenantId, tenantName, expiresAt }))}
      >
        {children}
      </AdminShell>
    </ToastProvider>
  );
}
