'use client';

import * as React from 'react';
import { focusFirstInvalid } from '@/components/features/common/FieldRow';

/** Une étape de l'installation : titre en haut, champs qui défilent, boutons toujours visibles. */
export function StepFrame({
  title,
  nav,
  foot,
  view,
  errorCount,
  onSubmit,
  children,
}: {
  title: string;
  /** Onglets, sous le titre. */
  nav?: React.ReactNode;
  foot: React.ReactNode;
  /** Change avec l'onglet : les nouveaux champs s'affichent depuis le haut. */
  view?: string;
  /** Change à chaque refus : le curseur va dans le premier champ à corriger. */
  errorCount: number;
  onSubmit: (event: React.FormEvent) => void;
  children: React.ReactNode;
}) {
  const formRef = React.useRef<HTMLFormElement>(null);

  React.useEffect(() => {
    if (errorCount > 0) focusFirstInvalid(formRef.current);
  }, [errorCount]);

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 space-y-4 px-(--marge) pt-6 pb-4 [@media(max-height:649px)]:space-y-3 [@media(max-height:649px)]:pt-3">
        <h1 className="text-3xl font-bold tracking-[-0.03em] text-balance [@media(max-height:649px)]:text-2xl">{title}</h1>
        {nav}
      </div>
      <div
        key={view}
        className="min-h-0 flex-1 animate-in scroll-py-10 overflow-y-auto overscroll-contain px-(--marge) pt-2 pb-8 duration-200 ease-out fade-in-0 motion-reduce:animate-none"
      >
        {children}
      </div>
      <div className="shrink-0 border-t border-border px-(--marge) py-4 [@media(max-height:649px)]:py-3">{foot}</div>
    </form>
  );
}
