import type { Metadata } from "next";
import Link from "next/link";
import { Lock, LogIn } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { StateScreen } from "@/components/admin/state-screen";

export const metadata: Metadata = { title: "Connexion requise" };

export default function UnauthorizedPage() {
  return (
    <StateScreen
      full
      icon={Lock}
      tone="warning"
      title="Connexion requise"
      actions={
        <Button asChild size="sm">
          <Link href="/login">
            <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
            Se connecter
          </Link>
        </Button>
      }
    >
      Connectez-vous avec un compte super-administrateur pour ouvrir cette page.
    </StateScreen>
  );
}
