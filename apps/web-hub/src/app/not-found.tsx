import type { Metadata } from "next";
import Link from "next/link";
import { FileQuestion, Home } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { StateScreen } from "@/components/admin/state-screen";

export const metadata: Metadata = { title: "Page introuvable" };

/** Adresse inconnue du site : l'écran par défaut de Next.js était en anglais et sans bouton. */
export default function NotFound() {
  return (
    <StateScreen
      full
      icon={FileQuestion}
      title="Page introuvable"
      actions={
        <Button asChild size="sm">
          <Link href="/">
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
            Retour à l&apos;accueil
          </Link>
        </Button>
      }
    >
      Cette adresse ne correspond à aucune page du Hub.
    </StateScreen>
  );
}
