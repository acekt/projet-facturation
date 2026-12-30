"use client";

import * as React from "react";
import { describeActionError, toUserMessage } from "@/lib/utils/action-error";
import { focusFirstInvalid } from "@/components/features/common/FieldRow";
import { Check, Eye, Loader2 } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { useStore, type DraftItem, type Quote, type Client, type Service } from "@/lib/store";
import { useShallow } from "zustand/react/shallow";
import { toast } from "sonner";
import { FullScreenDocumentViewer } from "@/components/fullscreen-document-viewer";
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal";
import { computeTotals } from "@/lib/math-logic";
import { formatCurrency, formatDate, getLocalTodayIso } from "@/lib/utils";
import {
  currentDraftStep,
  defaultTaxFlags,
  documentDraftErrors,
  editorTaxRates,
  emptyDraftItem,
  hasDraftErrors,
  patchDraftItem,
  stockShortages,
  storedTaxFlags,
  toDraftClient,
  toDraftItems,
} from "@/lib/utils/document-draft";
import { plural } from "@/lib/utils/french";
import { addDaysIso, DEFAULT_DOCUMENT_DELAY_DAYS, toIsoDay } from "@/lib/utils/iso-date";
import { UnsavedChangesDialog } from "@/components/features/common/UnsavedChangesDialog";
import { getQuoteById, createQuote, updateQuote, getQuotes, getProvisionalQuoteNumber } from "@/app/actions/quote.actions";
import { DocumentCommercialHeader } from "@/components/editor/DocumentCommercialHeader";
import { DocumentEditorLayout, DraftStatus, NotesField, SubjectField } from "@/components/editor/DocumentEditorLayout";
import { DocumentStage } from "@/components/editor/DocumentStage";
import { EditorItemsTable } from "@/components/editor/EditorItemsTable";
import { FiscalSummaryCard } from "@/components/editor/FiscalSummaryCard";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type { QuoteCreateRequest } from "@/lib/types/api";
import type { CopilotDraftPrefill } from "@/app/actions/ai-copilot.actions";

interface CopilotQuoteWindow extends Window {
  __facturierCopilotQuotePrefill?: CopilotDraftPrefill;
}

interface QuoteEditorProps {
  onBack: () => void;
  editingId?: string | null;
}

