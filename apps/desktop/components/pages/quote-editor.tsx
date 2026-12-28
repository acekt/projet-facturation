"use client";

import * as React from "react";
import { describeActionError, toUserMessage } from "@/lib/utils/action-error";
import { focusFirstInvalid } from "@/components/features/common/FieldRow";
import { motion } from "framer-motion";
import { useStore, type DraftItem, type Quote, type Client, type Service } from "@/lib/store";
import { useShallow } from "zustand/react/shallow";
import { toast } from "sonner";
import { FullScreenDocumentViewer } from "@/components/fullscreen-document-viewer";
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal";
import { computeTotals } from "@/lib/math-logic";
import { formatCurrency, formatDate, getLocalTodayIso } from "@/lib/utils";
import {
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
import { addDaysIso, DEFAULT_DOCUMENT_DELAY_DAYS, toIsoDay } from "@/lib/utils/iso-date";
import { UnsavedChangesDialog } from "@/components/features/common/UnsavedChangesDialog";
import { getQuoteById, createQuote, updateQuote, getQuotes, getProvisionalQuoteNumber } from "@/app/actions/quote.actions";
import { QuoteEditorHeader } from "@/components/editor/QuoteEditorHeader";
import { DocumentCommercialHeader } from "@/components/editor/DocumentCommercialHeader";
import { QuoteNotesCard } from "@/components/editor/QuoteNotesCard";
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
  const [initialTaxFlags] = React.useState(() =>
    storedTaxFlags(
      editingId ? useStore.getState().quotes.find((q) => q.id === editingId) : null,
      useStore.getState().settings
    )
  );
  const [applyCss, setApplyCss] = React.useState<boolean>(initialTaxFlags.css);
  const [applyTps, setApplyTps] = React.useState<boolean>(initialTaxFlags.tps);
  const [applyTva, setApplyTva] = React.useState<boolean>(initialTaxFlags.tva);
  const applyTaxFlags = React.useCallback((flags: { css: boolean; tps: boolean; tva: boolean }) => {
    setApplyCss(flags.css);
    setApplyTps(flags.tps);
    setApplyTva(flags.tva);
  }, []);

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
      applyTaxFlags(defaultTaxFlags(useStore.getState().settings));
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
  }, [isNew, editingId, clearQuoteDraft, applyTaxFlags]);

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
      applyTaxFlags(storedTaxFlags(cachedQuote, useStore.getState().settings));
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
        applyTaxFlags(storedTaxFlags(data, useStore.getState().settings));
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
  }, [editingId, applyTaxFlags]);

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
    setItems((prev) => (prev.length > 1 ? prev.filter((item) => item.id !== id) : prev));
  };

  const taxRates = editorTaxRates(settings);

  const { subtotal, netHT, cssAmount, taxBase, tpsAmount, tvaAmount, total } = computeTotals(
    items.map((item) => ({ quantity: Number(item.quantity) || 0, unitPrice: Number(item.unitPrice) || 0 })),
    discount,
    {
      ...taxRates,
      applyCss,
      applyTps,
      applyTva,
    }
  );

  // Après un enregistrement refusé, chaque problème s'affiche à l'endroit concerné et disparaît une fois corrigé.
  const [showErrors, setShowErrors] = React.useState(false);
  const formRef = React.useRef<HTMLDivElement>(null);
  const errors = documentDraftErrors(
    "devis",
    { client: selectedClient, date: quoteDate || "", secondaryDate: validUntil || "", items, discount, subtotal },
    services
  );
  const shown = showErrors ? errors : null;

  const handleSave = async (targetStatus: Quote["status"] = "EN_ATTENTE") => {
    if (isSubmitting || submitLockRef.current) return;

    if (isConverted) {
      toast.error("Ce devis est déjà converti en facture : il ne peut plus être modifié.");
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
        applyCss,
        applyTps,
        applyTva,
      };

      const response = editingId
        ? await updateQuote(editingId, payload)
        : await createQuote(payload);

      if (!response.success) throw new Error(describeActionError(response, "Le devis n'a pas pu être enregistré."));
      setIsDirty(false);
      // Après l'enregistrement seulement : l'avertissement s'affichait aussi quand le devis était refusé.
      if (shortages.length > 0 && String(targetStatus).toLowerCase() !== "draft") {
        toast.warning(
          `Stock insuffisant : ${shortages.map((s) => `${s.name} (${s.requested} demandé(s), ${s.available} en stock)`).join(", ")}. Réapprovisionnez avant de convertir le devis en facture.`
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
        subtotal: Number.isFinite(subtotal) ? subtotal : 0,
        discount: Number.isFinite(discount) ? discount : 0,
        taxBase: Number.isFinite(taxBase) ? taxBase : 0,
        tpsAmount: Number.isFinite(tpsAmount) ? tpsAmount : 0,
        tvaAmount: Number.isFinite(tvaAmount) ? tvaAmount : 0,
        cssAmount: Number.isFinite(cssAmount) ? cssAmount : 0,
        total: Number.isFinite(total) ? total : 0,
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

  useKeyboardShortcuts({
    onSave: () => {
      if (!isConverted) void handleSave("EN_ATTENTE");
    },
    onEscape: handleBackSafe,
    enabled: !previewOpen && !showSuccessModal && !isSubmitting,
  });

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col h-full overflow-hidden">
      {/* Zone Haute Fixe : En-tête */}
      <div className="shrink-0 pb-4 border-b border-border bg-background z-10">
        <QuoteEditorHeader
          editingId={editingId}
          status={status}
          docNumber={documentNumber ?? "…"}
          onBackSafe={handleBackSafe}
        />
      </div>

      {/* Zone Corps Défilable */}
      <div ref={formRef} className="flex-1 overflow-y-auto min-h-0 pt-4 pr-4 pb-8 space-y-6">
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 space-y-6">
            <DocumentCommercialHeader
              type="devis"
              client={selectedClient}
              onSelectClient={(c) => updateDraft("selectedClient", c)}
              clients={clients}
              docDate={quoteDate || ""}
              onDocDateChange={(d) => updateDraft("quoteDate", d)}
              secondaryDate={validUntil || ""}
              onSecondaryDateChange={(d) => updateDraft("validUntil", d)}
              secondaryDateLabel="Date de validité"
              secondaryDateHint={validUntil ? undefined : "Sans date, le devis n'expire pas"}
              subject={subject || ""}
              onSubjectChange={(s) => updateDraft("subject", s)}
              disabled={isLocked}
              clientError={shown?.client}
              dateError={shown?.date}
              secondaryDateError={shown?.secondaryDate}
            />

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

            <QuoteNotesCard
              notes={notes || ""}
              onChange={(val) => updateDraft("notes", val)}
              disabled={isLocked}
            />
          </div>

          <div className="space-y-6 sticky top-6">
            <FiscalSummaryCard
              subtotal={subtotal}
              discount={discount}
              onDiscountChange={(d) => updateDraft("discount", d)}
              netHT={netHT}
              cssAmount={cssAmount}
              taxBase={taxBase}
              tpsAmount={tpsAmount}
              tvaAmount={tvaAmount}
              total={total}
              {...taxRates}
              applyCss={applyCss}
              onApplyCssChange={(checked) => { markEdited(); setApplyCss(checked); }}
              applyTps={applyTps}
              onApplyTpsChange={(checked) => { markEdited(); setApplyTps(checked); }}
              applyTva={applyTva}
              onApplyTvaChange={(checked) => { markEdited(); setApplyTva(checked); }}
              isSubmitting={isLocked}
              isSaving={isSubmitting}
              canPreview={!!selectedClient}
              onPreview={() => setPreviewOpen(true)}
              onSave={() => handleSave("EN_ATTENTE")}
              saveKind="save"
              saveLabel={isConverted ? "Devis converti (lecture seule)" : "Enregistrer le devis (Ctrl+S)"}
              onSaveDraft={isNew || String(status).toLowerCase() === "draft" ? () => handleSave("draft" as Quote["status"]) : undefined}
            />
          </div>
        </div>
      </div>

      {previewOpen && selectedClient && (
        <FullScreenDocumentViewer
          type="devis"
          title={successModalData ? `Devis ${successModalData.number}` : `Aperçu du devis ${documentNumber ?? ""}`.trim()}
          onClose={() => {
            setPreviewOpen(false);
            if (successModalData) onBack();
          }}
          data={successModalData ? (successModalData as any) : {
            id: editingId || "draft",
            number: documentNumber ?? "à attribuer",
            clientId: selectedClient.id,
            clientName: selectedClient.name,
            clientEmail: selectedClient.email,
            date: quoteDate,
            validUntil,
            subject,
            items: items as DraftItem[],
            subtotal,
            discount,
            taxBase,
            tpsAmount,
            tvaAmount,
            cssAmount,
            total,
            notes,
            status: isNew ? "draft" : status,
            createdAt: new Date().toISOString(),
          } as unknown as Quote}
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
          { label: "Numéro de devis", value: <span className="font-mono font-bold text-foreground">{successModalData?.number || "—"}</span> },
          { label: "Client", value: successModalData?.clientName || selectedClient?.name || "—" },
          { label: "Date d'émission", value: formatDate(successModalData?.date || quoteDate) },
          { label: "Valable jusqu'au", value: formatDate(successModalData ? successModalData.validUntil : validUntil) },
          { label: "Total TTC", value: formatCurrency(successModalData?.total || total), isAmount: true },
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
    </motion.div>
  );
}
