"use client";

import * as React from "react";
import { CircleCheck, PenLine } from "lucide-react";
import { Textarea } from "@workspace/ui/components/textarea";
import { EditorHeader } from "@/components/editor/EditorHeader";
import { EditorSteps } from "@/components/editor/EditorSteps";
import type { DraftStep } from "@/lib/utils/document-draft";

interface DocumentEditorLayoutProps {
  title: string;
  status: React.ReactNode;
  onBack: () => void;
  backLabel: string;
  /** Absent : document en lecture seule, il n'y a plus rien à faire. */
  steps?: { current: DraftStep; finalLabel: string; finalDetail?: string; onFinal: () => void };
  /** Client et dates. */
  header: React.ReactNode;
  /** Ce qui défile : objet, lignes, notes. */
  children: React.ReactNode;
  /** Totaux et boutons. */
  footer: React.ReactNode;
  /** Aperçu en direct. */
  stage: React.ReactNode;
  formRef: React.RefObject<HTMLDivElement | null>;
}

/** Page commune aux factures et aux devis : la saisie à gauche, la feuille à droite (ADR-0109). */
export function DocumentEditorLayout({ title, status, onBack, backLabel, steps, header, children, footer, stage, formRef }: DocumentEditorLayoutProps) {
  const goTo = (step: DraftStep) => {
    if (step === "final") return steps?.onFinal();
    // Étape « Articles » : la ligne à compléter, sinon le bouton qui en ajoute une.
    const target = step === "client" ? "#document-client" : '#document-articles [role="combobox"], #document-articles button';
    formRef.current?.querySelector<HTMLElement>(target)?.focus();
  };
  return (
    <div className="@container/editeur flex h-full min-h-0 flex-col gap-4">
      <EditorHeader title={title} status={status} onBack={onBack} backLabel={backLabel}>
        {steps && <EditorSteps current={steps.current} finalLabel={steps.finalLabel} finalDetail={steps.finalDetail} onSelect={goTo} />}
      </EditorHeader>
      <div className="flex min-h-0 flex-1 gap-5 pb-1">
        {/* Fenêtre basse : le client et les dates défilent avec les lignes, sinon il ne reste la place que d'un article. */}
        <div ref={formRef} className="panel flex min-w-0 flex-1 flex-col overflow-hidden [@media(max-height:719px)]:overflow-y-auto [@media(max-height:719px)]:overscroll-contain [@media(max-height:719px)]:scroll-pb-[132px]">
          {header}
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-[22px] pb-5 [@media(max-height:719px)]:flex-[1_0_auto] [@media(max-height:719px)]:overflow-visible">{children}</div>
          <div className="shrink-0 [@media(max-height:719px)]:sticky [@media(max-height:719px)]:bottom-0 [@media(max-height:719px)]:z-10">{footer}</div>
        </div>
        {stage}
      </div>
    </div>
  );
}

/** Sous le titre : le numéro, puis si la saisie est à l'abri ou non. */
export function DraftStatus({ number, isDirty, savedLabel }: { number: React.ReactNode; isDirty: boolean; /** « Brouillon enregistré » ; absent tant que le document n'existe pas. */ savedLabel?: string }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3.5 gap-y-0.5">
      {isDirty ? (
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="size-2 rounded-full bg-ambre" /> Pas encore enregistré
        </span>
      ) : (
        savedLabel && (
          <span className="inline-flex items-center gap-1.5">
            <CircleCheck aria-hidden="true" className="size-4 text-turquoise-ink" /> {savedLabel}
          </span>
        )
      )}
      <span className="tabular-nums">{number}</span>
    </span>
  );
}

/** Objet du document, écrit directement en tête des lignes. */
export function SubjectField({ value, onChange, placeholder, label, disabled }: { value: string; onChange: (value: string) => void; placeholder: string; label: string; disabled: boolean }) {
  return (
    <label className="group -mx-[22px] mb-3.5 flex shrink-0 cursor-text items-center gap-3 border-b border-border px-[22px] transition-colors focus-within:bg-surface-hover hover:bg-surface-hover has-disabled:cursor-default has-disabled:hover:bg-transparent">
      <PenLine aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-focus-within:text-primary" />
      <span className="sr-only">{label}</span>
      <input
        id="document-subject"
        type="text"
        autoComplete="off"
        maxLength={255}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className="h-12 min-w-0 flex-1 bg-transparent text-sm font-medium outline-none placeholder:font-normal placeholder:text-muted-foreground"
      />
    </label>
  );
}

/** Notes et conditions imprimées au bas du document. */
export function NotesField({ value, onChange, placeholder, disabled }: { value: string; onChange: (value: string) => void; placeholder: string; disabled: boolean }) {
  return (
    <div className="mt-auto shrink-0 pt-7">
      <label htmlFor="document-notes" className="block pb-2 text-sm font-semibold">Notes et conditions</label>
      <Textarea
        id="document-notes"
        maxLength={5000}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="min-h-[76px] resize-none"
        disabled={disabled}
      />
    </div>
  );
}
