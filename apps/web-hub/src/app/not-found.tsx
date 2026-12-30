import type { Metadata } from "next";
import Link from "next/link";
import { Radar } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { StateScreen } from "@/components/admin/state-screen";

export const metadata: Metadata = { title: "Page introuvable" };

/** Adresse inconnue du site : l'écran par défaut de Next.js était en anglais et sans bouton. */
export default function NotFound() {
  return (
    <StateScreen
      full
      illustration="loupe"
      title="Page introuvable"
      actions={
        <Button asChild>
          <Link href="/">
            <Radar aria-hidden="true" />
            Ouvrir le Hub
          </Link>
        </Button>
      }
    >
      Cette adresse ne correspond à aucune page du Hub.
    </StateScreen>
  );
}
