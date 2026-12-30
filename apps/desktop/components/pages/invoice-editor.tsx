"use client";

import * as React from "react";
import { ArrowRight, Eye, Loader2 } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { useStore, type DraftItem, type Invoice, type Client, type Service } from "@/lib/store";
import { toast } from "sonner";
import { FullScreenDocumentViewer } from "@/components/fullscreen-document-viewer";
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal";
import { UnsavedChangesDialog } from "@/components/features/common/UnsavedChangesDialog";
import { computeTotals } from "@/lib/math-logic";
import { formatCurrency, formatDate, getLocalTodayIso } from "@/lib/utils";
import { focusFirstInvalid } from "@/components/features/common/FieldRow";
import { describeActionError } from "@/lib/utils/action-error";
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
import { isProvisionalInvoiceNumber } from "@/lib/utils/document-number";
import { plural } from "@/lib/utils/french";
import { toIsoDay } from "@/lib/utils/iso-date";
import { resolveDueDate } from "@/lib/utils/payment-terms";
import { getInvoiceById, createInvoice, updateInvoice, getInvoices, getProvisionalInvoiceNumber } from "@/app/actions/invoice.actions";
import { DocumentCommercialHeader } from "@/components/editor/DocumentCommercialHeader";
import { DocumentEditorLayout, DraftStatus, NotesField, SubjectField } from "@/components/editor/DocumentEditorLayout";
import { DocumentStage } from "@/components/editor/DocumentStage";
import { EditorItemsTable } from "@/components/editor/EditorItemsTable";
import { FiscalSummaryCard } from "@/components/editor/FiscalSummaryCard";
import { InvoiceReviewDialog } from "@/components/editor/InvoiceReviewDialog";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type { CopilotDraftPrefill } from "@/app/actions/ai-copilot.actions";

const SHORTAGE_TOAST = "facture-stock-insuffisant";

interface CopilotInvoiceWindow extends Window {
  __facturierCopilotInvoicePrefill?: CopilotDraftPrefill;
}

interface InvoiceEditorProps {
  onBack: () => void;
  editingId?: string | null;
}

