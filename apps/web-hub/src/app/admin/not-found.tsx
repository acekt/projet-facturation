import Link from "next/link";
import { Building2, FileQuestion, Home } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { StateScreen } from "@/components/admin/state-screen";

export default function AdminNotFound() {
  return (
    <StateScreen
      icon={FileQuestion}
      title="Page introuvable"
      actions={
        <>
          <Button asChild size="sm">
            <Link href="/admin">
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              Centre de contrôle
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href="/admin/tenants">
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              Liste des entreprises
            </Link>
          </Button>
        </>
      }
    >
      L&apos;entreprise ou la rubrique demandée n&apos;existe pas, ou elle a été supprimée.
    </StateScreen>
  );
}
