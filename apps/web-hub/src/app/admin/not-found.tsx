import Link from "next/link";
import { Building2, Radar } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { StateScreen } from "@/components/admin/state-screen";

export default function AdminNotFound() {
  return (
    <StateScreen
      illustration="loupe"
      title="Page introuvable"
      actions={
        <>
          <Button asChild>
            <Link href="/admin">
              <Radar aria-hidden="true" />
              Centre de contrôle
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/admin/tenants">
              <Building2 aria-hidden="true" />
              Toutes les entreprises
            </Link>
          </Button>
        </>
      }
    >
      L&apos;entreprise ou la rubrique demandée n&apos;existe pas, ou elle a été supprimée.
    </StateScreen>
  );
}
