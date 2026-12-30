import Link from "next/link";
import { Button } from "@workspace/ui/components/button";
import { PopoverClose } from "@workspace/ui/components/popover";
import { ChoiceContent, choiceClassName } from "@workspace/ui/components/popover-parts";

/**
 * Liens posés dans une bulle. Elle se ferme au clic : Next.js garde en mémoire la page quittée, la bulle y serait encore
 * ouverte au retour. `type` est neutralisé : la fermeture de Radix le prévoit pour un bouton, pas pour un lien.
 */
export function PopoverLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Button asChild variant="secondary" className="mt-3 w-full">
      <PopoverClose asChild>
        <Link href={href} type={undefined}>{children}</Link>
      </PopoverClose>
    </Button>
  );
}

/** Ligne d'une bulle qui mène à une page : pastille, intitulé, précision. */
export function PopoverChoiceLink({ href, ...content }: { href: string } & React.ComponentProps<typeof ChoiceContent>) {
  return (
    <PopoverClose asChild>
      <Link href={href} type={undefined} className={choiceClassName}>
        <ChoiceContent {...content} />
      </Link>
    </PopoverClose>
  );
}
