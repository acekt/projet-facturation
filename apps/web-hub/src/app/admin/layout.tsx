import { connection } from "next/server";
import { requireSuperadmin } from "@/lib/auth/dal";
import { logout } from "@/app/login/actions";
import { ToastProvider } from "@/components/admin/toast-context";
import { AdminShell } from "@/components/admin/admin-shell";
import { BreakGlassBanner } from "@/components/admin/break-glass-banner";
import { getActiveBreakGlassGrants } from "@/lib/breakGlass";

export const instant = false;

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();
  const session = await requireSuperadmin();
  // ADR-0105 : accès « bris de glace » ouverts, lus en base (bandeau persistant ; rafraîchi par revalidatePath
  // à l'ouverture et à la fermeture, et par son minuteur à l'échéance).
  const breakGlassGrants = await getActiveBreakGlassGrants();

  return (
    <ToastProvider>
      <AdminShell
        user={{
          email: session.user.email || "",
          fullName: session.profile.fullName,
          aalLevel: session.aal?.currentLevel?.toUpperCase() || "AAL2",
        }}
        logoutAction={logout}
      >
        <BreakGlassBanner grants={breakGlassGrants.map(({ id, tenantId, tenantName, expiresAt }) => ({ id, tenantId, tenantName, expiresAt }))} />
        {children}
      </AdminShell>
    </ToastProvider>
  );
}