export function QuoteEditor({ onBack, editingId }: QuoteEditorProps) {
  const { clients, settings, quotes, setQuotes, services, clearQuoteDraft } = useStore(
    useShallow((state) => ({
      clients: state.clients,
      settings: state.settings,
      quotes: state.quotes,
      setQuotes: state.setQuotes,
      services: state.services,
      clearQuoteDraft: state.clearQuoteDraft,
    }))
  );

  const isNew = !editingId;

  const [localDraft, setLocalDraft] = React.useState(() => {
    const todayStr = getLocalTodayIso();

    if (editingId) {
      const storeState = useStore.getState();
      const existingQuote = storeState.quotes.find((q) => q.id === editingId);
      if (existingQuote) {
        return {
          selectedClient: toDraftClient(storeState.clients, existingQuote) as Client | null,
          items: toDraftItems(existingQuote.items),
          quoteDate: toIsoDay(existingQuote.date, todayStr),
          discount: Math.round(Number(existingQuote.discount) || 0),
          notes: existingQuote.notes || "",
          subject: existingQuote.subject || "",
          validUntil: toIsoDay(existingQuote.validUntil),
          status: (existingQuote.status || "EN_ATTENTE") as Quote["status"],
        };
      }
    }

    return {
      selectedClient: null as Client | null,
      items: [emptyDraftItem()],
      quoteDate: todayStr,
      discount: 0,
      notes: settings.mentionsLegales || "",
      subject: "",
      validUntil: addDaysIso(todayStr, DEFAULT_DOCUMENT_DELAY_DAYS),
      status: "EN_ATTENTE" as Quote["status"],
    };
  });

  const { selectedClient, items, quoteDate, discount, notes, subject, validUntil, status } = localDraft;
  const isConverted = status === "CONVERTI";

  const hasUserEditedRef = React.useRef(false);
  // Saisie non enregistrée, en création comme en modification (ADR-0106).
  const [isDirty, setIsDirty] = React.useState(false);
  const markEdited = React.useCallback(() => {
    hasUserEditedRef.current = true;
    setIsDirty(true);
  }, []);

  const updateDraft = React.useCallback(<K extends keyof typeof localDraft>(field: K, val: (typeof localDraft)[K]) => {
    markEdited();
    setLocalDraft((prev) => ({ ...prev, [field]: val }));
  }, [markEdited]);

  const setItems = React.useCallback((newItems: DraftItem[] | ((prev: DraftItem[]) => DraftItem[])) => {
    markEdited();
    setLocalDraft((prev) => ({
      ...prev,
      items: typeof newItems === "function" ? newItems(prev.items) : newItems,
    }));
  }, [markEdited]);

  const unsavedGuard = useUnsavedChangesGuard({ isDirty });

  const handleBackSafe = () => {
    unsavedGuard.guardNavigation(onBack);
  };

  // Mission 09, lot 5 : « Enregistrer Brouillon » crée un vrai brouillon de devis sur le serveur (statut « draft »).
  // Il n'est plus gardé seulement sur le poste, où il était perdu à la réouverture de l'éditeur.

  const initialMentionsLegales = React.useRef(settings.mentionsLegales);

  // Numéro prévisionnel donné par le serveur (même calcul qu'à l'enregistrement : devis supprimés compris, année en
  // cours). Le calcul local annonçait un numéro déjà pris quand un devis avait été supprimé.
  const [serverNextNumber, setServerNextNumber] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (editingId) return;
    let cancelled = false;
    getProvisionalQuoteNumber()
      .then((res) => { if (!cancelled) setServerNextNumber(res?.success && res.data ? res.data : null); })
      .catch(() => { if (!cancelled) setServerNextNumber(null); });
    return () => { cancelled = true; };
  }, [editingId, quotes.length]);

  const documentNumber = editingId ? quotes.find((q) => q.id === editingId)?.number || null : serverNextNumber;

  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [successModalData, setSuccessModalData] = React.useState<any>(null);
  const [showSuccessModal, setShowSuccessModal] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const submitLockRef = React.useRef(false);
  const [taxes, setTaxes] = React.useState(() =>
    storedTaxFlags(
      editingId ? useStore.getState().quotes.find((q) => q.id === editingId) : null,
      useStore.getState().settings
    )
  );

  React.useEffect(() => {
    const blankDraft = {
      selectedClient: null,
      items: [emptyDraftItem()],
      quoteDate: getLocalTodayIso(),
      discount: 0,
      notes: initialMentionsLegales.current || "",
      subject: "",
      validUntil: addDaysIso(getLocalTodayIso(), DEFAULT_DOCUMENT_DELAY_DAYS),
      status: "EN_ATTENTE" as Quote["status"],
    };

    const applyCopilotPrefill = (prefill: CopilotDraftPrefill) => {
      setLocalDraft({
        ...blankDraft,
        selectedClient: prefill.selectedClient
          ? {
              id: prefill.selectedClient.id,
              name: prefill.selectedClient.name,
              email: prefill.selectedClient.email || null,
              phone: prefill.selectedClient.phone || "",
              address: prefill.selectedClient.address || "",
              nif: prefill.selectedClient.nif || undefined,
              rccm: prefill.selectedClient.rccm || undefined,
            }
          : null,
        items: toDraftItems(prefill.items),
        subject: prefill.subject || blankDraft.subject,
      });
      setIsDirty(true);
    };

    const win = typeof window !== "undefined" ? (window as CopilotQuoteWindow) : null;
    let clearPrefillTimer: ReturnType<typeof setTimeout> | null = null;

    if (isNew) {
      clearQuoteDraft();
      const pendingPrefill = win?.__facturierCopilotQuotePrefill;
      if (pendingPrefill && pendingPrefill.kind === "quote") {
        applyCopilotPrefill(pendingPrefill);
        clearPrefillTimer = setTimeout(() => {
          if (win) delete win.__facturierCopilotQuotePrefill;
        }, 300);
      } else {
        setLocalDraft(blankDraft);
      }
      setTaxes(defaultTaxFlags(useStore.getState().settings));
      setSuccessModalData(null);
      setShowSuccessModal(false);
      setPreviewOpen(false);
    }

    return () => {
      if (clearPrefillTimer) clearTimeout(clearPrefillTimer);
      if (isNew) {
        clearQuoteDraft();
        setLocalDraft(blankDraft);
      }
    };
  }, [isNew, editingId, clearQuoteDraft]);

  const onBackRef = React.useRef(onBack);
  onBackRef.current = onBack;
  const loadedQuoteIdRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!editingId) {
      loadedQuoteIdRef.current = null;
      hasUserEditedRef.current = false;
      return;
    }

    let isMounted = true;
    // Hydrate tax toggles immediately from cached store quote if already available
    const cachedQuote = useStore.getState().quotes.find((q) => q.id === editingId);
    if (cachedQuote && !hasUserEditedRef.current) {
      setTaxes(storedTaxFlags(cachedQuote, useStore.getState().settings));
    }

    if (loadedQuoteIdRef.current === editingId) return;

    const fetchQuote = async () => {
      try {
        const response = await getQuoteById(editingId);
        if (!isMounted) return;
        if (!response.success || !response.data) {
          toast.error(toUserMessage(response.error, "Ce devis est introuvable ou a été supprimé."));
          onBackRef.current();
          return;
        }

        loadedQuoteIdRef.current = editingId;
        if (hasUserEditedRef.current) return;

        const data = response.data;
        setLocalDraft({
          selectedClient: toDraftClient(useStore.getState().clients, data),
          items: toDraftItems(data.items),
          quoteDate: toIsoDay(data.date),
          validUntil: toIsoDay(data.validUntil),
          subject: data.subject || "",
          discount: Math.round(Number(data.discount) || 0),
          notes: data.notes || "",
          status: data.status,
        });
        setTaxes(storedTaxFlags(data, useStore.getState().settings));
      } catch {
        if (isMounted && !useStore.getState().quotes.some((q) => q.id === editingId)) {
          toast.error("Le devis n'a pas pu être chargé.");
          onBackRef.current();
        }
      }
    };

    fetchQuote();

    return () => {
      isMounted = false;
    };
  }, [editingId]);

  React.useEffect(() => {
    if (!editingId) return;
    setLocalDraft((prev) => {
      if (!prev.selectedClient) return prev;
      const matched = clients.find((c) => c.id === prev.selectedClient!.id);
      if (!matched) return prev;
      if (
        prev.selectedClient.phone === matched.phone &&
        prev.selectedClient.address === matched.address &&
        prev.selectedClient.nif === matched.nif &&
        prev.selectedClient.rccm === matched.rccm &&
        prev.selectedClient.email === matched.email &&
        prev.selectedClient.name === matched.name
      ) {
        return prev;
      }
      return { ...prev, selectedClient: matched };
    });
  }, [editingId, clients]);

  const updateItem = (itemId: string, field: keyof DraftItem, value: string | number) => {
    setItems((prev) => prev.map((item) => (item.id === itemId ? patchDraftItem(item, field, value, services) : item)));
  };

  const addItem = (service?: Service) => {
    // Une ligne qu'on vient d'ajouter n'est pas encore une erreur.
    setShowErrors(false);
    setItems((prev) => [
      ...prev,
      service
        ? toDraftItems([
            { serviceId: service.id, description: service.name, quantity: 1, unitPrice: service.unitPrice, total: service.unitPrice },
          ])[0]
        : emptyDraftItem(),
    ]);
  };

  const removeItem = (id: string) => {
    // Un document garde toujours une ligne : la dernière retirée laisse une ligne vide à remplir.
    setItems((prev) => (prev.length > 1 ? prev.filter((item) => item.id !== id) : [emptyDraftItem()]));
  };

  const taxRates = editorTaxRates(settings);

  const totals = computeTotals(
    items.map((item) => ({ quantity: Number(item.quantity) || 0, unitPrice: Number(item.unitPrice) || 0 })),
    discount,
    { ...taxRates, applyCss: taxes.css, applyTps: taxes.tps, applyTva: taxes.tva }
  );

  // Après un enregistrement refusé, chaque problème s'affiche à l'endroit concerné et disparaît une fois corrigé.
  const [showErrors, setShowErrors] = React.useState(false);
  const formRef = React.useRef<HTMLDivElement>(null);
  const errors = documentDraftErrors(
    "devis",
    { client: selectedClient, date: quoteDate || "", secondaryDate: validUntil || "", items, discount, subtotal: totals.subtotal },
    services
  );
  const shown = showErrors ? errors : null;

  const handleSave = async (targetStatus: Quote["status"] = "EN_ATTENTE") => {
    if (isSubmitting || submitLockRef.current) return;

    if (isConverted) {
      toast.error("Ce devis est déjà converti en facture\u00a0: il ne peut plus être modifié.");
      return;
    }

    if (hasDraftErrors(errors) || !selectedClient) {
      setShowErrors(true);
      focusFirstInvalid(formRef.current);
      return;
    }

    const shortages = stockShortages(items, services);

    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      const payload: QuoteCreateRequest = {
        clientId: selectedClient.id,
        clientName: selectedClient.name,
        clientEmail: selectedClient.email || null,
        date: quoteDate,
        items: items.map((it) => ({
          id: it.id,
          serviceId: it.serviceId || null,
          description: it.description.trim(),
          quantity: Number(it.quantity) || 1,
          unitPrice: Math.max(0, Math.round(Number(it.unitPrice) || 0)),
        })),
        notes: notes?.trim() || undefined,
        subject: subject?.trim() || undefined,
        validUntil: validUntil && validUntil.trim() !== "" ? validUntil.trim() : null,
        discount: Math.max(0, Math.round(Number(discount) || 0)),
        status: String(targetStatus).toLowerCase() === "draft" ? "draft" : "EN_ATTENTE",
        applyCss: taxes.css,
        applyTps: taxes.tps,
        applyTva: taxes.tva,
      };

      const response = editingId
        ? await updateQuote(editingId, payload)
        : await createQuote(payload);

      if (!response.success) throw new Error(describeActionError(response, "Le devis n'a pas pu être enregistré."));
      setIsDirty(false);
      // Après l'enregistrement seulement : l'avertissement s'affichait aussi quand le devis était refusé.
      if (shortages.length > 0 && String(targetStatus).toLowerCase() !== "draft") {
        toast.warning(
          `Stock insuffisant\u00a0: ${shortages.map((s) => `${s.name} (${s.requested} demandé${plural(s.requested)}, ${s.available} en stock)`).join(", ")}. Réapprovisionnez avant de convertir le devis en facture.`
        );
      }

      const createdSnapshot = {
        id: response.data?.id || editingId || crypto.randomUUID(),
        number: (response.data as any)?.number || documentNumber || "",
        clientId: selectedClient.id,
        clientName: selectedClient.name,
        clientEmail: selectedClient.email || null,
        client: {
          id: selectedClient.id,
          name: selectedClient.name,
          address: selectedClient.address || "",
          phone: selectedClient.phone || "",
          email: selectedClient.email || "",
          nif: selectedClient.nif || "",
          rccm: selectedClient.rccm || "",
        },
        date: quoteDate,
        validUntil: validUntil && validUntil.trim() !== "" ? validUntil.trim() : null,
        subject: subject || "",
        items: items.map((it) => {
          const q = Number(it.quantity) || 1;
          const p = Math.round(Number(it.unitPrice) || 0);
          return {
            id: it.id || crypto.randomUUID(),
            serviceId: it.serviceId || null,
            description: it.description || "",
            quantity: q,
            unitPrice: p,
            total: Math.round(q * p),
          };
        }),
        ...totals,
        discount,
        notes: notes || "",
        status: "EN_ATTENTE" as Quote["status"],
        createdAt: new Date().toISOString(),
      };

      const newQuotes = await getQuotes();
      let savedQuote: Quote | undefined;
      if (newQuotes.success && newQuotes.data) {
        setQuotes(newQuotes.data);
        savedQuote = newQuotes.data.find((q) => q.id === createdSnapshot.id);
      }
      clearQuoteDraft();
      if (String(targetStatus).toLowerCase() === "draft") {
        toast.success(`Brouillon enregistré (${createdSnapshot.number}). Enregistrez-le comme devis pour pouvoir l'envoyer ou le convertir.`);
        onBackRef.current();
      } else if (!editingId) {
        // Le document tel qu'enregistré par le serveur fait foi ; la saisie ne sert qu'à compléter la fiche client.
        setSuccessModalData(savedQuote ? { ...createdSnapshot, ...savedQuote, client: createdSnapshot.client } : createdSnapshot);
        setShowSuccessModal(true);
      } else {
        toast.success("Devis mis à jour.");
        onBackRef.current();
      }
    } catch (error) {
      console.error("[QuoteEditor] handleSave error:", error);
      toast.error(error instanceof Error ? error.message : "Le devis n'a pas pu être enregistré.");
    } finally {
      setIsSubmitting(false);
      submitLockRef.current = false;
    }
  };


  const isLocked = isSubmitting || isConverted;
  const isDraftQuote = String(status).toLowerCase() === "draft";

  useKeyboardShortcuts({
    onSave: () => {
      if (!isConverted) void handleSave("EN_ATTENTE");
    },
    onEscape: handleBackSafe,
    enabled: !previewOpen && !showSuccessModal && !isSubmitting,
  });

  const draftDocument = {
    id: editingId || "draft",
    number: documentNumber ?? "à attribuer",
    clientId: selectedClient?.id ?? "",
    clientName: selectedClient?.name ?? "",
    clientEmail: selectedClient?.email ?? null,
    date: quoteDate,
    validUntil,
    subject,
    items: items.filter((item) => item.description?.trim()),
    ...totals,
    discount,
    notes,
    status: isNew ? "draft" : status,
    createdAt: quoteDate,
  } as unknown as Quote;

  return (
    <>
      <DocumentEditorLayout
        title={isConverted ? "Devis converti (lecture seule)" : editingId ? "Modifier le devis" : "Nouveau devis"}
        status={
          isConverted ? (
            "Ce devis a donné lieu à une facture\u00a0: il ne se modifie plus."
          ) : (
            <DraftStatus
              isDirty={isDirty}
              savedLabel={editingId ? (isDraftQuote ? "Brouillon enregistré" : "Devis enregistré") : undefined}
              number={editingId ? `N° ${documentNumber ?? "…"}` : `Numéro prévu\u00a0: ${documentNumber ?? "…"}`}
            />
          )
        }
        onBack={handleBackSafe}
        backLabel="Retour aux devis"
        steps={
          isConverted
            ? undefined
            : {
                current: currentDraftStep(errors),
                finalLabel: "Enregistrer",
                onFinal: () => formRef.current?.querySelector<HTMLElement>("#document-save")?.focus(),
              }
        }
        formRef={formRef}
        header={
          <DocumentCommercialHeader
            type="devis"
            client={selectedClient}
            onSelectClient={(c) => updateDraft("selectedClient", c)}
            clients={clients}
            docDate={quoteDate || ""}
            onDocDateChange={(d) => updateDraft("quoteDate", d)}
            secondaryDate={validUntil || ""}
            onSecondaryDateChange={(d) => updateDraft("validUntil", d)}
            disabled={isLocked}
            clientError={shown?.client}
            dateError={shown?.date}
            secondaryDateError={shown?.secondaryDate}
          />
        }
        footer={
          <FiscalSummaryCard
            documentType="devis"
            totals={totals}
            rates={taxRates}
            taxes={taxes}
            onTaxesChange={(next) => { markEdited(); setTaxes(next); }}
            discount={discount}
            onDiscountChange={(d) => updateDraft("discount", d)}
            disabled={isLocked}
          >
            <Button type="button" variant="outline" className="@min-[810px]/editeur:hidden" onClick={() => setPreviewOpen(true)} disabled={!selectedClient || isSubmitting}>
              <Eye /> Aperçu
            </Button>
            {!isConverted && (
              <>
                {(isNew || isDraftQuote) && (
                  <Button type="button" variant="outline" onClick={() => handleSave("draft" as Quote["status"])} disabled={isLocked}>
                    Enregistrer le brouillon
                  </Button>
                )}
                <Button type="button" id="document-save" onClick={() => handleSave("EN_ATTENTE")} disabled={isLocked} title="Ctrl + S">
                  {isSubmitting ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <Check />}
                  {isSubmitting ? "Enregistrement…" : "Enregistrer le devis"}
                </Button>
              </>
            )}
          </FiscalSummaryCard>
        }
        stage={
          <DocumentStage
            type="devis"
            data={draftDocument}
            onExpand={() => setPreviewOpen(true)}
            expandHint={selectedClient ? undefined : "Sélectionnez d'abord un client"}
          />
        }
      >
        <SubjectField value={subject || ""} onChange={(s) => updateDraft("subject", s)} label="Objet du devis" placeholder="Saisir l'objet du devis" disabled={isLocked} />
        <div id="document-articles">
          <EditorItemsTable
            items={items}
            problems={shown?.lines}
            services={services}
            onUpdateItem={updateItem}
            onAddItem={addItem}
            onRemoveItem={removeItem}
            isSubmitting={isLocked}
            documentType="devis"
          />
        </div>
        <NotesField
          value={notes || ""}
          onChange={(val) => updateDraft("notes", val)}
          placeholder="Indiquez la durée de validité du devis, les conditions de règlement ou toute mention complémentaire"
          disabled={isLocked}
        />
      </DocumentEditorLayout>

      {previewOpen && selectedClient && (
        <FullScreenDocumentViewer
          type="devis"
          title={successModalData ? `Devis ${successModalData.number}` : `Aperçu du devis ${documentNumber ?? ""}`.trim()}
          onClose={() => {
            setPreviewOpen(false);
            if (successModalData) onBack();
          }}
          data={successModalData ? (successModalData as any) : draftDocument}
        />
      )}

      <CreationSuccessModal
        isOpen={showSuccessModal}
        onOpenChange={(open) => {
          setShowSuccessModal(open);
          if (!open) onBack();
        }}
        title="Devis enregistré"
        subtitle={`Le devis ${successModalData?.number || ""} est prêt à être envoyé au client.`}
        details={[
          { label: "Numéro de devis", value: successModalData?.number || "—" },
          { label: "Client", value: successModalData?.clientName || selectedClient?.name || "—" },
          { label: "Date d'émission", value: formatDate(successModalData?.date || quoteDate) },
          { label: "Valable jusqu'au", value: formatDate(successModalData ? successModalData.validUntil : validUntil) },
          { label: "Total TTC", value: formatCurrency(successModalData?.total || totals.total), isAmount: true },
        ]}
        onClose={() => {
          setShowSuccessModal(false);
          onBack();
        }}
        onPreview={() => {
          setShowSuccessModal(false);
          setPreviewOpen(true);
        }}
        previewLabel="Aperçu du devis"
      />

      <UnsavedChangesDialog {...unsavedGuard} subject="ce devis" />
    </>
  );
}
