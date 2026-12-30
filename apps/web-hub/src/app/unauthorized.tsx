import type { Metadata } from "next";
import Link from "next/link";
import { LogIn } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { StateScreen } from "@/components/admin/state-screen";

export const metadata: Metadata = { title: "Connexion requise" };

export default function UnauthorizedPage() {
  return (
    <StateScreen
      full
      illustration="badge"
      title="Connexion requise"
      actions={
        <Button asChild>
          <Link href="/login">
            <LogIn aria-hidden="true" />
            Se connecter
          </Link>
        </Button>
      }
    >
      Connectez-vous avec un compte super-administrateur pour ouvrir cette page.
    </StateScreen>
  );
}
