import { useId, type ReactNode } from "react";

/** Partie d'un onglet de la fiche : un titre, une précision, le contenu. */
export function TabSection({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId}>
      <div className="px-3.5 pb-2">
        <h2 id={titleId} className="title-card text-foreground">{title}</h2>
        {hint && <p className="text-sm text-pretty text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}