export function InvoiceEditor({ onBack, editingId }: InvoiceEditorProps) {
  const clients = useStore((state) => state.clients);
  const settings = useStore((state) => state.settings);
  const invoices = useStore((state) => state.invoices);
  const setInvoices = useStore((state) => state.setInvoices);
  const services = useStore((state) => state.services);
  const clearInvoiceDraft = useStore((state) => state.clearInvoiceDraft);

  const isNew = !editingId;
  const initMentionsRef = React.useRef(settings.mentionsLegales);

  const [existingInvoiceStatus, setExistingInvoiceStatus] = React.useState<string | null>(() => {
    if (!editingId) return null;
    return useStore.getState().invoices.find((inv) => inv.id === editingId)?.status || null;
  });

  const isDraftRecord = !existingInvoiceStatus || ["draft", "DRAFT", "BROUILLON"].includes(existingInvoiceStatus);
  const isImmutableFinalized = Boolean(editingId && !isDraftRecord);

  const [localDraft, setLocalDraft] = React.useState(() => {
    const todayStr = getLocalTodayIso();

    if (editingId) {
      const storeState = useStore.getState();
      const existingInvoice = storeState.invoices.find((inv) => inv.id === editingId);
      if (existingInvoice) {
        return {
          selectedClient: toDraftClient(storeState.clients, existingInvoice) as Client | null,
          items: toDraftItems(existingInvoice.items),
          invoiceDate: toIsoDay(existingInvoice.date, todayStr),
          dueDate: toIsoDay(existingInvoice.dueDate),
          discount: Math.round(Number(existingInvoice.discount) || 0),
          notes: existingInvoice.notes || "",
          subject: existingInvoice.subject || "",
        };
      }
    }

    return {
      selectedClient: null as Client | null,
      items: [emptyDraftItem()],
      invoiceDate: todayStr,
      dueDate: "",
      discount: 0,
      notes: initMentionsRef.current || "",
      subject: "",
    };
  });

  const selectedClient = localDraft.selectedClient;
  const items = localDraft.items;
  const invoiceDate = localDraft.invoiceDate;
  const dueDate = localDraft.dueDate;
  const discount = localDraft.discount;
  const notes = localDraft.notes;
  const subject = localDraft.subject;

  const hasUserEditedRef = React.useRef(false);
  // Saisie non enregistrée, en création comme en modification d'un brouillon (ADR-0106).
  const [isDirty, setIsDirty] = React.useState(false);
  const markEdited = () => {
    hasUserEditedRef.current = true;
    setIsDirty(true);
  };

  const setSelectedClient = (client: Client) => {
    markEdited();
    setLocalDraft((prev) => ({ ...prev, selectedClient: client }));
  };
  const setDiscount = (val: number) => {
    markEdited();
    setLocalDraft((prev) => ({ ...prev, discount: val }));
  };
  const setNotes = (val: string) => {
    markEdited();
    setLocalDraft((prev) => ({ ...prev, notes: val }));
  };
  const setSubject = (val: string) => {
    markEdited();
    setLocalDraft((prev) => ({ ...prev, subject: val }));
  };
  const setInvoiceDate = (val: string) => {
    markEdited();
    setLocalDraft((prev) => ({ ...prev, invoiceDate: val }));
  };
  const setDueDate = (val: string) => {
    markEdited();
    setLocalDraft((prev) => ({ ...prev, dueDate: val }));
  };
  const setItems = (newItems: DraftItem[] | ((prev: DraftItem[]) => DraftItem[])) => {
    markEdited();
    setLocalDraft((prev) => ({
      ...prev,
      items: typeof newItems === "function" ? newItems(prev.items) : newItems,
    }));
  };

  const unsavedGuard = useUnsavedChangesGuard({ isDirty });

  const handleBackSafe = () => {
    unsavedGuard.guardNavigation(() => onBackRef.current());
  };

  // Mission 09, lot 3 : « Enregistrer Brouillon » crée un vrai brouillon sur le serveur (référence provisoire BRO-…,
  // aucun numéro définitif consommé). Il n'est plus seulement gardé dans le stockage du poste, où il était perdu
  // à la réouverture de l'éditeur.

  // ADR-0102 : le « N° prévisionnel » vient du serveur, qui applique le même calcul que l'émission (numéros
  // déjà pris sautés, factures supprimées comprises).
  // Une date qui serait refusée à l'émission (future, antérieure à la dernière facture, année close) est signalée sous
  // le champ dès maintenant, y compris à la reprise d'un ancien brouillon. La réponse ne vaut que pour sa date.
  const [numbering, setNumbering] = React.useState<{ date: string; number: string | null; error: string | null } | null>(null);
  React.useEffect(() => {
    if (isImmutableFinalized) return;
    let cancelled = false;
    const date = invoiceDate || "";
    getProvisionalInvoiceNumber(date || null, editingId || null)
      .then((res) => {
        if (cancelled) return;
        setNumbering({
          date,
          number: res?.success && res.data ? res.data : null,
          error: res?.success ? null : describeActionError(res, "Le numéro de la facture n'a pas pu être calculé."),
        });
      })
      .catch(() => { if (!cancelled) setNumbering(null); });
    return () => { cancelled = true; };
  }, [editingId, isImmutableFinalized, invoiceDate, invoices.length]);
  const currentNumbering = !isImmutableFinalized && numbering?.date === (invoiceDate || "") ? numbering : null;
  const serverNextNumber = currentNumbering?.number ?? null;
  const numberingError = currentNumbering?.error ?? null;

  // Seul le serveur connaît le prochain numéro : le calcul local ignorait les factures supprimées et annonçait un
  // numéro jamais attribué. Un brouillon ne porte qu'une référence interne (« BRO-… ») : on montre le numéro prévu.
  const storedNumber = editingId ? invoices.find((inv) => inv.id === editingId)?.number || null : null;
  const ownNumber = isProvisionalInvoiceNumber(storedNumber) ? null : storedNumber;
  const documentNumber = ownNumber ?? serverNextNumber;

  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [reviewOpen, setReviewOpen] = React.useState(false);
  const [successModalData, setSuccessModalData] = React.useState<any>(null);
  const [showSuccessModal, setShowSuccessModal] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const submitLockRef = React.useRef(false);

  const [taxes, setTaxes] = React.useState(() =>
    storedTaxFlags(
      editingId ? useStore.getState().invoices.find((inv) => inv.id === editingId) : null,
      useStore.getState().settings
    )
  );

  React.useEffect(() => {
    const blankDraft = {
      selectedClient: null,
      items: [emptyDraftItem()],
      invoiceDate: getLocalTodayIso(),
      dueDate: "",
      discount: 0,
      notes: initMentionsRef.current || "",
      subject: "",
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

    const win = typeof window !== "undefined" ? (window as CopilotInvoiceWindow) : null;
    let clearPrefillTimer: ReturnType<typeof setTimeout> | null = null;

    if (isNew) {
      clearInvoiceDraft();
      const pendingPrefill = win?.__facturierCopilotInvoicePrefill;
      if (pendingPrefill && pendingPrefill.kind === "invoice") {
        applyCopilotPrefill(pendingPrefill);
        clearPrefillTimer = setTimeout(() => {
          if (win) delete win.__facturierCopilotInvoicePrefill;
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
        clearInvoiceDraft();
        setLocalDraft(blankDraft);
      }
    };
  }, [isNew, editingId, clearInvoiceDraft]);

  const onBackRef = React.useRef(onBack);
  onBackRef.current = onBack;
  const loadedInvoiceIdRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!editingId) {
      loadedInvoiceIdRef.current = null;
      hasUserEditedRef.current = false;
      return;
    }

    let isMounted = true;
    const cachedInvoice = useStore.getState().invoices.find((inv) => inv.id === editingId);
    if (cachedInvoice && !hasUserEditedRef.current) {
      setExistingInvoiceStatus(cachedInvoice.status || null);
      setTaxes(storedTaxFlags(cachedInvoice, useStore.getState().settings));
    }

    if (loadedInvoiceIdRef.current === editingId) return;

    const fetchInvoice = async () => {
      try {
        const response = await getInvoiceById(editingId);
        if (!isMounted) return;
        if (!response.success || !response.data) {
          toast.error(describeActionError(response, "Cette facture est introuvable ou a été supprimée."));
          onBackRef.current();
          return;
        }

        loadedInvoiceIdRef.current = editingId;
        const data = response.data;
        setExistingInvoiceStatus(data.status || null);
        if (hasUserEditedRef.current) return;

        setLocalDraft({
          selectedClient: toDraftClient(useStore.getState().clients, data),
          items: toDraftItems(data.items),
          invoiceDate: toIsoDay(data.date),
          dueDate: toIsoDay(data.dueDate),
          discount: Math.round(Number(data.discount) || 0),
          notes: data.notes || "",
          subject: data.subject || "",
        });
        setTaxes(storedTaxFlags(data, useStore.getState().settings));
      } catch {
        if (isMounted && !useStore.getState().invoices.some((inv) => inv.id === editingId)) {
          toast.error("La facture n'a pas pu être chargée.");
          onBackRef.current();
        }
      }
    };

    fetchInvoice();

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
  const effectiveDueDate = resolveDueDate(invoiceDate, dueDate, settings.mentionsLegales);

  const totals = computeTotals(
    items.map((item) => ({ quantity: Number(item.quantity) || 0, unitPrice: Number(item.unitPrice) || 0 })),
    discount,
    { ...taxRates, applyCss: taxes.css, applyTps: taxes.tps, applyTva: taxes.tva }
  );

  // Après un enregistrement refusé, chaque problème s'affiche à l'endroit concerné et disparaît une fois corrigé.
  const [showErrors, setShowErrors] = React.useState(false);
  const formRef = React.useRef<HTMLDivElement>(null);
  const errors = documentDraftErrors(
    "facture",
    { client: selectedClient, date: invoiceDate || "", secondaryDate: dueDate || "", items, discount, subtotal: totals.subtotal },
    services
  );
  const shown = showErrors ? errors : null;

  /** Le stock ne suffit pas : l'émission est impossible, on le dit. */
  const warnShortage = () => {
    const shortage = stockShortages(items, services)[0];
    if (shortage) {
      toast.error(
        `Stock insuffisant pour «\u00a0${shortage.name}\u00a0»\u00a0: ${shortage.requested} demandé${plural(shortage.requested)}, ${shortage.available} en stock. Enregistrez un brouillon ou réapprovisionnez l'article.`,
        { id: SHORTAGE_TOAST }
      );
    } else {
      // Corrigé : le message ne doit pas rester devant le bouton « Émettre la facture ».
      toast.dismiss(SHORTAGE_TOAST);
    }
    return Boolean(shortage);
  };

  /** `true` si la facture est enregistrée. */
  const handleSave = async (status: Invoice["status"] = "UNPAID"): Promise<boolean> => {
    if (isSubmitting || submitLockRef.current) return false;

    if (hasDraftErrors(errors) || !selectedClient) {
      setShowErrors(true);
      focusFirstInvalid(formRef.current);
      return false;
    }

    const isDraft = ["draft", "DRAFT", "BROUILLON"].includes(String(status));
    if (!isDraft && warnShortage()) return false;

    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      if (isImmutableFinalized) {
        throw new Error("Une facture générée est strictement immuable et ne peut pas être modifiée.");
      }

      const payload = {
        clientId: selectedClient.id,
        clientName: selectedClient.name,
        clientEmail: selectedClient.email && selectedClient.email.trim() !== "" ? selectedClient.email.trim() : null,
        date: invoiceDate,
        dueDate: effectiveDueDate,
        items: items.map((it) => ({
          ...it,
          serviceId: it.serviceId || null,
        })),
        notes,
        subject: subject || undefined,
        discount,
        status,
        applyCss: taxes.css,
        applyTps: taxes.tps,
        applyTva: taxes.tva,
      };

      const response = editingId
        ? await updateInvoice(editingId, payload as any)
        : await createInvoice(payload as any);
      if (!response?.success) throw new Error(describeActionError(response, "La facture n'a pas pu être enregistrée."));
      setIsDirty(false);

      const createdSnapshot = {
        id: response.data?.id || editingId || crypto.randomUUID(),
        number: response.data?.number || documentNumber || "",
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
        date: invoiceDate,
        dueDate: effectiveDueDate,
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
        status: (status || "UNPAID") as Invoice["status"],
        payments: [],
        createdAt: new Date().toISOString(),
      };

      const newInvoices = await getInvoices();
      let savedInvoice: Invoice | undefined;
      if (newInvoices.success && newInvoices.data) {
        setInvoices(newInvoices.data);
        savedInvoice = newInvoices.data.find((inv) => inv.id === createdSnapshot.id);
      }
      void useStore.getState().refreshStockData(true);
      useStore.getState().invalidateLedgerCache();
      clearInvoiceDraft();

      if (isDraft) {
        toast.success(
          editingId ? "Brouillon mis à jour." : "Brouillon enregistré. La facture recevra son numéro à l'émission."
        );
        onBackRef.current();
      } else {
        // Le document tel qu'enregistré par le serveur fait foi ; la saisie ne sert qu'à compléter la fiche client.
        setSuccessModalData(savedInvoice ? { ...createdSnapshot, ...savedInvoice, client: createdSnapshot.client } : createdSnapshot);
        setShowSuccessModal(true);
      }
      return true;
    } catch (error) {
      console.error("[InvoiceEditor] handleSave error:", error);
      toast.error(error instanceof Error ? error.message : "La facture n'a pas pu être enregistrée.");
      return false;
    } finally {
      setIsSubmitting(false);
      submitLockRef.current = false;
    }
  };


  /** Contrôles, puis relecture : une facture n'est jamais émise d'un seul clic depuis la saisie. */
  const openReview = () => {
    if (isSubmitting || isImmutableFinalized) return;
    if (hasDraftErrors(errors)) {
      setShowErrors(true);
      focusFirstInvalid(formRef.current);
      return;
    }
    if (!warnShortage()) setReviewOpen(true);
  };

  const isLocked = isSubmitting || isImmutableFinalized;

  useKeyboardShortcuts({
    onSave: openReview,
    onEscape: handleBackSafe,
    enabled: !previewOpen && !showSuccessModal && !isSubmitting,
  });

  const draftDocument = {
    id: editingId || "draft",
    number: documentNumber ?? "à attribuer",
    clientId: selectedClient?.id ?? "",
    clientName: selectedClient?.name ?? "",
    clientEmail: selectedClient?.email ?? null,
    date: invoiceDate,
    dueDate: effectiveDueDate,
    subject,
    items: items.filter((item) => item.description?.trim()),
    ...totals,
    discount,
    notes,
    status: (existingInvoiceStatus || "draft") as Invoice["status"],
    payments: [],
    createdAt: invoiceDate,
  } as unknown as Invoice;

  return (
    <>
      <DocumentEditorLayout
        title={isImmutableFinalized ? "Facture émise (lecture seule)" : editingId ? "Modifier le brouillon de facture" : "Nouvelle facture"}
        status={
          isImmutableFinalized ? (
            "Une facture émise ne se modifie plus. Pour la corriger, créez un avoir."
          ) : (
            <DraftStatus
              isDirty={isDirty}
              savedLabel={editingId ? "Brouillon enregistré" : undefined}
              number={ownNumber ? `N° ${ownNumber}` : `Numéro prévu\u00a0: ${documentNumber ?? (numberingError ? "indisponible" : "…")}`}
            />
          )
        }
        onBack={handleBackSafe}
        backLabel="Retour aux factures"
        steps={isImmutableFinalized ? undefined : { current: currentDraftStep(errors), finalLabel: "Vérifier", finalDetail: "et émettre", onFinal: openReview }}
        formRef={formRef}
        header={
          <DocumentCommercialHeader
            type="facture"
            client={selectedClient}
            onSelectClient={setSelectedClient}
            clients={clients}
            docDate={invoiceDate || ""}
            onDocDateChange={setInvoiceDate}
            secondaryDate={dueDate || ""}
            onSecondaryDateChange={setDueDate}
            defaultSecondaryDate={resolveDueDate(invoiceDate, null, settings.mentionsLegales)}
            disabled={isLocked}
            clientError={shown?.client}
            dateError={shown?.date ?? numberingError}
            secondaryDateError={shown?.secondaryDate}
          />
        }
        footer={
          <FiscalSummaryCard
            documentType="facture"
            totals={totals}
            rates={taxRates}
            taxes={taxes}
            onTaxesChange={(next) => { markEdited(); setTaxes(next); }}
            discount={discount}
            onDiscountChange={setDiscount}
            disabled={isLocked}
          >
            <Button type="button" variant="outline" className="@min-[900px]/editeur:hidden" onClick={() => setPreviewOpen(true)} disabled={!selectedClient || isSubmitting}>
              <Eye /> Aperçu
            </Button>
            {!isImmutableFinalized && (
              <>
                <Button type="button" variant="outline" onClick={() => handleSave("draft")} disabled={isLocked}>
                  Enregistrer le brouillon
                </Button>
                <Button type="button" onClick={openReview} disabled={isLocked} title="Ctrl + S">
                  {isSubmitting ? "Enregistrement…" : "Vérifier la facture"}
                  {isSubmitting ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <ArrowRight />}
                </Button>
              </>
            )}
          </FiscalSummaryCard>
        }
        stage={
          <DocumentStage
            type="facture"
            data={draftDocument}
            onExpand={() => setPreviewOpen(true)}
            expandHint={selectedClient ? undefined : "Sélectionnez d'abord un client"}
          />
        }
      >
        <SubjectField value={subject || ""} onChange={setSubject} label="Objet de la facture" placeholder="Saisir l'objet de la facture" disabled={isLocked} />
        <div id="document-articles">
          <EditorItemsTable
            items={items}
            problems={shown?.lines}
            services={services}
            onUpdateItem={updateItem}
            onAddItem={addItem}
            onRemoveItem={removeItem}
            isSubmitting={isLocked}
            documentType="facture"
          />
        </div>
        <NotesField
          value={notes || ""}
          onChange={setNotes}
          placeholder="Indiquez les conditions de règlement, coordonnées bancaires ou toute mention complémentaire"
          disabled={isLocked}
        />
      </DocumentEditorLayout>

      <InvoiceReviewDialog
        open={reviewOpen}
        onOpenChange={setReviewOpen}
        client={selectedClient}
        total={totals.total}
        issueDate={invoiceDate}
        dueDate={effectiveDueDate}
        number={serverNextNumber}
        numberingError={numberingError}
        items={items}
        services={services}
        onIssue={() => handleSave("UNPAID")}
      />

      {previewOpen && selectedClient && (
        <FullScreenDocumentViewer
          type="facture"
          title={successModalData ? `Facture ${successModalData.number}` : `Aperçu de la facture ${documentNumber ?? ""}`.trim()}
          onClose={() => {
            setPreviewOpen(false);
            if (successModalData) onBackRef.current();
          }}
          data={successModalData ? (successModalData as any) : draftDocument}
        />
      )}

      <CreationSuccessModal
        isOpen={showSuccessModal}
        onOpenChange={(open) => {
          setShowSuccessModal(open);
          if (!open) onBackRef.current();
        }}
        title="Facture émise"
        subtitle={`La facture ${successModalData?.number || ""} est enregistrée. Vous pouvez l'imprimer ou l'envoyer au client.`}
        details={[
          { label: "Numéro de facture", value: successModalData?.number || "—" },
          { label: "Client", value: successModalData?.clientName || selectedClient?.name || "—" },
          { label: "Date d'émission", value: formatDate(successModalData?.date || invoiceDate) },
          { label: "Date d'échéance", value: formatDate(successModalData?.dueDate || dueDate) },
          { label: "Total TTC", value: formatCurrency(successModalData?.total || totals.total), isAmount: true },
        ]}
        onClose={() => {
          setShowSuccessModal(false);
          onBackRef.current();
        }}
        onPreview={() => {
          setShowSuccessModal(false);
          setPreviewOpen(true);
        }}
        previewLabel="Aperçu de la facture"
      />

      <UnsavedChangesDialog {...unsavedGuard} subject={isNew ? "cette facture" : "ce brouillon"} />
    </>
  );
}
